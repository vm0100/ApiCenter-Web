import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { useAuthStore } from '@/app/stores/authStore';
import { ApiError, apiRequest, setAdminSecret, verifyAdminSecret } from './client.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  useAuthStore.setState({
    adminSecret: null,
    unlocked: false,
    unlockModalOpen: false,
    pendingResolvers: [],
  });
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('core http apiRequest client', () => {
  it('injects X-Admin-Secret and formats If-Match headers consistently', async () => {
    setAdminSecret('admin-secret-123', false);
    const seenHeaders: Array<Headers> = [];

    globalThis.fetch = async (_input, init) => {
      seenHeaders.push(new Headers(init?.headers));
      return jsonResponse(200, { ok: true });
    };

    await apiRequest('/flows/1', { method: 'PUT', ifMatch: 5, body: { name: 'n' } });
    await apiRequest('/flows/2', { method: 'PUT', ifMatch: 'v6', body: 'raw' });
    await apiRequest('/flows/3', { method: 'PUT', ifMatch: '"v7"' });

    assert.equal(seenHeaders[0].get('X-Admin-Secret'), 'admin-secret-123');
    assert.equal(seenHeaders[0].get('If-Match'), '"v5"');
    assert.equal(seenHeaders[0].get('Content-Type'), 'application/json');
    assert.equal(seenHeaders[1].get('If-Match'), '"v6"');
    assert.equal(seenHeaders[1].get('Content-Type'), 'application/json');
    assert.equal(seenHeaders[2].get('If-Match'), '"v7"');
  });

  it('triggers requestUnlock once on auth 401 and retries once after unlock resolves', async () => {
    setAdminSecret('stale-secret', false);
    let callCount = 0;

    globalThis.fetch = async (_input, init) => {
      callCount++;
      const headers = new Headers(init?.headers);
      if (callCount === 1) {
        assert.equal(headers.get('X-Admin-Secret'), 'stale-secret');
        return jsonResponse(401, {
          code: 'AUTH_ADMIN_SECRET_INVALID',
          message: '密钥无效',
          traceId: 'trace-401',
        });
      }
      assert.equal(headers.get('X-Admin-Secret'), 'fresh-secret');
      return jsonResponse(200, { items: ['ok'] });
    };

    const requestPromise = apiRequest<{ items: string[] }>('/flows');
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(useAuthStore.getState().unlockModalOpen, true);
    setAdminSecret('fresh-secret', false);

    const result = await requestPromise;
    assert.deepEqual(result, { items: ['ok'] });
    assert.equal(callCount, 2);
  });

  it('throws ApiError and does not infinite-loop when unlock is cancelled or retry still returns 401', async () => {
    setAdminSecret('bad-secret', false);
    let callCount = 0;

    globalThis.fetch = async () => {
      callCount++;
      return jsonResponse(401, {
        code: 'AUTH_ADMIN_SECRET_MISSING',
        message: '未解锁',
        traceId: 'trace-cancel',
        details: { hint: 'unlock' },
      });
    };

    const cancelPromise = apiRequest('/flows');
    await new Promise((r) => setTimeout(r, 10));
    useAuthStore.getState().cancelUnlock();

    await assert.rejects(
      cancelPromise,
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 401 &&
        err.code === 'AUTH_ADMIN_SECRET_MISSING' &&
        err.traceId === 'trace-cancel' &&
        (err.details as { hint?: string })?.hint === 'unlock',
    );
    assert.equal(callCount, 1);

    // Retry succeeds once unlock=true, but second 401 must throw immediately without re-prompting.
    let callsWithRetry = 0;
    globalThis.fetch = async () => {
      callsWithRetry++;
      return jsonResponse(401, { code: 'AUTH_ADMIN_SECRET_INVALID', message: '仍然无效' });
    };
    const retryFailPromise = apiRequest('/flows');
    await new Promise((r) => setTimeout(r, 10));
    useAuthStore.getState().resolveUnlock(true);
    await assert.rejects(retryFailPromise, (err: unknown) => err instanceof ApiError && err.status === 401);
    assert.equal(callsWithRetry, 2);
  });

  it('preserves traceId/details on non-2xx errors, returns undefined on 204, and skips unlock prompt on verifyAdminSecret', async () => {
    globalThis.fetch = async (_input, init) => {
      const headers = new Headers(init?.headers);
      assert.equal(headers.get('X-Admin-Secret'), 'probe-candidate');
      return jsonResponse(401, {
        code: 'AUTH_ADMIN_SECRET_INVALID',
        message: 'Bad candidate',
        traceId: 't-verify',
      });
    };

    await assert.rejects(
      verifyAdminSecret('probe-candidate'),
      (err: unknown) => err instanceof ApiError && err.code === 'AUTH_ADMIN_SECRET_INVALID' && err.traceId === 't-verify',
    );
    assert.equal(useAuthStore.getState().unlockModalOpen, false);

    globalThis.fetch = async () => new Response(null, { status: 204 });
    const empty = await apiRequest<void>('/flows/1', { method: 'DELETE' });
    assert.equal(empty, undefined);

    globalThis.fetch = async () =>
      jsonResponse(409, {
        code: 'COMMON_CONCURRENCY_CONFLICT',
        message: '版本冲突',
        traceId: 't-409',
        details: { currentRowVersion: 8 },
      });
    await assert.rejects(
      apiRequest('/flows/1', { method: 'PUT', body: {} }),
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 409 &&
        err.code === 'COMMON_CONCURRENCY_CONFLICT' &&
        (err.details as { currentRowVersion?: number })?.currentRowVersion === 8,
    );
  });
});
