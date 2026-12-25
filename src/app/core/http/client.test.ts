import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { useAuthStore } from '@/app/stores/authStore';
import { ApiError, apiRequest } from './client.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  useAuthStore.setState({
    user: null,
    status: 'unknown',
    reauthModalOpen: false,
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
  it('sends same-origin credentials without X-Admin-Secret and formats If-Match headers consistently', async () => {
    const seenHeaders: Array<Headers> = [];
    const seenCredentials: Array<RequestCredentials | undefined> = [];

    globalThis.fetch = async (_input, init) => {
      seenHeaders.push(new Headers(init?.headers));
      seenCredentials.push(init?.credentials);
      return jsonResponse(200, { ok: true });
    };

    await apiRequest('/flows/1', { method: 'PUT', ifMatch: 5, body: { name: 'n' } });
    await apiRequest('/flows/2', { method: 'PUT', ifMatch: 'v6', body: 'raw' });
    await apiRequest('/flows/3', { method: 'PUT', ifMatch: '"v7"' });

    assert.equal(seenHeaders[0].get('X-Admin-Secret'), null);
    assert.equal(seenCredentials[0], 'same-origin');
    assert.equal(seenHeaders[0].get('If-Match'), '"v5"');
    assert.equal(seenHeaders[0].get('Content-Type'), 'application/json');
    assert.equal(seenHeaders[1].get('If-Match'), '"v6"');
    assert.equal(seenHeaders[2].get('If-Match'), '"v7"');
  });

  it('triggers requestReauth once on AUTH_UNAUTHORIZED 401 and retries once after reauth succeeds', async () => {
    let callCount = 0;

    globalThis.fetch = async () => {
      callCount++;
      if (callCount === 1) {
        return jsonResponse(401, {
          code: 'AUTH_UNAUTHORIZED',
          message: '请先登录控制面。',
          traceId: 'trace-401',
        });
      }
      return jsonResponse(200, { items: ['ok'] });
    };

    const requestPromise = apiRequest<{ items: string[] }>('/flows');
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(useAuthStore.getState().reauthModalOpen, true);
    useAuthStore.getState().setUser({
      id: 'u1',
      userName: 'admin',
      displayName: '超级管理员',
      email: null,
      roles: ['SuperAdmin'],
      permissions: ['ControlPlane.Read', 'ControlPlane.WriteAssets', 'ControlPlane.ManageSystem'],
      lastLoginAt: null,
    });

    const result = await requestPromise;
    assert.deepEqual(result, { items: ['ok'] });
    assert.equal(callCount, 2);
  });

  it('throws ApiError and does not infinite-loop when reauth is cancelled or retry still returns 401', async () => {
    let callCount = 0;

    globalThis.fetch = async () => {
      callCount++;
      return jsonResponse(401, {
        code: 'AUTH_UNAUTHORIZED',
        message: '未登录',
        traceId: 'trace-cancel',
        details: { hint: 'login' },
      });
    };

    const cancelPromise = apiRequest('/flows');
    await new Promise((r) => setTimeout(r, 10));
    useAuthStore.getState().cancelReauth();

    await assert.rejects(
      cancelPromise,
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 401 &&
        err.code === 'AUTH_UNAUTHORIZED' &&
        err.traceId === 'trace-cancel' &&
        (err.details as { hint?: string })?.hint === 'login',
    );
    assert.equal(callCount, 1);

    let callsWithRetry = 0;
    globalThis.fetch = async () => {
      callsWithRetry++;
      return jsonResponse(401, { code: 'AUTH_UNAUTHORIZED', message: '仍然无效' });
    };
    const retryFailPromise = apiRequest('/flows');
    await new Promise((r) => setTimeout(r, 10));
    useAuthStore.getState().resolveReauth(true);
    await assert.rejects(retryFailPromise, (err: unknown) => err instanceof ApiError && err.status === 401);
    assert.equal(callsWithRetry, 2);
  });

  it('does not open reauth modal on 403 or when skipAuthRetry is set, and returns undefined on 204', async () => {
    globalThis.fetch = async () =>
      jsonResponse(403, {
        code: 'AUTH_FORBIDDEN',
        message: '无权限',
        traceId: 't-403',
      });

    await assert.rejects(
      apiRequest('/users'),
      (err: unknown) => err instanceof ApiError && err.status === 403 && err.code === 'AUTH_FORBIDDEN',
    );
    assert.equal(useAuthStore.getState().reauthModalOpen, false);

    globalThis.fetch = async () =>
      jsonResponse(401, {
        code: 'AUTH_INVALID_CREDENTIALS',
        message: '用户名或密码错误',
        traceId: 't-login',
      });
    await assert.rejects(
      apiRequest('/auth/login', { method: 'POST', skipAuthRetry: true }),
      (err: unknown) => err instanceof ApiError && err.code === 'AUTH_INVALID_CREDENTIALS',
    );
    assert.equal(useAuthStore.getState().reauthModalOpen, false);

    globalThis.fetch = async () => new Response(null, { status: 204 });
    const empty = await apiRequest<void>('/flows/1', { method: 'DELETE' });
    assert.equal(empty, undefined);
  });
});
