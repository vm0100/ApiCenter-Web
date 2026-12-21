import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  createConnection,
  createConnectionAction,
  deleteConnection,
  deleteConnectionAction,
  getConnectionActionSchema,
  invalidateConnectorExtensionCaches,
  listAvailableConnectionActions,
  listConnections,
  listConnectorDescriptors,
  resolveConnectionOptions,
  updateConnection,
  updateConnectionAction,
} from './api.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  invalidateConnectorExtensionCaches();
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('connections & connector extension API client', () => {
  it('preserves ConnectionSummaryDto.config including database:0, readOnly, and baseUrl', async () => {
    const seenUrls: string[] = [];
    globalThis.fetch = async (input) => {
      seenUrls.push(String(input));
      return jsonResponse(200, {
        items: [
          {
            connectionId: '1',
            code: 'http_a',
            name: 'HTTP A',
            kind: 'http',
            providerType: 'http',
            groupName: '默认分组',
            tags: [],
            enabled: true,
            actionCount: 1,
            rowVersion: 1,
            updatedAt: '2026-12-17T00:00:00Z',
            config: { baseUrl: 'https://partner.example.com', timeoutMs: 5000 },
          },
          {
            connectionId: '2',
            code: 'redis_0',
            name: 'Redis Zero DB',
            kind: 'redis',
            providerType: 'redis',
            groupName: '默认分组',
            tags: [],
            enabled: true,
            actionCount: 5,
            rowVersion: 1,
            updatedAt: '2026-12-17T00:00:00Z',
            config: { host: '10.0.0.8', port: 6379, database: 0 },
          },
          {
            connectionId: '3',
            code: 'mysql_ro',
            name: 'MySQL RO',
            kind: 'database',
            providerType: 'mysql',
            groupName: '默认分组',
            tags: [],
            enabled: true,
            actionCount: 4,
            rowVersion: 1,
            updatedAt: '2026-12-17T00:00:00Z',
            config: { host: '10.0.0.9', port: 3306, database: 'erp', readOnly: true },
          },
        ],
      });
    };

    const res = await listConnections({ kind: 'database', keyword: 'erp', pageSize: 50 });
    assert.equal(seenUrls[0], '/api-center/api/v1/connections?pageSize=50&kind=database&keyword=erp');
    assert.equal(res.items[0].config?.baseUrl, 'https://partner.example.com');
    assert.equal(res.items[1].config?.database, 0);
    assert.equal(res.items[2].config?.readOnly, true);
  });

  it('caches descriptors, available actions, schemas, and dynamic options by connection/context and supports selective invalidation', async () => {
    let calls = 0;
    globalThis.fetch = async (input, init) => {
      calls++;
      const url = String(input);
      if (url.endsWith('/connectors/descriptors')) {
        return jsonResponse(200, [{ providerCode: 'mysql', displayName: `MySQL-${calls}` }]);
      }
      if (url.includes('/actions/available')) {
        return jsonResponse(200, [{ actionCode: 'db_read', displayName: `Read-${calls}`, kind: 'static' }]);
      }
      if (url.includes('/schema')) {
        return jsonResponse(200, { actionCode: 'db_read', displayName: `Schema-${calls}`, uiSchema: { sections: [] } });
      }
      if (url.includes('/options/tables')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { context?: { schema?: string } | null };
        return jsonResponse(200, [{ value: `${body.context?.schema ?? 'default'}_t1`, label: `Call-${calls}` }]);
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const d1 = await listConnectorDescriptors(true);
    const d2 = await listConnectorDescriptors();
    assert.equal(d1[0].displayName, d2[0].displayName);

    const a1 = await listAvailableConnectionActions('conn_a');
    const a2 = await listAvailableConnectionActions('conn_a');
    const b1 = await listAvailableConnectionActions('conn_b');
    assert.equal(a1[0].displayName, a2[0].displayName);
    assert.notEqual(a1[0].displayName, b1[0].displayName);

    const s1 = await getConnectionActionSchema('conn_a', 'db_read');
    const s2 = await getConnectionActionSchema('conn_a', 'db_read');
    assert.equal(s1.displayName, s2.displayName);

    const optPublic1 = await resolveConnectionOptions('conn_a', 'tables', { schema: 'public' });
    const optPublic2 = await resolveConnectionOptions('conn_a', 'tables', { schema: 'public' });
    const optAudit = await resolveConnectionOptions('conn_a', 'tables', { schema: 'audit' });
    assert.equal(optPublic1[0].label, optPublic2[0].label);
    assert.notEqual(optPublic1[0].label, optAudit[0].label);

    // Invalidating conn_a clears conn_a caches without evicting conn_b cache.
    invalidateConnectorExtensionCaches('conn_a');
    const callsBeforeB = calls;
    await listAvailableConnectionActions('conn_b');
    assert.equal(calls, callsBeforeB);

    await listAvailableConnectionActions('conn_a');
    assert.equal(calls, callsBeforeB + 1);
  });

  it('invalidates caches after connection or action mutations and does not invalidate on failed writes', async () => {
    let version = 1;
    let shouldFailCreate = true;

    globalThis.fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/actions/available')) {
        return jsonResponse(200, [{ actionCode: `act_v${version}`, displayName: `Act v${version}`, kind: 'dynamic' }]);
      }
      if (method === 'POST' && url.endsWith('/connections')) {
        if (shouldFailCreate) {
          return jsonResponse(400, { code: 'COMMON_VALIDATION_FAILED', message: 'invalid' });
        }
        version++;
        return jsonResponse(201, { connectionId: 'id1', code: 'conn_target', name: 'Target', rowVersion: 1 });
      }
      if (method === 'PUT' && url.includes('/connections/id1/actions/')) {
        version++;
        return jsonResponse(200, { actionId: 'a1', actionCode: 'act_x', name: 'Updated' });
      }
      if (method === 'PUT' && url.endsWith('/connections/id1')) {
        version++;
        return jsonResponse(200, { connectionId: 'id1', code: 'conn_target', name: 'Updated', rowVersion: 2 });
      }
      if (method === 'POST' && url.endsWith('/connections/id1/actions')) {
        version++;
        return jsonResponse(201, { actionId: 'a1', actionCode: 'act_x', name: 'Created' });
      }
      if (method === 'DELETE') {
        version++;
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unhandled ${method} ${url}`);
    };

    const initial = await listAvailableConnectionActions('conn_target');
    assert.equal(initial[0].actionCode, 'act_v1');

    // Failed write must preserve existing cache
    await assert.rejects(
      createConnection({
        code: 'conn_target',
        name: 'Target',
        providerType: 'http',
        groupName: '默认分组',
        config: {},
        secrets: {},
      }),
    );
    const stillCached = await listAvailableConnectionActions('conn_target');
    assert.equal(stillCached[0].actionCode, 'act_v1');

    // Successful create/update/action mutations invalidate cache
    shouldFailCreate = false;
    await createConnection({
      code: 'conn_target',
      name: 'Target',
      providerType: 'http',
      groupName: '默认分组',
      config: { baseUrl: 'https://example.com' },
      secrets: {},
    });
    assert.equal((await listAvailableConnectionActions('conn_target'))[0].actionCode, 'act_v2');

    await updateConnection('id1', { name: 'Target 2' }, 1);
    assert.equal((await listAvailableConnectionActions('conn_target'))[0].actionCode, 'act_v3');

    await createConnectionAction('id1', { actionCode: 'act_x', name: 'X' });
    assert.equal((await listAvailableConnectionActions('conn_target'))[0].actionCode, 'act_v4');

    await updateConnectionAction('id1', 'a1', { name: 'X2' });
    assert.equal((await listAvailableConnectionActions('conn_target'))[0].actionCode, 'act_v5');

    await deleteConnectionAction('id1', 'a1');
    assert.equal((await listAvailableConnectionActions('conn_target'))[0].actionCode, 'act_v6');

    await deleteConnection('id1');
    assert.equal((await listAvailableConnectionActions('conn_target'))[0].actionCode, 'act_v7');
  });
});
