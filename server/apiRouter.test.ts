import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { createApiCenterRouter } from './apiRouter.ts';
import { createInitialStore, type ApiCenterStore } from './store.ts';

let defaultCookieHeader = '';

async function jsonFetch<T>(
  baseUrl: string,
  path: string,
  init?: RequestInit & { cookie?: string | null },
): Promise<{ status: number; body: T; setCookie: string | null }> {
  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const cookie = init?.cookie === undefined ? defaultCookieHeader : init.cookie;
  if (cookie) {
    headers.set('Cookie', cookie);
  }
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers,
  });
  const text = await res.text();
  const body = (text ? JSON.parse(text) : undefined) as T;
  return { status: res.status, body, setCookie: res.headers.get('set-cookie') };
}

describe('ApiCenter mock API endpoints', () => {
  let server: http.Server;
  let store: ApiCenterStore;
  let baseUrl = '';

  before(async () => {
    const app = express();
    app.use(express.json());
    store = createInitialStore();
    app.use('/api-center/api/v1', createApiCenterRouter(store));

    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}/api-center/api/v1`;

    const loginRes = await jsonFetch<{ userName: string }>(baseUrl, '/auth/login', {
      method: 'POST',
      cookie: null,
      body: JSON.stringify({ userName: 'admin', password: 'Admin@123456' }),
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.setCookie);
    assert.ok(loginRes.setCookie.includes('HttpOnly'));
    defaultCookieHeader = loginRes.setCookie.split(';')[0];
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('serves node descriptors with category and keyword filtering', async () => {
    const all = await jsonFetch<Array<{ type: string; category: string; label: string }>>(
      baseUrl,
      '/node-descriptors',
    );
    assert.equal(all.status, 200);
    assert.equal(all.body.length, 18);

    const byCat = await jsonFetch<Array<{ type: string; category: string }>>(
      baseUrl,
      '/node-descriptors?category=data',
    );
    assert.equal(byCat.status, 200);
    assert.ok(byCat.body.length > 0);
    assert.ok(byCat.body.every((item) => item.category === 'data'));

    const byKw = await jsonFetch<Array<{ type: string }>>(
      baseUrl,
      '/node-descriptors?keyword=connector',
    );
    assert.equal(byKw.status, 200);
    assert.ok(byKw.body.some((i) => i.type === 'connector_invoke'));
  });

  it('filters connections server-side and paginates results', async () => {
    const byKw = await jsonFetch<{ items: Array<{ code: string; kind: string }>; total: number }>(
      baseUrl,
      '/connections?keyword=redis',
    );
    assert.equal(byKw.status, 200);
    assert.equal(byKw.body.total, 1);
    assert.equal(byKw.body.items[0].code, 'shared_redis');

    const byKind = await jsonFetch<{ items: Array<{ kind: string }>; total: number }>(
      baseUrl,
      '/connections?kind=database',
    );
    assert.equal(byKind.status, 200);
    assert.ok(byKind.body.total >= 1);
    assert.ok(byKind.body.items.every((c) => c.kind === 'database'));

    const paged = await jsonFetch<{ items: Array<{ code: string }>; total: number; page: number; pageSize: number }>(
      baseUrl,
      '/connections?page=1&pageSize=2',
    );
    assert.equal(paged.status, 200);
    assert.equal(paged.body.items.length, 2);
    assert.equal(paged.body.page, 1);
    assert.equal(paged.body.pageSize, 2);
  });

  it('serves built-in redis actions from server and auto-creates built-in actions on POST /connections', async () => {
    const seededRedisActions = await jsonFetch<
      Array<{ actionCode: string; actionKind: string; spec: Record<string, unknown> }>
    >(baseUrl, '/connections/conn_shared_redis/actions');
    assert.equal(seededRedisActions.status, 200);
    assert.equal(seededRedisActions.body.length, 8);
    assert.deepEqual(
      seededRedisActions.body.map((a) => a.actionCode),
      ['get', 'set', 'del', 'incr', 'expire', 'set_nx', 'unlock', 'decr'],
    );
    assert.ok(seededRedisActions.body.every((a) => a.actionKind === 'redis_op'));

    const availableRedis = await jsonFetch<Array<{ actionCode: string }>>(
      baseUrl,
      '/connections/shared_redis/actions/available',
    );
    assert.equal(availableRedis.status, 200);
    assert.equal(availableRedis.body.length, 8);
    assert.ok(availableRedis.body.some((a) => a.actionCode === 'cache_set_nx'));
    assert.ok(availableRedis.body.some((a) => a.actionCode === 'cache_unlock'));
    assert.ok(availableRedis.body.some((a) => a.actionCode === 'cache_decr'));

    const insertSchema = await jsonFetch<{
      uiSchema: {
        sections: Array<{
          fields: Array<{
            bindPath: string;
            controlType: string;
            props?: Record<string, unknown>;
          }>;
        }>;
      };
      outputSchema: { properties: Record<string, unknown> };
    }>(baseUrl, '/connections/erp_mysql/actions/db_insert/schema');
    assert.equal(insertSchema.status, 200);
    assert.ok('lastInsertId' in insertSchema.body.outputSchema.properties);
    const insertFields = insertSchema.body.uiSchema.sections.flatMap((s) => s.fields);
    const rowsField = insertFields.find((f) => f.bindPath === 'inputs.rows');
    assert.equal(rowsField?.controlType, 'dynamic_table_rows');
    assert.equal(rowsField?.props?.mode, 'insert');

    const createdRedis = await jsonFetch<{ connectionId: string }>(baseUrl, '/connections', {
      method: 'POST',
      body: JSON.stringify({
        code: 'cache_session_test',
        name: '会话缓存',
        kind: 'redis',
        providerType: 'redis',
        config: { host: '10.0.0.2', port: 6379, db: 0 },
      }),
    });
    assert.equal(createdRedis.status, 201);
    const createdRedisActions = await jsonFetch<Array<{ actionCode: string }>>(
      baseUrl,
      `/connections/${createdRedis.body.connectionId}/actions`,
    );
    assert.equal(createdRedisActions.status, 200);
    assert.equal(createdRedisActions.body.length, 8);

    const createdDb = await jsonFetch<{ connectionId: string }>(baseUrl, '/connections', {
      method: 'POST',
      body: JSON.stringify({
        code: 'analytics_mysql_test',
        name: '分析库',
        kind: 'database',
        providerType: 'mysql',
        config: { host: '10.0.0.3', port: 3306, database: 'analytics' },
      }),
    });
    assert.equal(createdDb.status, 201);
    const createdDbActions = await jsonFetch<Array<{ actionCode: string; actionKind: string }>>(
      baseUrl,
      `/connections/${createdDb.body.connectionId}/actions`,
    );
    assert.equal(createdDbActions.status, 200);
    assert.equal(createdDbActions.body.length, 1);
    assert.deepEqual(
      createdDbActions.body.map((a) => a.actionKind),
      ['db_query'],
    );
  });

  it('filters script modules, js packages, variables, executions, and audit logs on the server', async () => {
    const scriptsByGroup = await jsonFetch<{ items: Array<{ groupName?: string; moduleCode: string }>; total: number }>(
      baseUrl,
      `/script-modules?groupName=${encodeURIComponent('安全合规')}`,
    );
    assert.equal(scriptsByGroup.status, 200);
    assert.ok(scriptsByGroup.body.total >= 1);
    assert.ok(scriptsByGroup.body.items.every((m) => m.groupName === '安全合规'));

    const packages = await jsonFetch<Array<{ packageName: string; enabled: boolean }>>(
      baseUrl,
      '/js-packages?keyword=dayjs&enabled=true',
    );
    assert.equal(packages.status, 200);
    assert.equal(packages.body.length, 1);
    assert.equal(packages.body[0].packageName, 'dayjs-lite');

    const vars = await jsonFetch<{ items: Array<{ varKey: string }>; total: number }>(
      baseUrl,
      '/variables?keyword=erp',
    );
    assert.equal(vars.status, 200);
    assert.ok(vars.body.total >= 1);
    assert.ok(vars.body.items.some((v) => v.varKey.toLowerCase().includes('erp')));

    const execs = await jsonFetch<{ items: Array<{ executionId: string; flowId: string }>; total: number }>(
      baseUrl,
      '/executions?flowId=flow_order_summary&keyword=exec_demo_001',
    );
    assert.equal(execs.status, 200);
    assert.equal(execs.body.total, 1);
    assert.equal(execs.body.items[0].executionId, 'exec_demo_001');

    const audits = await jsonFetch<{ items: Array<{ auditId: string }>; page: number; pageSize: number }>(
      baseUrl,
      '/audit-logs?page=1&pageSize=2',
    );
    assert.equal(audits.status, 200);
    assert.equal(audits.body.page, 1);
    assert.equal(audits.body.pageSize, 2);
    assert.ok(audits.body.items.length <= 2);
  });

  it('creates, edits, and discards an active flow draft restoring the published version', async () => {
    const noDraftRes = await jsonFetch<{ code: string }>(
      baseUrl,
      '/flows/flow_order_summary/draft',
      { method: 'DELETE' },
    );
    assert.equal(noDraftRes.status, 400);
    assert.equal(noDraftRes.body.code, 'FLOW_NO_ACTIVE_DRAFT');

    const initialDraftRes = await jsonFetch<{ code: string }>(
      baseUrl,
      '/flows/flow_create_ticket/draft',
      { method: 'DELETE' },
    );
    assert.equal(initialDraftRes.status, 400);
    assert.equal(initialDraftRes.body.code, 'FLOW_CANNOT_DISCARD_INITIAL_DRAFT');

    const started = await jsonFetch<{
      hasDraftVersion: boolean;
      rowVersion: number;
      description: string;
      draftDsl: { name: string; description?: string };
    }>(baseUrl, '/flows/flow_order_summary/draft', { method: 'POST' });
    assert.equal(started.status, 200);
    assert.equal(started.body.hasDraftVersion, true);
    const originalDescription = started.body.description;

    const updated = await jsonFetch<{ flow: { code: string; description: string; hasDraftVersion: boolean } }>(
      baseUrl,
      '/flows/flow_order_summary',
      {
        method: 'PUT',
        headers: { 'If-Match': `"v${started.body.rowVersion}"` },
        body: JSON.stringify({
          name: started.body.draftDsl.name,
          draftDsl: { ...started.body.draftDsl, description: '临时修改测试' },
          description: '临时修改测试',
          tags: [],
          layoutMode: 'vertical',
        }),
      },
    );
    assert.equal(updated.status, 200);
    assert.equal(updated.body.flow.description, '临时修改测试');
    assert.equal(updated.body.flow.code, 'get_user_order_summary');

    const conflict = await jsonFetch<{ code: string }>(
      baseUrl,
      '/flows/flow_order_summary',
      {
        method: 'PUT',
        headers: { 'If-Match': '"v1"' },
        body: JSON.stringify({
          name: started.body.draftDsl.name,
          draftDsl: started.body.draftDsl,
        }),
      },
    );
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.code, 'COMMON_CONCURRENCY_CONFLICT');

    const discarded = await jsonFetch<{ hasDraftVersion: boolean; description: string }>(
      baseUrl,
      '/flows/flow_order_summary/draft',
      { method: 'DELETE' },
    );
    assert.equal(discarded.status, 200);
    assert.equal(discarded.body.hasDraftVersion, false);
    assert.equal(discarded.body.description, originalDescription);
  });

  it('uses 创建变量/设置变量 labels, defaultConfig, and resolves declared deps inside script test sandbox', async () => {
    const descriptors = await jsonFetch<
      Array<{ type: string; label: string; defaultConfig?: Record<string, unknown> }>
    >(
      baseUrl,
      '/node-descriptors?category=data',
    );
    assert.equal(descriptors.status, 200);
    const declareDesc = descriptors.body.find((d) => d.type === 'var_declare');
    const assignDesc = descriptors.body.find((d) => d.type === 'var_assign');
    assert.equal(declareDesc?.label, '创建变量');
    assert.equal(assignDesc?.label, '设置变量');
    assert.deepEqual(declareDesc?.defaultConfig, {
      schema: { type: 'object', properties: {} },
    });

    const invalidClone = await jsonFetch<{ code: string }>(
      baseUrl,
      '/flows/flow_order_summary/clone',
      {
        method: 'POST',
        body: JSON.stringify({ newCode: '中文非法编码', newName: '测试副本' }),
      },
    );
    assert.equal(invalidClone.status, 400);
    assert.equal(invalidClone.body.code, 'COMMON_VALIDATION_FAILED');

    const missingDep = await jsonFetch<{ code: string }>(
      baseUrl,
      '/script-modules/mod_order_formatter/test',
      {
        method: 'POST',
        body: JSON.stringify({
          exportName: 'runWithDep',
          args: ['13800138000'],
          codeOverride:
            "const sig = require('signatureUtils'); module.exports = { runWithDep: (p) => sig.maskPhone(p) };",
          depsOverride: [],
        }),
      },
    );
    assert.equal(missingDep.status, 400);
    assert.equal(missingDep.body.code, 'SCRIPT_EXECUTION_ERROR');

    const withDep = await jsonFetch<{ succeeded: boolean; output: { masked: string; formatted: string } }>(
      baseUrl,
      '/script-modules/mod_order_formatter/test',
      {
        method: 'POST',
        body: JSON.stringify({
          exportName: 'runWithDep',
          args: ['13800138000'],
          codeOverride:
            "const sig = require('signatureUtils'); const dayjs = require('dayjs'); module.exports = { runWithDep: (p) => ({ masked: sig.maskPhone(p), formatted: dayjs.formatIso('2026-01-01T00:00:00.000Z') }) };",
          depsOverride: [
            { type: 'script_module', ref: 'signatureUtils' },
            { type: 'js_package', ref: 'dayjs-lite', alias: 'dayjs' },
          ],
        }),
      },
    );
    assert.equal(withDep.status, 200);
    assert.equal(withDep.body.succeeded, true);
    assert.equal(withDep.body.output.masked, '138****8000');
    assert.equal(withDep.body.output.formatted, '2026-01-01T00:00:00.000Z');
  });

  it('executes flow debug run with trigger path/query/header/body params and persists execution trace', async () => {
    const debugRes = await jsonFetch<{ executionId: string; traceId: string; status: string }>(
      baseUrl,
      '/flows/flow_order_summary/debug',
      {
        method: 'POST',
        body: JSON.stringify({
          triggerTime: '2026-01-01T00:00:00.000Z',
          input: {
            path: { userId: 'U90001' },
            query: { limit: 10 },
            header: { 'X-Debug-Client': 'workbench' },
          },
        }),
      },
    );
    assert.equal(debugRes.status, 200);
    assert.equal(debugRes.body.status, 'succeeded');
    assert.ok(debugRes.body.executionId);

    const execDetail = await jsonFetch<{
      triggerSource: string;
      entryInput: { path: { userId: string }; query: { limit: number }; header: Record<string, string> };
      response: { statusCode: number; body: { userId: string } };
      nodes: Array<{ nodeId: string; status: string }>;
    }>(baseUrl, `/executions/${debugRes.body.executionId}`);
    assert.equal(execDetail.status, 200);
    assert.equal(execDetail.body.triggerSource, 'debug');
    assert.equal(execDetail.body.entryInput.path.userId, 'U90001');
    assert.equal(execDetail.body.entryInput.query.limit, 10);
    assert.equal(execDetail.body.entryInput.header['X-Debug-Client'], 'workbench');
    assert.equal(execDetail.body.response.statusCode, 200);
    assert.equal(execDetail.body.response.body.userId, 'U90001');
    assert.ok(execDetail.body.nodes.length >= 4);
  });

  it('provides backend-driven metadata, templates, validation, and default starter code', async () => {
    const descriptors = await jsonFetch<
      Array<{
        type: string;
        defaultConfig?: Record<string, unknown>;
        defaultConfigByTrigger?: Record<string, Record<string, unknown>>;
      }>
    >(baseUrl, '/node-descriptors');
    assert.equal(descriptors.status, 200);
    const varDeclare = descriptors.body.find((d) => d.type === 'var_declare');
    assert.deepEqual(varDeclare?.defaultConfig?.schema, { type: 'object', properties: {} });
    const earlyReturnNode = descriptors.body.find((d) => d.type === 'early_return');
    assert.ok(earlyReturnNode?.defaultConfigByTrigger?.api);
    assert.ok(earlyReturnNode?.defaultConfigByTrigger?.cron);

    const blankTpl = await jsonFetch<{ trigger: { type: string }; response: unknown }>(
      baseUrl,
      '/flows/template',
    );
    assert.equal(blankTpl.status, 200);
    assert.equal(blankTpl.body.trigger.type, 'api_trigger');
    assert.equal(blankTpl.body.response, null);

    const apiTpl = await jsonFetch<{
      triggerType: string;
      trigger: { config: Record<string, unknown> };
      response: {
        type: string;
        config: {
          body: {
            sourceType: string;
            properties: Record<string, { sourceType: string; path?: string; value?: unknown }>;
          };
        };
      } | null;
    }>(baseUrl, '/flows/template?triggerType=api');
    assert.equal(apiTpl.status, 200);
    assert.equal(apiTpl.body.triggerType, 'api');
    assert.equal(apiTpl.body.response?.type, 'api_response');
    assert.equal(apiTpl.body.response?.config.body.sourceType, 'object');
    assert.equal(apiTpl.body.response?.config.body.properties.code?.value, 0);
    assert.equal(apiTpl.body.response?.config.body.properties.message?.value, 'ok');
    assert.equal(apiTpl.body.response?.config.body.properties.data?.sourceType, 'select');
    assert.equal(apiTpl.body.response?.config.body.properties.traceId?.path, 'request.traceId');

    const cronTpl = await jsonFetch<{ triggerType: string; trigger: { type: string }; response: unknown }>(
      baseUrl,
      '/flows/template?triggerType=cron',
    );
    assert.equal(cronTpl.status, 200);
    assert.equal(cronTpl.body.triggerType, 'cron');
    assert.equal(cronTpl.body.trigger.type, 'cron_trigger');
    assert.equal(cronTpl.body.response, null);

    const invalidDsl = {
      ...apiTpl.body,
      trigger: {
        ...apiTpl.body.trigger,
        config: {
          ...apiTpl.body.trigger.config,
          path: 'invalid-path-without-slash',
        },
      },
    };
    const invalidValidation = await jsonFetch<{
      valid: boolean;
      diagnostics: Array<{ code: string; severity: string }>;
    }>(baseUrl, '/flows/validate', {
      method: 'POST',
      body: JSON.stringify({ draftDsl: invalidDsl }),
    });
    assert.equal(invalidValidation.status, 200);
    assert.equal(invalidValidation.body.valid, false);
    assert.ok(invalidValidation.body.diagnostics.some((d) => d.code === 'DSL_INVALID_PATH'));

    const validValidation = await jsonFetch<{ valid: boolean; diagnostics: Array<{ severity: string }> }>(
      baseUrl,
      '/flows/validate',
      {
        method: 'POST',
        body: JSON.stringify({ draftDsl: apiTpl.body }),
      },
    );
    assert.equal(validValidation.status, 200);
    assert.equal(validValidation.body.valid, true);

    const runtimeSettings = await jsonFetch<{
      templateDefaults: {
        apiTemplate: { httpStatus: number };
        errorTemplate: { contentType: string };
        contentTypeOptions: Array<{ value: string }>;
        apiTemplateVars: string[];
        errorTemplateVars: string[];
      };
    }>(baseUrl, '/settings/runtime');
    assert.equal(runtimeSettings.status, 200);
    assert.equal(runtimeSettings.body.templateDefaults.apiTemplate.httpStatus, 200);
    assert.ok(runtimeSettings.body.templateDefaults.contentTypeOptions.length > 0);
    assert.ok(runtimeSettings.body.templateDefaults.apiTemplateVars.includes('{{data}}'));
    assert.ok(runtimeSettings.body.templateDefaults.errorTemplateVars.includes('{{error.code}}'));

    const createdScript = await jsonFetch<{ moduleId: string; code: string }>(
      baseUrl,
      '/script-modules',
      {
        method: 'POST',
        body: JSON.stringify({
          moduleCode: 'backend_default_code_test',
          name: '后端默认代码测试',
          groupName: '通用脚本',
        }),
      },
    );
    assert.equal(createdScript.status, 201);
    assert.ok(createdScript.body.code.includes('module.exports'));
  });

  it('supports hierarchical flow group CRUD, cycle checks, subtree filtering, and removed legacy routes', async () => {
    const rootRes = await jsonFetch<{ groupId: string }>(baseUrl, '/flow-groups', {
      method: 'POST',
      body: JSON.stringify({ name: '电商项目', parentId: null, sortOrder: 10 }),
    });
    assert.equal(rootRes.status, 201);

    const childRes = await jsonFetch<{ groupId: string; parentId: string }>(baseUrl, '/flow-groups', {
      method: 'POST',
      body: JSON.stringify({ name: '订单子组', parentId: rootRes.body.groupId, sortOrder: 1 }),
    });
    assert.equal(childRes.status, 201);
    assert.equal(childRes.body.parentId, rootRes.body.groupId);

    const selfCycle = await jsonFetch<{ code: string }>(baseUrl, `/flow-groups/${rootRes.body.groupId}`, {
      method: 'PUT',
      body: JSON.stringify({ name: '电商项目', parentId: rootRes.body.groupId, sortOrder: 10 }),
    });
    assert.equal(selfCycle.status, 400);

    const descCycle = await jsonFetch<{ code: string }>(baseUrl, `/flow-groups/${rootRes.body.groupId}`, {
      method: 'PUT',
      body: JSON.stringify({ name: '电商项目', parentId: childRes.body.groupId, sortOrder: 10 }),
    });
    assert.equal(descCycle.status, 400);

    const deleteNonEmpty = await jsonFetch<{ code: string }>(baseUrl, `/flow-groups/${rootRes.body.groupId}`, {
      method: 'DELETE',
    });
    assert.equal(deleteNonEmpty.status, 409);
    assert.equal(deleteNonEmpty.body.code, 'FLOW_GROUP_NOT_EMPTY');

    const tpl = await jsonFetch<Record<string, unknown>>(baseUrl, '/flows/template?triggerType=api');
    const createdFlow = await jsonFetch<{ flowId: string; groupId: string; rowVersion: number; draftDsl: Record<string, unknown> }>(
      baseUrl,
      '/flows',
      {
        method: 'POST',
        body: JSON.stringify({
          name: '子组测试编排',
          triggerType: 'api',
          groupId: childRes.body.groupId,
          draftDsl: tpl.body,
        }),
      },
    );
    assert.equal(createdFlow.status, 201);

    const byParent = await jsonFetch<{ items: Array<{ flowId: string }> }>(
      baseUrl,
      `/flows?groupId=${rootRes.body.groupId}`,
    );
    assert.equal(byParent.status, 200);
    assert.ok(byParent.body.items.some((f) => f.flowId === createdFlow.body.flowId));

    const movedFlow = await jsonFetch<{ flow: { groupId: string } }>(
      baseUrl,
      `/flows/${createdFlow.body.flowId}`,
      {
        method: 'PUT',
        headers: { 'If-Match': `"v${createdFlow.body.rowVersion}"` },
        body: JSON.stringify({
          name: '子组测试编排',
          groupId: rootRes.body.groupId,
          draftDsl: createdFlow.body.draftDsl,
        }),
      },
    );
    assert.equal(movedFlow.status, 200);
    assert.equal(movedFlow.body.flow.groupId, rootRes.body.groupId);

    const delChild = await fetch(`${baseUrl}/flow-groups/${childRes.body.groupId}`, {
      method: 'DELETE',
      headers: { Cookie: defaultCookieHeader },
    });
    assert.equal(delChild.status, 204);

    const importRes = await fetch(`${baseUrl}/flows/import-json`, {
      method: 'POST',
      headers: { Cookie: defaultCookieHeader },
    });
    assert.equal(importRes.status, 404);
    const exportRes = await fetch(`${baseUrl}/flows/flow_order_summary/export-json`, {
      headers: { Cookie: defaultCookieHeader },
    });
    assert.equal(exportRes.status, 404);
    const testActionRes = await fetch(`${baseUrl}/connections/conn_erp_mysql/actions/any/test`, {
      method: 'POST',
      headers: { Cookie: defaultCookieHeader },
    });
    assert.equal(testActionRes.status, 404);
  });

  it('supports PUT /variables/:id with If-Match and secret keep/set/clear modes, plus cron cancel', async () => {
    const createdVar = await jsonFetch<{
      variableId: string;
      rowVersion: number;
      value: { hasValue: boolean };
    }>(baseUrl, '/variables', {
      method: 'POST',
      body: JSON.stringify({
        varKey: 'TEST_SECRET_KEY',
        valueType: 'string',
        isSecret: true,
        value: 'initial-secret',
        groupName: '安全',
      }),
    });
    assert.equal(createdVar.status, 201);

    const missingIfMatch = await jsonFetch<{ code: string }>(
      baseUrl,
      `/variables/${createdVar.body.variableId}`,
      {
        method: 'PUT',
        body: JSON.stringify({ valueType: 'string', isSecret: true, secretValue: { mode: 'keep' } }),
      },
    );
    assert.equal(missingIfMatch.status, 400);

    const kept = await jsonFetch<{ rowVersion: number; value: { hasValue: boolean } }>(
      baseUrl,
      `/variables/${createdVar.body.variableId}`,
      {
        method: 'PUT',
        headers: { 'If-Match': `"v${createdVar.body.rowVersion}"` },
        body: JSON.stringify({ valueType: 'string', isSecret: true, secretValue: { mode: 'keep' } }),
      },
    );
    assert.equal(kept.status, 200);
    assert.equal(kept.body.value.hasValue, true);

    const cleared = await jsonFetch<{ rowVersion: number; value: { hasValue: boolean } }>(
      baseUrl,
      `/variables/${createdVar.body.variableId}`,
      {
        method: 'PUT',
        headers: { 'If-Match': `"v${kept.body.rowVersion}"` },
        body: JSON.stringify({ valueType: 'string', isSecret: true, secretValue: { mode: 'clear' } }),
      },
    );
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.value.hasValue, false);

    const setAgain = await jsonFetch<{ rowVersion: number; value: { hasValue: boolean } }>(
      baseUrl,
      `/variables/${createdVar.body.variableId}`,
      {
        method: 'PUT',
        headers: { 'If-Match': `"v${cleared.body.rowVersion}"` },
        body: JSON.stringify({
          valueType: 'string',
          isSecret: true,
          secretValue: { mode: 'set', value: 'rotated' },
        }),
      },
    );
    assert.equal(setAgain.status, 200);
    assert.equal(setAgain.body.value.hasValue, true);

    const cronFlow = store.flows.find((f) => f.triggerType === 'cron');
    assert.ok(cronFlow);
    const notRunning = await jsonFetch<{ code: string }>(
      baseUrl,
      `/cron-jobs/${cronFlow.flowId}/executions/exec_missing/cancel`,
      { method: 'POST' },
    );
    assert.equal(notRunning.status, 409);
    assert.equal(notRunning.body.code, 'CRON_NOT_RUNNING');

    const runningExec = {
      ...store.executions[0],
      executionId: 'exec_running_cancel_test',
      flowId: cronFlow.flowId,
      status: 'running' as const,
      finishedAt: null,
    };
    store.executions.unshift(runningExec);
    const cancelRes = await fetch(
      `${baseUrl}/cron-jobs/${cronFlow.flowId}/executions/exec_running_cancel_test/cancel`,
      { method: 'POST', headers: { Cookie: defaultCookieHeader } },
    );
    assert.equal(cancelRes.status, 204);
    assert.equal(runningExec.status, 'cancelled');
  });

  it('executes while and loop_break nodes in debug runner and enforces maxIterations cap', async () => {
    const baseTpl = await jsonFetch<{
      trigger: Record<string, unknown>;
      response: Record<string, unknown>;
      settings: Record<string, unknown>;
    }>(baseUrl, '/flows/template?triggerType=api');

    const makeDsl = (maxIterations: number, breakAt: number | null) => ({
      ...baseTpl.body,
      steps: [
        {
          name: '声明计数',
          type: 'var_declare',
          config: {
            schema: {
              type: 'object',
              properties: { counter: { type: 'integer', default: 0 } },
            },
          },
        },
        {
          name: '条件循环',
          type: 'while',
          config: {
            logic: 'and',
            maxIterations,
            rules: [
              {
                left: { sourceType: 'select', path: 'vars.counter' },
                operator: 'lt',
                right: { sourceType: 'const', value: 10 },
              },
            ],
            steps: [
              {
                name: '自增',
                type: 'var_assign',
                config: {
                  assignments: [
                    {
                      targetPath: 'counter',
                      value: { sourceType: 'script', expression: 'vars.counter + 1' },
                    },
                  ],
                },
              },
              ...(breakAt !== null
                ? [
                    {
                      name: '检查跳出',
                      type: 'condition',
                      config: {
                        branches: [
                          {
                            id: 'b_break',
                            label: '达到阈值',
                            isDefault: false,
                            mode: 'rules',
                            logic: 'and',
                            rules: [
                              {
                                left: { sourceType: 'select', path: 'vars.counter' },
                                operator: 'eq',
                                right: { sourceType: 'const', value: breakAt },
                              },
                            ],
                            steps: [{ name: '跳出循环', type: 'loop_break', config: {} }],
                          },
                          { id: 'b_else', label: '否则', isDefault: true, mode: 'rules', steps: [] },
                        ],
                      },
                    },
                  ]
                : []),
            ],
          },
        },
      ],
    });

    const brokenRun = await jsonFetch<{ executionId: string; status: string }>(
      baseUrl,
      '/flows/flow_order_summary/debug',
      { method: 'POST', body: JSON.stringify({ draftDsl: makeDsl(20, 3), input: {} }) },
    );
    assert.equal(brokenRun.status, 200);
    assert.equal(brokenRun.body.status, 'succeeded');
    const brokenDetail = await jsonFetch<{
      nodes: Array<{ nodeType: string; output: { iterations?: number; broken?: boolean } }>;
    }>(baseUrl, `/executions/${brokenRun.body.executionId}`);
    const whileNode = brokenDetail.body.nodes.find((n) => n.nodeType === 'while');
    assert.equal(whileNode?.output.iterations, 3);
    assert.ok(brokenDetail.body.nodes.some((n) => n.nodeType === 'loop_break' && n.output.broken === true));

    const cappedRun = await jsonFetch<{ executionId: string; status: string }>(
      baseUrl,
      '/flows/flow_order_summary/debug',
      { method: 'POST', body: JSON.stringify({ draftDsl: makeDsl(2, null), input: {} }) },
    );
    assert.equal(cappedRun.status, 200);
    assert.equal(cappedRun.body.status, 'failed');
    const cappedDetail = await jsonFetch<{ errorSummary: { code: string } }>(
      baseUrl,
      `/executions/${cappedRun.body.executionId}`,
    );
    assert.equal(cappedDetail.body.errorSummary.code, 'FLOW_LOOP_LIMIT_EXCEEDED');
  });

  it('serves redis_lock descriptor, validates connection reference, and executes in debug runner', async () => {
    const descriptors = await jsonFetch<
      Array<{ type: string; category: string; isContainer: boolean; supportsErrorPolicy: boolean }>
    >(baseUrl, '/node-descriptors?keyword=redis_lock');
    assert.equal(descriptors.status, 200);
    const lockDesc = descriptors.body.find((d) => d.type === 'redis_lock');
    assert.ok(lockDesc);
    assert.equal(lockDesc.category, 'external');
    assert.equal(lockDesc.isContainer, true);
    assert.equal(lockDesc.supportsErrorPolicy, false);

    const makeLockDsl = (connectionCode: string) => ({
      schemaVersion: '2.0',
      flowCode: 'order_summary',
      name: 'Redis Lock Mock Test',
      triggerType: 'api',
      tags: [],
      description: '',
      settings: {
        timeoutMs: 10000,
        traceMode: 'all',
        traceSampleRate: 1,
        slowThresholdMs: 2000,
        maxNestingDepth: 16,
        maxNodeCount: 200,
        maxExecutedSteps: 2000,
      },
      trigger: {
        id: 'api_trigger_lock',
        name: 'API 请求',
        type: 'api_trigger',
        config: {
          method: 'POST',
          path: '/v1/test-lock',
          parameters: [],
          body: { mode: 'none' },
          auth: { type: 'none' },
        },
      },
      steps: [
        {
          id: 'lock_order',
          name: '订单锁',
          type: 'redis_lock',
          config: {
            connectionCode,
            lockKey: { sourceType: 'const', value: 'order:1001' },
            lockTtlSeconds: 30,
            conflictPolicy: 'fail_fast',
            waitTimeoutSeconds: 5,
            steps: [
              {
                id: 'var_inner',
                name: '锁内变量',
                type: 'var_declare',
                config: {
                  schema: {
                    type: 'object',
                    properties: {
                      ok: { type: 'boolean', defaultValue: true },
                    },
                  },
                },
              },
            ],
          },
        },
      ],
      response: {
        id: 'api_response_lock',
        name: 'API 响应',
        type: 'api_response',
        config: {
          statusCode: { sourceType: 'const', value: 200 },
          contentType: 'application/json',
          bodyMode: 'json',
          headers: {},
          body: { sourceType: 'const', value: { ok: true } },
        },
      },
    });

    const invalidRes = await jsonFetch<{ valid: boolean; diagnostics: Array<{ severity: string; message: string }> }>(
      baseUrl,
      '/flows/flow_order_summary/validate',
      {
        method: 'POST',
        body: JSON.stringify({ draftDsl: makeLockDsl('missing_redis_conn') }),
      },
    );
    assert.equal(invalidRes.status, 200);
    assert.equal(invalidRes.body.valid, false);
    assert.ok(invalidRes.body.diagnostics.some((d) => d.severity === 'error'));

    const debugRun = await jsonFetch<{ executionId: string; status: string }>(
      baseUrl,
      '/flows/flow_order_summary/debug',
      {
        method: 'POST',
        body: JSON.stringify({ draftDsl: makeLockDsl('shared_redis'), input: {} }),
      },
    );
    assert.equal(debugRun.status, 200);
    assert.equal(debugRun.body.status, 'succeeded');

    const detail = await jsonFetch<{
      nodes: Array<{
        nodeId: string;
        nodeType: string;
        scopePath: string;
        output: { acquired?: boolean; released?: boolean; lockKey?: string; waitedMs?: number } | null;
      }>;
    }>(baseUrl, `/executions/${debugRun.body.executionId}`);
    assert.equal(detail.status, 200);
    const lockNode = detail.body.nodes.find((n) => n.nodeType === 'redis_lock');
    assert.ok(lockNode);
    assert.equal(lockNode.output?.acquired, true);
    assert.equal(lockNode.output?.released, true);
    assert.equal(lockNode.output?.waitedMs, 0);
    const childNode = detail.body.nodes.find((n) => n.nodeId === 'var_inner');
    assert.ok(childNode);
    assert.equal(childNode.scopePath, 'root/lock_order[lock]');
  });

  it('enforces cookie authentication, user management, and RBAC roles', async () => {
    const unauth = await jsonFetch<{ code: string }>(baseUrl, '/flows', { cookie: null });
    assert.equal(unauth.status, 401);
    assert.equal(unauth.body.code, 'AUTH_UNAUTHORIZED');

    const me = await jsonFetch<{ userName: string; roles: string[] }>(baseUrl, '/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.userName, 'admin');
    assert.deepEqual(me.body.roles, ['SuperAdmin']);

    const roles = await jsonFetch<Array<{ name: string }>>(baseUrl, '/roles');
    assert.equal(roles.status, 200);
    assert.equal(roles.body.length, 3);

    const created = await jsonFetch<{ id: string; userName: string; roles: string[] }>(baseUrl, '/users', {
      method: 'POST',
      body: JSON.stringify({
        userName: 'viewer_test',
        displayName: '只读测试',
        email: 'viewer@test.local',
        password: 'Viewer@123456',
        roles: ['Viewer'],
        isEnabled: true,
      }),
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.userName, 'viewer_test');

    const viewerLogin = await jsonFetch<{ roles: string[] }>(baseUrl, '/auth/login', {
      method: 'POST',
      cookie: null,
      body: JSON.stringify({ userName: 'viewer_test', password: 'Viewer@123456' }),
    });
    assert.equal(viewerLogin.status, 200);
    const viewerCookie = viewerLogin.setCookie!.split(';')[0];

    const viewerUsers = await jsonFetch<{ code: string }>(baseUrl, '/users', { cookie: viewerCookie });
    assert.equal(viewerUsers.status, 403);
    assert.equal(viewerUsers.body.code, 'AUTH_FORBIDDEN');

    const viewerSettings = await jsonFetch<{ code: string }>(baseUrl, '/settings/runtime', {
      method: 'PUT',
      cookie: viewerCookie,
      body: JSON.stringify({ blockPrivateNetworks: true }),
    });
    assert.equal(viewerSettings.status, 403);
    assert.equal(viewerSettings.body.code, 'AUTH_FORBIDDEN');

    const logoutRes = await jsonFetch<void>(baseUrl, '/auth/logout', {
      method: 'POST',
      cookie: viewerCookie,
    });
    assert.equal(logoutRes.status, 204);

    const afterLogout = await jsonFetch<{ code: string }>(baseUrl, '/auth/me', { cookie: viewerCookie });
    assert.equal(afterLogout.status, 401);
    assert.equal(afterLogout.body.code, 'AUTH_UNAUTHORIZED');

    const deleted = await jsonFetch<void>(baseUrl, `/users/${created.body.id}`, { method: 'DELETE' });
    assert.equal(deleted.status, 204);
  });
});
