import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { createApiCenterRouter } from './apiRouter.ts';
import { createInitialStore } from './store.ts';

async function jsonFetch<T>(baseUrl: string, path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const body = (await res.json()) as T;
  return { status: res.status, body };
}

describe('ApiCenter mock API endpoints', () => {
  let server: http.Server;
  let baseUrl = '';

  before(async () => {
    const app = express();
    app.use(express.json());
    const store = createInitialStore();
    app.use('/api-center/api/v1', createApiCenterRouter(store));

    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}/api-center/api/v1`;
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
    assert.equal(all.body.length, 14);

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
    assert.equal(seededRedisActions.body.length, 5);
    assert.deepEqual(
      seededRedisActions.body.map((a) => a.actionCode),
      ['get', 'set', 'del', 'incr', 'expire'],
    );
    assert.ok(seededRedisActions.body.every((a) => a.actionKind === 'redis_op'));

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
    assert.equal(createdRedisActions.body.length, 5);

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
    assert.equal(createdDbActions.body.length, 2);
    assert.deepEqual(
      createdDbActions.body.map((a) => a.actionKind),
      ['db_query', 'db_execute'],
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

    const connTypes = await jsonFetch<
      Array<{
        providerType: string;
        defaultGroupName: string;
        defaultConfig: Record<string, unknown>;
        namePlaceholder: string;
        codePlaceholder: string;
        authOptions?: Array<{ value: string; label: string }>;
      }>
    >(baseUrl, '/connection-types');
    assert.equal(connTypes.status, 200);
    const httpType = connTypes.body.find((c) => c.providerType === 'http');
    assert.ok(httpType?.defaultGroupName);
    assert.ok(httpType?.defaultConfig?.baseUrl);
    assert.ok((httpType?.authOptions?.length ?? 0) > 0);
    assert.ok(httpType?.namePlaceholder);
    assert.ok(httpType?.codePlaceholder);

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
});
