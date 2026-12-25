import assert from 'node:assert/strict';
import test from 'node:test';
import type { ApiTriggerNode, CronTriggerNode } from '../types/apicenter.ts';
import {
  buildInitialDebugDraft,
  buildPreviewUrl,
  extractApiTriggerParamGroups,
  validateAndBuildDebugPayload,
} from './debugParams.ts';

const sampleApiTrigger: ApiTriggerNode = {
  id: 'api_trigger_orders',
  name: '获取用户订单汇总',
  type: 'api_trigger',
  config: {
    method: 'POST',
    path: '/v1/users/{userId}/orders',
    parameters: [
      { name: 'userId', in: 'path', dataType: 'string', required: true, description: '用户ID' },
      { name: 'limit', in: 'query', dataType: 'integer', required: false, defaultValue: 20 },
      { name: 'X-Tenant-Id', in: 'header', dataType: 'string', required: true },
    ],
    body: {
      mode: 'raw',
      contentType: 'application/json',
      schema: {
        type: 'object',
        required: ['orderNo'],
        properties: {
          orderNo: { type: 'string' },
          amount: { type: 'number', default: 99.5 },
        },
      },
    },
    auth: { type: 'none' },
  },
};

const sampleCronTrigger: CronTriggerNode = {
  id: 'trigger_cron_sync',
  name: '定时同步',
  type: 'cron_trigger',
  config: {
    cronExpression: '*/15 * * * *',
    timeZone: 'Asia/Shanghai',
    enabled: true,
    concurrencyPolicy: 'skip',
    maxQueueSize: 5,
    maxConcurrency: 1,
    misfirePolicy: 'ignore',
    misfireGraceSeconds: 60,
    staticInputSchema: {
      type: 'object',
      properties: {
        batchSize: { type: 'integer', default: 50 },
      },
    },
  },
};

test('extractApiTriggerParamGroups discovers undeclared path placeholders from route template', () => {
  const trigger: ApiTriggerNode = {
    ...sampleApiTrigger,
    config: {
      ...sampleApiTrigger.config,
      path: '/v1/tenants/{tenantId}/users/{userId}',
      parameters: [{ name: 'userId', in: 'path', dataType: 'string', required: true }],
    },
  };
  const { pathParams } = extractApiTriggerParamGroups(trigger);
  assert.deepEqual(
    pathParams.map((p) => p.name),
    ['tenantId', 'userId'],
  );
  assert.equal(pathParams[0].required, true);
});

test('buildInitialDebugDraft pre-fills values from entryInput on retry', () => {
  const draft = buildInitialDebugDraft(sampleApiTrigger, {
    path: { userId: 'U888' },
    query: { limit: 15, extraFlag: 'yes' },
    header: { 'X-Tenant-Id': 't_prod', 'X-Trace': 'abc' },
    body: { orderNo: 'ORD-1', amount: 188 },
  });

  assert.equal(draft.pathValues.userId, 'U888');
  assert.equal(draft.queryRows.find((r) => r.name === 'limit')?.value, '15');
  assert.equal(draft.queryRows.find((r) => r.name === 'extraFlag')?.value, 'yes');
  assert.equal(draft.headerRows.find((r) => r.name === 'X-Tenant-Id')?.value, 't_prod');
  assert.equal(draft.headerRows.find((r) => r.name === 'X-Trace')?.value, 'abc');
  assert.equal(draft.bodyMode, 'json');
  assert.deepEqual(JSON.parse(draft.bodyJsonText), { orderNo: 'ORD-1', amount: 188 });
});

test('validateAndBuildDebugPayload validates required fields, coerces types, and formats preview URL', () => {
  const trigger: ApiTriggerNode = {
    ...sampleApiTrigger,
    config: {
      ...sampleApiTrigger.config,
      path: '/v1/users/{userId}/orders/{orderSeq}',
      parameters: [
        ...sampleApiTrigger.config.parameters,
        { name: 'orderSeq', in: 'path', dataType: 'integer', required: true },
      ],
    },
  };
  const draft = buildInitialDebugDraft(trigger);
  const invalid = validateAndBuildDebugPayload(trigger, draft);
  assert.equal(invalid.ok, false);
  assert.ok(invalid.pathErrors.userId);
  assert.ok(invalid.pathErrors.orderSeq);
  assert.equal(Object.keys(invalid.headerErrors).length, 1);

  draft.pathValues.userId = 'U 100';
  draft.pathValues.orderSeq = '42';
  draft.headerRows[0].value = 'tenant_1';
  draft.bodyJsonText = '{"orderNo": "ORD-9", "amount": 42}';

  const preview = buildPreviewUrl(trigger.config.path, draft.pathValues, draft.queryRows);
  assert.equal(preview, '/v1/users/U%20100/orders/42?limit=20');

  const valid = validateAndBuildDebugPayload(trigger, draft);
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.payload?.path, { userId: 'U 100', orderSeq: '42' });
  assert.deepEqual(valid.payload?.query, { limit: 20 });
  assert.deepEqual(valid.payload?.header, { 'X-Tenant-Id': 'tenant_1' });
  assert.deepEqual(valid.payload?.body, { orderNo: 'ORD-9', amount: 42 });
});

test('validateAndBuildDebugPayload supports direct parameterless cron trigger debug', () => {
  const draft = buildInitialDebugDraft(sampleCronTrigger);
  const ok = validateAndBuildDebugPayload(sampleCronTrigger, draft);
  assert.equal(ok.ok, true);
  assert.ok(typeof ok.payload?.scheduledTime === 'string' && ok.payload.scheduledTime.length > 0);
  assert.deepEqual(ok.payload?.staticInput, {});
});
