import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import type { FlowDefinition } from '@/app/shared/types/apicenter';
import {
  createFlowGroup,
  debugFlow,
  deleteFlowGroup,
  getFlowTemplate,
  getFlowVersionDiff,
  getFlowVersionSnapshot,
  previewCronNextRuns,
  publishFlow,
  rollbackFlowVersion,
  triggerCronJob,
  updateFlowDraft,
  updateFlowGroup,
  validateFlowDraft,
} from './api.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function buildSampleDsl(): FlowDefinition {
  return {
    schemaVersion: '2.0',
    flowCode: 'demo_flow',
    name: 'Demo Flow',
    triggerType: 'api',
    tags: [],
    description: '',
    settings: {
      timeoutMs: 10000,
      traceMode: 'on_error',
      traceSampleRate: 1,
      slowThresholdMs: 3000,
      maxNestingDepth: 16,
      maxNodeCount: 200,
      maxExecutedSteps: 500,
    },
    trigger: {
      id: 'api_trigger_demo',
      type: 'api_trigger',
      name: 'API 入口',
      config: {
        method: 'GET',
        path: '/demo',
        parameters: [],
        body: { mode: 'none', contentType: 'application/json', maxBytes: 1048576 },
        auth: { type: 'none' },
      },
    },
    steps: [],
    response: {
      id: 'api_response_demo',
      type: 'api_response',
      name: '响应',
      config: {
        statusCode: { sourceType: 'const', value: 200 },
        contentType: 'application/json',
        bodyMode: 'raw',
        headers: {},
      },
    },
  };
}

describe('flows API contracts', () => {
  it('fetches flow templates with optional triggerType and validates { draftDsl } payload', async () => {
    const requests: Array<{ url: string; method: string; body?: unknown }> = [];
    const sampleDsl = buildSampleDsl();

    globalThis.fetch = async (input, init) => {
      requests.push({
        url: String(input),
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      if (String(input).includes('/validate')) {
        return new Response(JSON.stringify({ valid: true, diagnostics: [] }), { status: 200 });
      }
      return new Response(JSON.stringify(sampleDsl), { status: 200 });
    };

    await getFlowTemplate();
    await getFlowTemplate('cron');
    const val = await validateFlowDraft(sampleDsl);

    assert.equal(requests[0].url, '/api-center/api/v1/flows/template');
    assert.equal(requests[1].url, '/api-center/api/v1/flows/template?triggerType=cron');
    assert.equal(requests[2].url, '/api-center/api/v1/flows/validate');
    assert.equal(requests[2].method, 'POST');
    assert.deepEqual(requests[2].body, { draftDsl: sampleDsl });
    assert.equal(val.valid, true);
  });

  it('sends If-Match on draft update, changeComment on publish, and rollback modes', async () => {
    const calls: Array<{ url: string; method: string; ifMatch: string | null; body?: unknown }> = [];
    const dsl = buildSampleDsl();

    globalThis.fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      calls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        ifMatch: headers.get('If-Match'),
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      if (String(input).endsWith('/flows/f1') && init?.method === 'PUT') {
        return new Response(JSON.stringify({ flow: { flowId: 'f1' }, diagnostics: [] }), { status: 200 });
      }
      if (String(input).includes('/debug')) {
        return new Response(JSON.stringify({ executionId: 'exec-1', status: 'succeeded' }), { status: 200 });
      }
      return new Response(JSON.stringify({ flowId: 'f1' }), { status: 200 });
    };

    await updateFlowDraft('f1', { name: 'Updated', draftDsl: dsl }, 4);
    await publishFlow('f1', 'release v1');
    await rollbackFlowVersion('f1', 2, 'runtime_only');
    await rollbackFlowVersion('f1', 2, 'restore_draft');
    await rollbackFlowVersion('f1', 2, 'both');
    await debugFlow('f1', { draftDsl: dsl, triggerTime: '2026-12-17T00:00:00Z', input: { id: 1 } });

    assert.equal(calls[0].ifMatch, '"v4"');
    assert.deepEqual(calls[1].body, { changeComment: 'release v1' });
    assert.deepEqual(calls[2].body, { targetVersion: 2, mode: 'runtime_only' });
    assert.deepEqual(calls[3].body, { targetVersion: 2, mode: 'restore_draft' });
    assert.deepEqual(calls[4].body, { targetVersion: 2, mode: 'both' });
    assert.equal(calls[5].url, '/api-center/api/v1/flows/f1/debug');
    assert.deepEqual(calls[5].body, {
      draftDsl: dsl,
      triggerTime: '2026-12-17T00:00:00Z',
      input: { id: 1 },
    });
  });

  it('encodes version snapshot/diff params and cron preview/trigger payloads', async () => {
    const urls: string[] = [];
    const bodies: unknown[] = [];

    globalThis.fetch = async (input, init) => {
      urls.push(String(input));
      bodies.push(init?.body ? JSON.parse(String(init.body)) : undefined);
      if (String(input).includes('/trigger')) {
        return new Response(JSON.stringify({ executionId: 'e-cron', traceId: 't-cron' }), { status: 200 });
      }
      if (String(input).includes('preview-next-runs')) {
        return new Response(JSON.stringify({ nextRuns: ['2026-12-17T01:00:00Z'] }), { status: 200 });
      }
      return new Response(JSON.stringify({ version: 1, isDraft: false }), { status: 200 });
    };

    await getFlowVersionSnapshot('f1', 'v1+tag');
    await getFlowVersionDiff('f1', 'v1', 'draft/latest');
    const preview = await previewCronNextRuns('0 */5 * * *', 'UTC', 3);
    const triggered = await triggerCronJob('f1');

    assert.equal(urls[0], '/api-center/api/v1/flows/f1/versions/v1%2Btag');
    assert.equal(urls[1], '/api-center/api/v1/flows/f1/versions/diff?from=v1&to=draft%2Flatest');
    assert.deepEqual(bodies[2], { cronExpression: '0 */5 * * *', timeZone: 'UTC', count: 3 });
    assert.equal(preview.nextRuns.length, 1);
    assert.deepEqual(triggered, { executionId: 'e-cron', traceId: 't-cron' });
  });

  it('supports hierarchical flow group CRUD and optional groupId on draft update', async () => {
    const calls: Array<{ url: string; method: string; body?: unknown }> = [];
    const dsl = buildSampleDsl();

    globalThis.fetch = async (input, init) => {
      calls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      if (init?.method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      if (String(input).endsWith('/flows/f1') && init?.method === 'PUT') {
        return new Response(JSON.stringify({ flow: { flowId: 'f1' }, diagnostics: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ groupId: 'g1', name: '子分组', parentId: 'g0', sortOrder: 2, flowCount: 0 }), {
        status: 200,
      });
    };

    await createFlowGroup({ name: '子分组', parentId: 'g0', sortOrder: 2 });
    await updateFlowGroup('g1', { name: '新名称', parentId: null, sortOrder: 5 });
    await deleteFlowGroup('g1');
    await updateFlowDraft('f1', { name: 'Moved', groupId: 'g2', draftDsl: dsl }, 3);

    assert.equal(calls[0].url, '/api-center/api/v1/flow-groups');
    assert.equal(calls[0].method, 'POST');
    assert.deepEqual(calls[0].body, { name: '子分组', parentId: 'g0', sortOrder: 2 });
    assert.equal(calls[1].url, '/api-center/api/v1/flow-groups/g1');
    assert.equal(calls[1].method, 'PUT');
    assert.deepEqual(calls[1].body, { name: '新名称', parentId: null, sortOrder: 5 });
    assert.equal(calls[2].url, '/api-center/api/v1/flow-groups/g1');
    assert.equal(calls[2].method, 'DELETE');
    assert.deepEqual((calls[3].body as { groupId?: string }).groupId, 'g2');
  });
});
