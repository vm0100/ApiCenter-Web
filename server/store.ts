import crypto from 'node:crypto';
import net from 'node:net';
import vm from 'node:vm';
import type {
  ApiKeyDto,
  ApiResponseTemplateSpec,
  AssetReferenceDto,
  AuditLogDto,
  ConnectionActionDto,
  ConnectionDto,
  CronJobDto,
  DbTableSchemaDto,
  ErrorTemplateSpec,
  ExecutionDetailDto,
  ExecutionNodeRecordDto,
  ExecutionSummaryDto,
  FlowDefinition,
  FlowDetailDto,
  FlowGroupDto,
  FlowNode,
  FlowSummaryDto,
  FlowVersionDiffDto,
  FlowVersionDto,
  FlowVersionNodeDiffDto,
  GlobalVariableDto,
  JsPackageDto,
  NodeDescriptorDto,
  ParamMappingSpec,
  RuntimeSettingsDto,
  ScriptGroupDto,
  ScriptModuleDep,
  ScriptModuleDto,
  SecretEchoValue,
  SecretFieldPatch,
  ValidationDiagnostic,
} from '../src/app/shared/types/apicenter.ts';
import {
  generateNodeId,
  getChildStepArrays,
  getVarDeclareSchema,
  isValidNodeId,
} from '../src/app/shared/lib/flowUtils.ts';

export interface StoredFlowRecord {
  flowId: string;
  groupId: string;
  code: string;
  name: string;
  triggerType: 'api' | 'cron';
  tags: string[];
  description: string | null;
  layoutMode: 'vertical';
  latestVersion: number;
  publishedVersion: number | null;
  isPublished: boolean;
  hasDraftVersion: boolean;
  cronEnabled: boolean;
  rowVersion: number;
  updatedAt: string;
  publishedAt: string | null;
  draftDsl: FlowDefinition;
  versions: Array<{
    meta: FlowVersionDto;
    dsl: FlowDefinition;
  }>;
  lastCronFireTime: string | null;
  lastCronStatus: ExecutionSummaryDto['status'] | null;
}

export type MockConnectionActionDto = Omit<ConnectionActionDto, 'actionKind'> & {
  actionKind: ConnectionActionDto['actionKind'] | 'redis_op';
};

export interface StoredConnectionRecord {
  meta: Omit<ConnectionDto, 'secrets' | 'actionCount' | 'actions'>;
  secretValues: Record<string, string>;
  actions: MockConnectionActionDto[];
  dbSchema: DbTableSchemaDto[];
}

export interface StoredVariableRecord {
  variableId: string;
  varKey: string;
  valueType: GlobalVariableDto['valueType'];
  isSecret: boolean;
  rawValue: unknown;
  groupName: string;
  description?: string | null;
  rowVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface StoredOAuthClientRecord {
  dto: ApiKeyDto;
  secretHash: string;
}

export interface MockUserRecord {
  id: string;
  userName: string;
  displayName: string;
  email: string | null;
  passwordHash: string;
  isEnabled: boolean;
  failedLoginCount: number;
  lockoutEnd: string | null;
  roles: string[];
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface MockSessionRecord {
  token: string;
  userId: string;
  expiresAt: string;
}

export interface ApiCenterStore {
  nodeDescriptors: NodeDescriptorDto[];
  groups: FlowGroupDto[];
  flows: StoredFlowRecord[];
  connections: StoredConnectionRecord[];
  scriptGroups: ScriptGroupDto[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  variables: StoredVariableRecord[];
  oauthClients: StoredOAuthClientRecord[];
  executions: ExecutionDetailDto[];
  runtimeSettings: RuntimeSettingsDto;
  users: MockUserRecord[];
  sessions: Map<string, MockSessionRecord>;
  auditLogs: AuditLogDto[];
  nextAuditId: number;
}

export function createBuiltinConnectionActions(
  connectionId: string,
  kind: 'http' | 'database' | 'redis',
  now: string,
): MockConnectionActionDto[] {
  if (kind === 'database') {
    return [
      {
        actionId: `${connectionId}_db_read`,
        connectionId,
        actionCode: 'db_read',
        name: '读取数据',
        actionKind: 'db_query',
        description: '执行查询类 SQL（SELECT），支持 @param 参数绑定并返回结果集',
        spec: { operation: 'read', resultMode: 'list' },
        inputSchema: { type: 'object', properties: {} },
        outputSchema: {
          type: 'object',
          properties: {
            rows: { type: 'array', items: { type: 'object' } },
            rowCount: { type: 'integer' },
          },
        },
        rowVersion: 1,
        updatedAt: now,
      },
    ];
  }
  if (kind === 'redis') {
    const ops: Array<{ code: string; name: string; command: string; desc: string }> = [
      { code: 'get', name: '读取键值', command: 'GET', desc: '按 Key 读取缓存值并支持 JSON 自动反序列化' },
      { code: 'set', name: '写入键值', command: 'SET', desc: '写入键值并可选配置 TTL 过期时间' },
      { code: 'del', name: '删除键', command: 'DEL', desc: '删除指定缓存 Key' },
      { code: 'incr', name: '原子自增', command: 'INCR', desc: '对数值型 Key 执行原子自增，常用于限流计数' },
      { code: 'expire', name: '设置过期时间', command: 'EXPIRE', desc: '更新已有 Key 的过期秒数' },
      { code: 'set_nx', name: '原子加锁', command: 'SET NX EX', desc: '仅当 Key 不存在时原子写入并设置 TTL' },
      { code: 'unlock', name: '原子解锁', command: 'UNLOCK', desc: '校验锁令牌匹配后原子删除 Key' },
      { code: 'decr', name: '原子自减', command: 'DECR', desc: '对整数缓存 Key 执行原子递减' },
    ];
    return ops.map((op) => ({
      actionId: `${connectionId}_redis_${op.code}`,
      connectionId,
      actionCode: op.code,
      name: op.name,
      actionKind: 'redis_op',
      description: op.desc,
      spec: { command: op.command },
      inputSchema: { type: 'object', properties: {} },
      outputSchema: { type: 'object', properties: {} },
      rowVersion: 1,
      updatedAt: now,
    }));
  }
  return [];
}

export function sha256Hex(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

export function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecretHash(plain: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(plain, salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

const DEFAULT_API_RESPONSE_TEMPLATE: ApiResponseTemplateSpec = {
  enabled: true,
  httpStatus: 200,
  contentType: 'application/json',
  bodyTemplate: JSON.stringify(
    { code: 0, message: 'ok', data: '{{data}}', traceId: '{{traceId}}' },
    null,
    2,
  ),
};

const DEFAULT_ERROR_RESPONSE_TEMPLATE: ErrorTemplateSpec = {
  enabled: true,
  forceHttpStatus: null,
  contentType: 'application/json',
  bodyTemplate: JSON.stringify(
    { code: '{{error.code}}', message: '{{error.message}}', traceId: '{{traceId}}' },
    null,
    2,
  ),
};

function convertTemplateStringToParamMapping(raw: string): ParamMappingSpec {
  const trimmed = raw.trim();
  if (trimmed === '{{data}}') {
    return { sourceType: 'select', path: '' };
  }
  if (trimmed === '{{traceId}}') {
    return { sourceType: 'select', path: 'request.traceId' };
  }
  if (trimmed === '{{error.code}}') {
    return { sourceType: 'select', path: 'error.code' };
  }
  if (trimmed === '{{error.message}}') {
    return { sourceType: 'select', path: 'error.message' };
  }
  if (trimmed === '{{error.status}}') {
    return { sourceType: 'select', path: 'error.httpStatus' };
  }
  if (trimmed === '{{error.details}}') {
    return { sourceType: 'select', path: 'error.details' };
  }
  if (trimmed === '{{timestamp}}') {
    return { sourceType: 'script', expression: 'fn.nowIso()' };
  }
  if (
    raw.includes('{{traceId}}') ||
    raw.includes('{{timestamp}}') ||
    raw.includes('{{error.code}}') ||
    raw.includes('{{error.message}}') ||
    raw.includes('{{error.status}}') ||
    raw.includes('{{error.details}}')
  ) {
    return {
      sourceType: 'template',
      template: raw
        .replaceAll('{{traceId}}', '{{request.traceId}}')
        .replaceAll('{{timestamp}}', '{{fn.nowIso()}}')
        .replaceAll('{{error.status}}', '{{error.httpStatus}}'),
    };
  }
  return { sourceType: 'const', value: raw };
}

function convertJsonValueToParamMapping(node: unknown): ParamMappingSpec {
  if (node !== null && typeof node === 'object' && !Array.isArray(node)) {
    const properties: Record<string, ParamMappingSpec> = {};
    for (const [k, v] of Object.entries(node)) {
      properties[k] = convertJsonValueToParamMapping(v);
    }
    return { sourceType: 'object', properties };
  }
  if (typeof node === 'string') {
    return convertTemplateStringToParamMapping(node);
  }
  return { sourceType: 'const', value: structuredClone(node) };
}

function buildJsonTemplateBodyMapping(bodyTemplate: string | undefined): ParamMappingSpec {
  if (!bodyTemplate || !bodyTemplate.trim()) {
    return { sourceType: 'object', properties: {} };
  }
  try {
    const parsed = JSON.parse(bodyTemplate);
    return convertJsonValueToParamMapping(parsed);
  } catch {
    return { sourceType: 'object', properties: {} };
  }
}

export function buildApiResponseConfig(apiResponseTemplate?: ApiResponseTemplateSpec | null): {
  statusCode: ParamMappingSpec;
  contentType: string;
  bodyMode: 'json' | 'raw' | 'binary' | 'empty';
  headers: Record<string, ParamMappingSpec>;
  body: ParamMappingSpec;
} {
  const template = apiResponseTemplate ?? DEFAULT_API_RESPONSE_TEMPLATE;
  if (!template.enabled) {
    return {
      statusCode: { sourceType: 'const', value: 200 },
      contentType: 'application/json',
      bodyMode: 'json',
      headers: {},
      body: {
        sourceType: 'object',
        properties: {
          ok: { sourceType: 'const', value: true },
        },
      },
    };
  }

  const statusCode =
    Number.isInteger(template.httpStatus) && template.httpStatus >= 100 && template.httpStatus <= 599
      ? template.httpStatus
      : 200;
  const contentType = template.contentType?.trim() || 'application/json';
  const isJson = contentType.toLowerCase().includes('json');

  return {
    statusCode: { sourceType: 'const', value: statusCode },
    contentType,
    bodyMode: isJson ? 'json' : 'raw',
    headers: {},
    body: isJson
      ? buildJsonTemplateBodyMapping(template.bodyTemplate)
      : convertTemplateStringToParamMapping(template.bodyTemplate ?? ''),
  };
}

export function buildThrowErrorConfig(errorTemplate?: ErrorTemplateSpec | null): {
  errorCode: string;
  httpStatusCode: number;
  headers: Record<string, ParamMappingSpec>;
  message: ParamMappingSpec;
  retryable: boolean;
} {
  const template = errorTemplate ?? DEFAULT_ERROR_RESPONSE_TEMPLATE;
  const httpStatusCode =
    Number.isInteger(template.forceHttpStatus) && template.forceHttpStatus! >= 100 && template.forceHttpStatus! <= 599
      ? template.forceHttpStatus!
      : 400;

  return {
    errorCode: 'BIZ_INVALID_PARAM',
    httpStatusCode,
    headers: {},
    message: { sourceType: 'const', value: '业务校验失败' },
    retryable: false,
  };
}

export function createDefaultFlowDsl(params: {
  flowCode: string;
  name: string;
  triggerType: 'api' | 'cron';
  description?: string;
  apiResponseTemplate?: ApiResponseTemplateSpec | null;
}): FlowDefinition {
  const isApi = params.triggerType === 'api';
  const normalizedCode = params.flowCode.replace(/[^a-zA-Z0-9_-]/g, '_');
  return {
    schemaVersion: '2.0',
    flowCode: params.flowCode,
    name: params.name,
    triggerType: params.triggerType,
    tags: [],
    description: params.description ?? '',
    settings: {
      timeoutMs: 30000,
      traceMode: 'all',
      traceSampleRate: 1,
      slowThresholdMs: 3000,
      maxNestingDepth: 16,
      maxNodeCount: 200,
      maxExecutedSteps: 2000,
    },
    trigger: isApi
      ? {
          id: generateNodeId('api_trigger'),
          name: 'API 请求',
          type: 'api_trigger',
          config: {
            method: 'GET',
            path: `/v1/${normalizedCode}`,
            parameters: [],
            body: { mode: 'none' },
            auth: { type: 'none', requiredScopes: [] },
          },
        }
      : {
          id: generateNodeId('cron_trigger'),
          name: '定时触发',
          type: 'cron_trigger',
          config: {
            cronExpression: '0 */15 * * *',
            timeZone: 'Asia/Shanghai',
            enabled: true,
            concurrencyPolicy: 'skip',
            maxQueueSize: 10,
            maxConcurrency: 1,
            misfirePolicy: 'ignore',
            misfireGraceSeconds: 60,
          },
        },
    steps: [],
    response: isApi
      ? {
          id: generateNodeId('api_response'),
          name: '返回数据',
          type: 'api_response',
          config: buildApiResponseConfig(params.apiResponseTemplate),
        }
      : null,
  };
}

export function createFlowEditorTemplate(
  triggerType?: 'api' | 'cron',
  apiResponseTemplate?: ApiResponseTemplateSpec | null,
): FlowDefinition {
  const settings = {
    timeoutMs: 30000,
    traceMode: 'all' as const,
    traceSampleRate: 1,
    slowThresholdMs: 3000,
    maxNestingDepth: 16,
    maxNodeCount: 200,
    maxExecutedSteps: 2000,
  };

  if (triggerType === 'cron') {
    return {
      schemaVersion: '2.0',
      flowCode: '',
      name: '定时触发1',
      triggerType: 'cron',
      tags: [],
      description: '',
      settings,
      trigger: {
        id: generateNodeId('cron_trigger'),
        name: '定时触发1',
        type: 'cron_trigger',
        config: {
          cronExpression: '*/15 * * * *',
          timeZone: 'Asia/Shanghai',
          enabled: true,
          concurrencyPolicy: 'skip',
          maxQueueSize: 3,
          maxConcurrency: 1,
          misfirePolicy: 'ignore',
          misfireGraceSeconds: 60,
        },
      },
      steps: [],
      response: null,
    };
  }

  const isSelectedApi = triggerType === 'api';
  return {
    schemaVersion: '2.0',
    flowCode: '',
    name: isSelectedApi ? 'API 请求1' : '',
    triggerType: 'api',
    tags: [],
    description: '',
    settings,
    trigger: {
      id: generateNodeId('api_trigger'),
      name: isSelectedApi ? 'API 请求1' : '',
      type: 'api_trigger',
      config: {
        method: 'POST',
        path: '/v1/new_api',
        parameters: [],
        body: {
          mode: 'raw',
          contentType: 'application/json',
          schema: { type: 'object', properties: {} },
        },
        auth: { type: 'none' },
      },
    },
    steps: [],
    response: isSelectedApi
      ? {
          id: generateNodeId('api_response'),
          name: '返回数据1',
          type: 'api_response',
          config: buildApiResponseConfig(apiResponseTemplate),
        }
      : null,
  };
}

export function normalizePath(rawPath: string): string {
  const trimmed = rawPath.trim();
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

export function toFlowSummary(record: StoredFlowRecord): FlowSummaryDto {
  const publishedVer = record.publishedVersion
    ? record.versions.find((v) => v.meta.version === record.publishedVersion)?.meta ?? null
    : null;
  return {
    flowId: record.flowId,
    groupId: record.groupId,
    code: record.code,
    name: record.name,
    triggerType: record.triggerType,
    tags: [...record.tags],
    description: record.description,
    layoutMode: record.layoutMode,
    latestVersion: record.latestVersion,
    publishedVersion: record.publishedVersion,
    isPublished: record.isPublished,
    hasDraftVersion: record.hasDraftVersion,
    publishedHttpMethod: publishedVer?.httpMethod ?? null,
    publishedNormalizedPath: publishedVer?.normalizedPath ?? null,
    publishedCronExpression: publishedVer?.cronExpression ?? null,
    publishedTimeZone: publishedVer?.timeZone ?? null,
    cronEnabled: record.cronEnabled,
    rowVersion: record.rowVersion,
    updatedAt: record.updatedAt,
    publishedAt: record.publishedAt,
  };
}

export function toFlowDetail(record: StoredFlowRecord): FlowDetailDto {
  return {
    flowId: record.flowId,
    groupId: record.groupId,
    code: record.code,
    name: record.name,
    triggerType: record.triggerType,
    tags: [...record.tags],
    description: record.description,
    layoutMode: record.layoutMode,
    latestVersion: record.latestVersion,
    publishedVersion: record.publishedVersion,
    isPublished: record.isPublished,
    hasDraftVersion: record.hasDraftVersion,
    cronEnabled: record.cronEnabled,
    rowVersion: record.rowVersion,
    updatedAt: record.updatedAt,
    publishedAt: record.publishedAt,
    draftDsl: structuredClone(record.draftDsl),
  };
}

export function toConnectionDto(record: StoredConnectionRecord, includeActions = false): ConnectionDto {
  const secrets: Record<string, SecretEchoValue> = {};
  const defaultKey = record.meta.kind === 'http' ? 'bearerToken' : 'password';
  const keys = new Set<string>([defaultKey, ...Object.keys(record.secretValues)]);
  for (const key of keys) {
    secrets[key] = {
      hasValue: Boolean(record.secretValues[key]),
      maskedValue: '***',
    };
  }
  return {
    ...structuredClone(record.meta),
    secrets,
    actionCount: record.actions.length,
    ...(includeActions ? { actions: structuredClone(record.actions) as ConnectionActionDto[] } : {}),
  };
}

export function applySecretPatch(
  existing: Record<string, string>,
  patch?: Record<string, SecretFieldPatch>,
): Record<string, string> {
  const next = { ...existing };
  if (!patch) return next;
  for (const [key, op] of Object.entries(patch)) {
    if (op.mode === 'set') {
      next[key] = op.value;
    } else if (op.mode === 'clear') {
      delete next[key];
    }
  }
  return next;
}

export function toGlobalVariableDto(record: StoredVariableRecord): GlobalVariableDto {
  return {
    variableId: record.variableId,
    varKey: record.varKey,
    valueType: record.valueType,
    isSecret: record.isSecret,
    value: record.isSecret
      ? {
          hasValue:
            record.rawValue !== undefined &&
            record.rawValue !== null &&
            String(record.rawValue).length > 0,
          maskedValue: '***',
        }
      : record.rawValue,
    groupName: record.groupName,
    description: record.description ?? null,
    rowVersion: record.rowVersion,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function toExecutionSummary(detail: ExecutionDetailDto): ExecutionSummaryDto {
  return {
    executionId: detail.executionId,
    traceId: detail.traceId,
    flowId: detail.flowId,
    flowCode: detail.flowCode,
    flowName: detail.flowName,
    flowVersion: detail.flowVersion,
    triggerType: detail.triggerType,
    triggerSource: detail.triggerSource,
    status: detail.status,
    startedAt: detail.startedAt,
    finishedAt: detail.finishedAt,
    durationMs: detail.durationMs,
    summary: structuredClone(detail.summary),
    errorSummary: detail.errorSummary ? structuredClone(detail.errorSummary) : null,
  };
}

export function parseIfMatch(headerValue?: string): { present: boolean; valid: boolean; rowVersion: number | null } {
  const raw = headerValue?.trim() ?? '';
  if (!raw) return { present: false, valid: true, rowVersion: null };
  const match = /^(?:[Ww]\/)?"[Vv](\d+)"$/.exec(raw);
  if (!match) return { present: true, valid: false, rowVersion: null };
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed)
    ? { present: true, valid: true, rowVersion: parsed }
    : { present: true, valid: false, rowVersion: null };
}

export function appendAudit(
  store: ApiCenterStore,
  entry: {
    entityType: string;
    entityId: string | null;
    entityCode: string | null;
    action: string;
    beforeSnapshot?: unknown | null;
    detail?: unknown | null;
  },
): void {
  store.auditLogs.unshift({
    id: store.nextAuditId++,
    entityType: entry.entityType,
    entityId: entry.entityId,
    entityCode: entry.entityCode,
    action: entry.action,
    beforeSnapshot: entry.beforeSnapshot === undefined ? null : structuredClone(entry.beforeSnapshot),
    detail: entry.detail === undefined ? null : entry.detail,
    operatedAt: new Date().toISOString(),
  });
  if (store.auditLogs.length > 500) {
    store.auditLogs.length = 500;
  }
}

export function collectConnectionReferences(
  store: ApiCenterStore,
  connectionCode: string,
): AssetReferenceDto[] {
  const refs: AssetReferenceDto[] = [];
  const scanDsl = (flow: StoredFlowRecord, dsl: FlowDefinition, scope: 'draft' | 'published') => {
    const walk = (nodes: FlowNode[]) => {
      for (const n of nodes) {
        if (n.type === 'connector_invoke' && n.config.connectionCode === connectionCode) {
          refs.push({
            sourceType: 'flow',
            sourceId: flow.flowId,
            sourceCode: flow.code,
            sourceName: flow.name,
            scope,
            targetType: n.config.mode === 'action' ? 'connection_action' : 'connection',
            targetKey:
              n.config.mode === 'action'
                ? `${connectionCode}.${n.config.actionCode}`
                : connectionCode,
          });
        } else if (
          (n.type === 'db_transaction' || n.type === 'redis_lock') &&
          n.config.connectionCode === connectionCode
        ) {
          refs.push({
            sourceType: 'flow',
            sourceId: flow.flowId,
            sourceCode: flow.code,
            sourceName: flow.name,
            scope,
            targetType: 'connection',
            targetKey: connectionCode,
          });
        }
        for (const list of getChildStepArrays(n)) walk(list);
      }
    };
    walk(dsl.steps);
  };

  for (const flow of store.flows) {
    scanDsl(flow, flow.draftDsl, 'draft');
    if (flow.publishedVersion) {
      const pub = flow.versions.find((v) => v.meta.version === flow.publishedVersion);
      if (pub) scanDsl(flow, pub.dsl, 'published');
    }
  }
  return refs;
}

export function countScriptModuleReferences(store: ApiCenterStore, moduleCode: string): number {
  let count = 0;
  const serializedNeedle = `"moduleCode":"${moduleCode}"`;
  for (const flow of store.flows) {
    if (JSON.stringify(flow.draftDsl).includes(serializedNeedle)) count += 1;
  }
  for (const mod of store.scriptModules) {
    if (mod.deps.some((d) => d.type === 'script_module' && d.ref === moduleCode)) count += 1;
  }
  return count;
}

const IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function countAllNodes(dsl: FlowDefinition): number {
  let count = 1 + (dsl.response ? 1 : 0);
  const walk = (nodes: FlowNode[]) => {
    for (const n of nodes) {
      count += 1;
      for (const list of getChildStepArrays(n)) walk(list);
    }
  };
  walk(dsl.steps);
  return count;
}

export function validateFlowDsl(dsl: FlowDefinition): ValidationDiagnostic[] {
  const diags: ValidationDiagnostic[] = [];
  const seenIds = new Set<string>();

  const registerNode = (node: FlowNode, fieldPath: string): string => {
    const diagnosticNodeId =
      typeof node.id === 'string' && node.id.trim()
        ? node.id
        : typeof node.name === 'string' && node.name.trim()
          ? node.name
          : node.type;
    if (typeof node.id !== 'string' || !isValidNodeId(node.id)) {
      diags.push({
        severity: 'error',
        nodeId: diagnosticNodeId,
        fieldPath: `${fieldPath}.id`,
        code: 'FLOW_DSL_INVALID',
        message: `节点 ID "${String(node.id ?? '')}" 非法：须符合 ^[a-zA-Z][a-zA-Z0-9_]{1,63}$ 且不能为 output/error`,
      });
    } else if (seenIds.has(node.id)) {
      diags.push({
        severity: 'error',
        nodeId: node.id,
        fieldPath: `${fieldPath}.id`,
        code: 'FLOW_DSL_INVALID',
        message: `节点 ID "${node.id}" 在当前编排中重复`,
      });
    } else {
      seenIds.add(node.id);
    }
    if (typeof node.name !== 'string' || !node.name.trim()) {
      diags.push({
        severity: 'error',
        nodeId: diagnosticNodeId,
        fieldPath: `${fieldPath}.name`,
        code: 'FLOW_DSL_INVALID',
        message: '节点名称不能为空',
      });
    }
    return diagnosticNodeId;
  };

  const validateBranch = (
    nodeId: string,
    branch: { id: string; label?: string; name?: string },
    displayField: 'label' | 'name',
    index: number,
    seenBranchIds: Set<string>,
  ): void => {
    const branchId = typeof branch.id === 'string' ? branch.id : '';
    if (!branchId.trim()) {
      diags.push({
        severity: 'error',
        nodeId,
        fieldPath: `config.branches[${index}].id`,
        code: 'FLOW_DSL_INVALID',
        message: '分支缺少 id',
      });
    } else if (seenBranchIds.has(branchId)) {
      diags.push({
        severity: 'error',
        nodeId,
        fieldPath: `config.branches[${index}].id`,
        code: 'FLOW_DSL_INVALID',
        message: `分支 id "${branchId}" 重复`,
      });
    } else {
      seenBranchIds.add(branchId);
    }
    const display = displayField === 'label' ? branch.label : branch.name;
    if (typeof display !== 'string' || !display.trim()) {
      diags.push({
        severity: 'error',
        nodeId,
        fieldPath: `config.branches[${index}].${displayField}`,
        code: 'FLOW_DSL_INVALID',
        message: `分支 ${displayField} 不能为空`,
      });
    }
  };

  const triggerNodeId = registerNode(dsl.trigger, 'trigger');
  if (dsl.trigger.type === 'api_trigger') {
    const p = dsl.trigger.config.path || '';
    if (!p.startsWith('/')) {
      diags.push({
        severity: 'error',
        nodeId: triggerNodeId,
        fieldPath: 'config.path',
        code: 'DSL_INVALID_PATH',
        message: '请求路径必须以 / 开头',
      });
    }
    if (p.startsWith('/oauth/token') || p === '/health/live' || p === '/health/ready') {
      diags.push({
        severity: 'error',
        nodeId: triggerNodeId,
        fieldPath: 'config.path',
        code: 'DSL_RESERVED_PATH',
        message: '路径不能使用数据面保留路径 /oauth/token、/health/live 或 /health/ready',
      });
    }
    if (p.includes('..')) {
      diags.push({
        severity: 'error',
        nodeId: triggerNodeId,
        fieldPath: 'config.path',
        code: 'DSL_INVALID_PATH',
        message: '路径不能包含 ".."',
      });
    }
  } else {
    const parts = (dsl.trigger.config.cronExpression || '').trim().split(/\s+/);
    if (parts.length < 5 || parts.length > 6) {
      diags.push({
        severity: 'error',
        nodeId: triggerNodeId,
        fieldPath: 'config.cronExpression',
        code: 'DSL_INVALID_CRON',
        message: 'Cron 表达式须为 5 位或 6 位',
      });
    }
  }

  if (dsl.response) registerNode(dsl.response, 'response');

  const walk = (
    nodes: FlowNode[],
    depth: number,
    inTx: boolean,
    loopAliases: Set<string>,
    declaredVars: Set<string>,
  ) => {
    if (depth > (dsl.settings.maxNestingDepth || 16)) {
      diags.push({
        severity: 'error',
        nodeId: nodes[0] ? nodes[0].id || nodes[0].name : dsl.trigger.id,
        code: 'DSL_MAX_DEPTH_EXCEEDED',
        message: `超过最大嵌套深度 ${dsl.settings.maxNestingDepth}`,
      });
    }
    const localVars = new Set(declaredVars);
    for (const node of nodes) {
      const nodeId = registerNode(node, 'steps');

      if (node.type === 'var_declare') {
        const schema = getVarDeclareSchema(node);
        for (const varName of Object.keys(schema.properties ?? {})) {
          if (!varName || !IDENTIFIER_RE.test(varName)) {
            diags.push({
              severity: 'error',
              nodeId,
              code: 'DSL_INVALID_VAR_NAME',
              message: `变量名 "${varName}" 不合法`,
            });
          } else if (varName === 'error') {
            diags.push({
              severity: 'error',
              nodeId,
              code: 'DSL_RESERVED_VAR_NAME',
              message: '变量名不能使用保留名 error',
            });
          } else if (localVars.has(varName)) {
            diags.push({
              severity: 'warning',
              nodeId,
              code: 'DSL_DUPLICATE_VAR',
              message: `变量 "${varName}" 在当前作用域重复声明`,
            });
          }
          localVars.add(varName);
        }
      }

      if (node.type === 'parallel') {
        if (inTx) {
          diags.push({
            severity: 'error',
            nodeId,
            code: 'DSL_PARALLEL_IN_TX',
            message: 'db_transaction 内严禁嵌套 parallel',
          });
        }
        if (node.config.branches.length < 2) {
          diags.push({
            severity: 'error',
            nodeId,
            code: 'DSL_PARALLEL_BRANCHES',
            message: '并行分支至少需要 2 条支路',
          });
        }
        const branchIds = new Set<string>();
        node.config.branches.forEach((b, idx) => validateBranch(nodeId, b, 'name', idx, branchIds));
        for (const b of node.config.branches) {
          walk(b.steps, depth + 1, inTx, new Set(loopAliases), new Set(localVars));
        }
      } else if (node.type === 'condition') {
        const branchIds = new Set<string>();
        node.config.branches.forEach((b, idx) => validateBranch(nodeId, b, 'label', idx, branchIds));
        for (const b of node.config.branches) {
          walk(b.steps, depth + 1, inTx, new Set(loopAliases), new Set(localVars));
        }
      } else if (node.type === 'foreach') {
        const nextAliases = new Set(loopAliases);
        nextAliases.add(node.config.itemAlias || 'item');
        nextAliases.add(node.config.indexAlias || 'index');
        walk(node.config.steps, depth + 1, inTx, nextAliases, new Set(localVars));
      } else if (node.type === 'while') {
        walk(node.config.steps, depth + 1, inTx, new Set(loopAliases), new Set(localVars));
      } else if (node.type === 'try_catch') {
        walk(node.config.trySteps, depth + 1, inTx, new Set(loopAliases), new Set(localVars));
        walk(node.config.catchSteps, depth + 1, inTx, new Set(loopAliases), new Set(localVars));
      } else if (node.type === 'db_transaction') {
        if (!node.config.connectionCode) {
          diags.push({
            severity: 'error',
            nodeId,
            code: 'DSL_MISSING_CONNECTION',
            message: '数据库事务必须绑定读写数据库连接',
          });
        }
        walk(node.config.steps, depth + 1, true, new Set(loopAliases), new Set(localVars));
      } else if (node.type === 'redis_lock') {
        if (!node.config.connectionCode) {
          diags.push({
            severity: 'error',
            nodeId,
            code: 'DSL_MISSING_CONNECTION',
            message: 'Redis 资源锁必须绑定 Redis 连接',
          });
        }
        walk(node.config.steps, depth + 1, inTx, new Set(loopAliases), new Set(localVars));
      }
    }
  };

  walk(dsl.steps, 1, false, new Set(), new Set());

  const total = countAllNodes(dsl);
  if (total > (dsl.settings.maxNodeCount || 200)) {
    diags.push({
      severity: 'error',
      nodeId: dsl.trigger.id,
      code: 'DSL_MAX_NODES_EXCEEDED',
      message: `节点总数 ${total} 超过上限 ${dsl.settings.maxNodeCount}`,
    });
  }

  return diags;
}

export function validateFlowWithStore(
  store: ApiCenterStore,
  dsl: FlowDefinition,
): ValidationDiagnostic[] {
  if (!dsl.trigger) {
    return [
      {
        severity: 'error',
        nodeId: 'trigger',
        fieldPath: 'trigger',
        code: 'FLOW_DSL_INVALID',
        message: '编排缺少 trigger 入口节点。',
      },
    ];
  }
  const diags = validateFlowDsl(dsl);
  const connCodes = new Set(store.connections.map((c) => c.meta.code));
  const walk = (nodes: FlowNode[]) => {
    for (const n of nodes) {
      if (n.type === 'connector_invoke' && n.config.connectionCode && !connCodes.has(n.config.connectionCode)) {
        diags.push({
          severity: 'error',
          nodeId: n.id,
          fieldPath: 'config.connectionCode',
          code: 'DSL_CONNECTION_NOT_FOUND',
          message: `引用的连接 "${n.config.connectionCode}" 不存在`,
        });
      }
      if (n.type === 'db_transaction' && n.config.connectionCode && !connCodes.has(n.config.connectionCode)) {
        diags.push({
          severity: 'error',
          nodeId: n.id,
          fieldPath: 'config.connectionCode',
          code: 'DSL_CONNECTION_NOT_FOUND',
          message: `数据库事务引用的连接 "${n.config.connectionCode}" 不存在`,
        });
      }
      if (n.type === 'redis_lock' && n.config.connectionCode && !connCodes.has(n.config.connectionCode)) {
        diags.push({
          severity: 'error',
          nodeId: n.id,
          fieldPath: 'config.connectionCode',
          code: 'DSL_CONNECTION_NOT_FOUND',
          message: `Redis 资源锁引用的连接 "${n.config.connectionCode}" 不存在`,
        });
      }
      for (const list of getChildStepArrays(n)) walk(list);
    }
  };
  walk(dsl.steps);
  return diags;
}

function flattenNodesWithScope(dsl: FlowDefinition): Map<string, { node: FlowNode; scopePath: string }> {
  const map = new Map<string, { node: FlowNode; scopePath: string }>();
  map.set(dsl.trigger.id, { node: dsl.trigger, scopePath: `root/${dsl.trigger.id}` });
  const walk = (nodes: FlowNode[], parentScope: string) => {
    for (const n of nodes) {
      const sp = `${parentScope}/${n.id}`;
      map.set(n.id, { node: n, scopePath: sp });
      switch (n.type) {
        case 'condition':
        case 'parallel':
          for (const b of n.config.branches) {
            walk(b.steps, `${sp}[${b.id}]`);
          }
          break;
        case 'foreach':
        case 'while':
          walk(n.config.steps, `${sp}[0]`);
          break;
        case 'try_catch':
          walk(n.config.trySteps, `${sp}[try]`);
          walk(n.config.catchSteps, `${sp}[catch]`);
          break;
        case 'db_transaction':
          walk(n.config.steps, `${sp}[tx]`);
          break;
        case 'redis_lock':
          walk(n.config.steps, `${sp}[lock]`);
          break;
        default:
          break;
      }
    }
  };
  walk(dsl.steps, 'root');
  if (dsl.response) {
    map.set(dsl.response.id, { node: dsl.response, scopePath: `root/${dsl.response.id}` });
  }
  return map;
}

export function computeFlowDiff(
  flowId: string,
  fromLabel: string,
  toLabel: string,
  fromDsl: FlowDefinition,
  toDsl: FlowDefinition,
): FlowVersionDiffDto {
  const fromMap = flattenNodesWithScope(fromDsl);
  const toMap = flattenNodesWithScope(toDsl);
  const allIds = new Set<string>([...fromMap.keys(), ...toMap.keys()]);
  const nodes: FlowVersionNodeDiffDto[] = [];
  let addedCount = 0;
  let removedCount = 0;
  let modifiedCount = 0;

  for (const nodeId of allIds) {
    const before = fromMap.get(nodeId);
    const after = toMap.get(nodeId);
    if (!before && after) {
      addedCount += 1;
      nodes.push({
        nodeId,
        nodeType: after.node.type,
        nodeName: after.node.name,
        scopePath: after.scopePath,
        changeKind: 'added',
        beforeNode: null,
        afterNode: structuredClone(after.node),
        changedFields: ['*'],
      });
    } else if (before && !after) {
      removedCount += 1;
      nodes.push({
        nodeId,
        nodeType: before.node.type,
        nodeName: before.node.name,
        scopePath: before.scopePath,
        changeKind: 'removed',
        beforeNode: structuredClone(before.node),
        afterNode: null,
        changedFields: ['*'],
      });
    } else if (before && after) {
      if (JSON.stringify(before.node) !== JSON.stringify(after.node)) {
        modifiedCount += 1;
        const changedFields: string[] = [];
        if (before.node.name !== after.node.name) changedFields.push('name');
        if (JSON.stringify(before.node.config) !== JSON.stringify(after.node.config)) {
          changedFields.push('config');
        }
        if (JSON.stringify(before.node.errorPolicy) !== JSON.stringify(after.node.errorPolicy)) {
          changedFields.push('errorPolicy');
        }
        nodes.push({
          nodeId,
          nodeType: after.node.type,
          nodeName: after.node.name,
          scopePath: after.scopePath,
          changeKind: 'modified',
          beforeNode: structuredClone(before.node),
          afterNode: structuredClone(after.node),
          changedFields,
        });
      }
    }
  }

  return {
    flowId,
    fromLabel,
    toLabel,
    triggerChanged: JSON.stringify(fromDsl.trigger) !== JSON.stringify(toDsl.trigger),
    responseChanged: JSON.stringify(fromDsl.response) !== JSON.stringify(toDsl.response),
    settingsChanged: JSON.stringify(fromDsl.settings) !== JSON.stringify(toDsl.settings),
    addedCount,
    removedCount,
    modifiedCount,
    nodes,
  };
}

export function buildOpenApiDocument(store: ApiCenterStore) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const flow of store.flows) {
    if (!flow.isPublished || flow.triggerType !== 'api' || !flow.publishedVersion) continue;
    const ver = flow.versions.find((v) => v.meta.version === flow.publishedVersion);
    if (!ver || ver.dsl.trigger.type !== 'api_trigger') continue;
    const cfg = ver.dsl.trigger.config;
    const pathKey = normalizePath(cfg.path);
    const methodKey = cfg.method.toLowerCase();
    if (!paths[pathKey]) paths[pathKey] = {};
    paths[pathKey][methodKey] = {
      operationId: flow.code,
      summary: flow.name,
      description: flow.description ?? '',
      tags: flow.tags.length > 0 ? flow.tags : ['ApiCenter'],
      parameters: cfg.parameters.map((p) => ({
        name: p.name,
        in: p.in,
        required: p.in === 'path' ? true : p.required,
        description: p.description ?? '',
        schema: { type: p.dataType === 'array' ? 'array' : p.dataType },
      })),
      responses: {
        '200': {
          description: 'Success',
          content: {
            [ver.dsl.response?.config.contentType || 'application/json']: {
              schema: { type: 'object' },
            },
          },
        },
      },
    };
  }
  return {
    openapi: '3.0.3',
    info: {
      title: 'ApiCenter Dynamic Gateway',
      version: '2.0.0',
      description: 'Live OpenAPI 3.0.3 specification generated from published API orchestration flows.',
    },
    paths,
  };
}

function matchCronPart(part: string, value: number): boolean {
  if (part === '*' || part === '?') return true;
  for (const segment of part.split(',')) {
    const trimmed = segment.trim();
    if (!trimmed) continue;
    if (trimmed.includes('/')) {
      const [base, stepStr] = trimmed.split('/');
      const step = Number.parseInt(stepStr, 10);
      if (!Number.isFinite(step) || step <= 0) continue;
      if (base === '*' || base === '') {
        if (value % step === 0) return true;
      } else if (base.includes('-')) {
        const [start, end] = base.split('-').map((n) => Number.parseInt(n, 10));
        if (value >= start && value <= end && (value - start) % step === 0) return true;
      } else {
        const start = Number.parseInt(base, 10);
        if (value >= start && (value - start) % step === 0) return true;
      }
    } else if (trimmed.includes('-')) {
      const [start, end] = trimmed.split('-').map((n) => Number.parseInt(n, 10));
      if (value >= start && value <= end) return true;
    } else {
      const num = Number.parseInt(trimmed, 10);
      if (value === num) return true;
    }
  }
  return false;
}

export function previewCronNextRuns(cronExpression: string, count = 5): string[] {
  const parts = cronExpression.trim().split(/\s+/);
  if (parts.length < 5 || parts.length > 6) {
    throw new Error('Cron 表达式须为 5 位或 6 位');
  }
  const hasSeconds = parts.length === 6;
  const minPart = hasSeconds ? parts[1] : parts[0];
  const hourPart = hasSeconds ? parts[2] : parts[1];
  const domPart = hasSeconds ? parts[3] : parts[2];
  const monPart = hasSeconds ? parts[4] : parts[3];
  const dowPart = hasSeconds ? parts[5] : parts[4];

  const runs: string[] = [];
  const cursor = new Date();
  cursor.setSeconds(0, 0);
  cursor.setMinutes(cursor.getMinutes() + 1);

  const maxMinutesToScan = 60 * 24 * 60;
  for (let i = 0; i < maxMinutesToScan && runs.length < count; i += 1) {
    const m = cursor.getMinutes();
    const h = cursor.getHours();
    const dom = cursor.getDate();
    const mon = cursor.getMonth() + 1;
    const dow = cursor.getDay();
    if (
      matchCronPart(minPart, m) &&
      matchCronPart(hourPart, h) &&
      matchCronPart(domPart, dom) &&
      matchCronPart(monPart, mon) &&
      matchCronPart(dowPart, dow)
    ) {
      runs.push(cursor.toISOString());
    }
    cursor.setMinutes(cursor.getMinutes() + 1);
  }
  return runs;
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return true;
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function validateOutboundUrl(
  rawUrl: string,
  blockPrivateNetworks: boolean,
): { ok: true; url: URL } | { ok: false; message: string; code: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, code: 'CONN_INVALID_URL', message: '目标 URL 格式无效' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, code: 'CONN_INVALID_SCHEME', message: '仅允许 http 或 https 协议' };
  }
  const host = parsed.hostname.toLowerCase();
  if (blockPrivateNetworks) {
    if (
      host === 'localhost' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return { ok: false, code: 'SSRF_BLOCKED', message: `SSRF 防护已拦截私网主机：${host}` };
    }
    const ipType = net.isIP(host.replace(/^\[|\]$/g, ''));
    if (ipType === 4 && isPrivateIpv4(host)) {
      return { ok: false, code: 'SSRF_BLOCKED', message: `SSRF 防护已拦截私网地址：${host}` };
    }
    if (ipType === 6) {
      const bare = host.replace(/^\[|\]$/g, '');
      if (bare === '::1' || bare.startsWith('fc') || bare.startsWith('fd') || bare.startsWith('fe80')) {
        return { ok: false, code: 'SSRF_BLOCKED', message: `SSRF 防护已拦截私网 IPv6 地址：${host}` };
      }
    }
  }
  return { ok: true, url: parsed };
}

function collectSandboxDepSources(
  deps: ScriptModuleDep[],
  store: ApiCenterStore,
): Record<string, string> {
  const sources: Record<string, string> = Object.create(null);
  const visitedModules = new Set<string>();

  const visitDeps = (list: ScriptModuleDep[]) => {
    for (const dep of list) {
      if (dep.type === 'script_module') {
        const target = store.scriptModules.find((m) => m.moduleCode === dep.ref);
        if (!target) continue;
        const code = target.code ?? 'module.exports = {};';
        sources[target.moduleCode] = code;
        if (dep.alias) sources[dep.alias] = code;
        if (!visitedModules.has(target.moduleCode)) {
          visitedModules.add(target.moduleCode);
          visitDeps(target.deps);
        }
      } else if (dep.type === 'js_package') {
        const pkg = store.jsPackages.find((p) => p.packageName === dep.ref && p.enabled);
        if (!pkg) continue;
        const code = pkg.bundleCode ?? 'module.exports = {};';
        sources[pkg.packageName] = code;
        sources[pkg.defaultAlias] = code;
        if (dep.alias) sources[dep.alias] = code;
      }
    }
  };

  visitDeps(deps);
  return sources;
}

export function executeScriptModuleInSandbox(
  code: string,
  exportName: string,
  args: unknown[],
  options?: { store?: ApiCenterStore; deps?: ScriptModuleDep[] },
): { durationMs: number; result: unknown } {
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(exportName)) {
    throw new Error(`导出函数名 "${exportName}" 不合法`);
  }
  const serializedArgs = JSON.stringify(args);
  const serializedExport = JSON.stringify(exportName);
  const depSources =
    options?.store && options.deps && options.deps.length > 0
      ? collectSandboxDepSources(options.deps, options.store)
      : {};
  const serializedDepSources = JSON.stringify(depSources);

  // Execute strictly inside an isolated V8 context with zero host object references.
  // Data crosses the boundary exclusively as serialized JSON strings.
  const wrapped = `
    "use strict";
    const __depSources = JSON.parse(${JSON.stringify(serializedDepSources)});
    const __depCache = Object.create(null);
    function require(id) {
      if (Object.prototype.hasOwnProperty.call(__depCache, id)) return __depCache[id];
      if (!Object.prototype.hasOwnProperty.call(__depSources, id)) {
        throw new Error('未引入脚本依赖 "' + id + '"，请先在「脚本引用」中配置');
      }
      const depMod = { exports: {} };
      const loader = new Function('module', 'exports', 'require', __depSources[id]);
      loader(depMod, depMod.exports, require);
      __depCache[id] = depMod.exports;
      return depMod.exports;
    }
    const module = { exports: {} };
    const exports = module.exports;
    (function(module, exports, require) {
      ${code}
    })(module, exports, require);
    const fnName = ${serializedExport};
    const targetFn = module.exports && module.exports[fnName];
    if (typeof targetFn !== 'function') {
      throw new Error('Export "' + fnName + '" is not a function');
    }
    const parsedArgs = JSON.parse(${JSON.stringify(serializedArgs)});
    const out = targetFn.apply(null, Array.isArray(parsedArgs) ? parsedArgs : [parsedArgs]);
    JSON.stringify(out === undefined ? null : out);
  `;

  const started = Date.now();
  const sandbox = vm.createContext(Object.create(null));
  const jsonOutput = vm.runInContext(wrapped, sandbox, { timeout: 1000 }) as string;
  const durationMs = Math.max(1, Date.now() - started);
  return {
    durationMs,
    result: jsonOutput ? JSON.parse(jsonOutput) : null,
  };
}

export function toCronJobDto(flow: StoredFlowRecord): CronJobDto | null {
  if (!flow.isPublished || flow.triggerType !== 'cron' || !flow.publishedVersion) return null;
  const ver = flow.versions.find((v) => v.meta.version === flow.publishedVersion);
  if (!ver || ver.dsl.trigger.type !== 'cron_trigger') return null;
  const cfg = ver.dsl.trigger.config;
  let nextFireTime: string | null = null;
  if (flow.cronEnabled) {
    try {
      nextFireTime = previewCronNextRuns(cfg.cronExpression, 1)[0] ?? null;
    } catch {
      nextFireTime = null;
    }
  }
  return {
    flowId: flow.flowId,
    flowCode: flow.code,
    flowName: flow.name,
    publishedVersion: flow.publishedVersion,
    cronExpression: cfg.cronExpression,
    timeZone: cfg.timeZone,
    cronEnabled: flow.cronEnabled,
    concurrencyPolicy: cfg.concurrencyPolicy,
    nextFireTime,
    lastFireTime: flow.lastCronFireTime,
    lastStatus: flow.lastCronStatus,
    runningExecutions: [],
  };
}

export function buildCronJobs(store: ApiCenterStore): CronJobDto[] {
  const jobs: CronJobDto[] = [];
  for (const flow of store.flows) {
    const dto = toCronJobDto(flow);
    if (dto) jobs.push(dto);
  }
  return jobs;
}

export function synthesizeCronExecution(flow: StoredFlowRecord): ExecutionDetailDto {
  const now = new Date();
  const executionId = newId('exec');
  const traceId = `tr_${crypto.randomBytes(12).toString('hex')}`;
  const activeVersion = flow.publishedVersion ?? flow.latestVersion;
  const ver = flow.versions.find((v) => v.meta.version === activeVersion);
  const dsl = structuredClone(ver?.dsl ?? flow.draftDsl);

  const nodes: ExecutionNodeRecordDto[] = [];
  let seqNo = 1;
  let elapsedMs = 0;

  nodes.push({
    seqNo: seqNo++,
    parentSeqNo: null,
    nodeId: dsl.trigger.id,
    nodeType: dsl.trigger.type,
    nodeName: dsl.trigger.name,
    scopePath: 'root',
    iterationIndex: null,
    attempt: 1,
    status: 'succeeded',
    startedAt: new Date(now.getTime() + elapsedMs).toISOString(),
    durationMs: 4,
    truncated: false,
    input: { triggerSource: 'manual', scheduledTime: now.toISOString() },
    output: { firedAt: now.toISOString(), triggerSource: 'manual' },
    meta: { timeZone: dsl.trigger.type === 'cron_trigger' ? dsl.trigger.config.timeZone : 'Asia/Shanghai' },
    logs: [{ level: 'info', message: '手动触发 Cron 编排任务', timestamp: now.toISOString() }],
    error: null,
  });
  elapsedMs += 4;

  const walk = (list: FlowNode[], parentScope: string, parentSeq: number | null) => {
    for (const node of list) {
      const mySeq = seqNo++;
      const dur = node.type === 'connector_invoke' ? 28 : 9;
      const recTime = new Date(now.getTime() + elapsedMs).toISOString();
      nodes.push({
        seqNo: mySeq,
        parentSeqNo: parentSeq,
        nodeId: node.id,
        nodeType: node.type,
        nodeName: node.name,
        scopePath: parentScope,
        iterationIndex: null,
        attempt: 1,
        status: 'succeeded',
        startedAt: recTime,
        durationMs: dur,
        truncated: false,
        input: { nodeId: node.id },
        output:
          node.type === 'foreach'
            ? { totalCount: 2, completedCount: 2 }
            : { ok: true, processedRows: 2 },
        meta: { nodeType: node.type },
        logs: [{ level: 'info', message: `节点 ${node.name} 执行完成`, timestamp: recTime }],
        error: null,
      });
      elapsedMs += dur;

      const childScope = `${parentScope}/${node.id}`;
      if (node.type === 'foreach' || node.type === 'while') {
        walk(node.config.steps, `${childScope}[0]`, mySeq);
      } else if (node.type === 'condition' && node.config.branches[0]) {
        walk(node.config.branches[0].steps, `${childScope}[${node.config.branches[0].id}]`, mySeq);
      } else if (node.type === 'parallel') {
        for (const b of node.config.branches) {
          walk(b.steps, `${childScope}[${b.id}]`, mySeq);
        }
      } else if (node.type === 'try_catch') {
        walk(node.config.trySteps, `${childScope}[try]`, mySeq);
        walk(node.config.catchSteps, `${childScope}[catch]`, mySeq);
      } else if (node.type === 'db_transaction') {
        walk(node.config.steps, `${childScope}[tx]`, mySeq);
      } else if (node.type === 'redis_lock') {
        walk(node.config.steps, `${childScope}[lock]`, mySeq);
      }
    }
  };
  walk(dsl.steps, 'root', null);

  const finishedAt = new Date(now.getTime() + elapsedMs).toISOString();
  flow.lastCronFireTime = now.toISOString();
  flow.lastCronStatus = 'succeeded';

  return {
    executionId,
    traceId,
    flowId: flow.flowId,
    flowCode: flow.code,
    flowName: flow.name,
    flowVersion: activeVersion,
    triggerType: flow.triggerType,
    triggerSource: 'manual',
    status: 'succeeded',
    startedAt: now.toISOString(),
    finishedAt,
    durationMs: elapsedMs,
    summary: { executedNodes: nodes.length, triggerSource: 'manual' },
    errorSummary: null,
    entryInput: { triggerSource: 'manual', scheduledTime: now.toISOString() },
    response: null,
    flowDsl: dsl,
    nodes,
  };
}

export function createInitialStore(): ApiCenterStore {
  const now = new Date();
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();

  const orderSummaryDsl: FlowDefinition = {
    schemaVersion: '2.0',
    flowCode: 'get_user_order_summary',
    name: '获取用户订单汇总',
    triggerType: 'api',
    tags: ['订单', '核心接口'],
    description: '聚合 ERP 数据库订单明细与 CRM 会员等级，返回标准化订单汇总视图。',
    settings: {
      timeoutMs: 15000,
      traceMode: 'all',
      traceSampleRate: 1,
      slowThresholdMs: 2000,
      maxNestingDepth: 16,
      maxNodeCount: 200,
      maxExecutedSteps: 2000,
    },
    trigger: {
      id: 'trigger_order',
      name: 'API 请求',
      type: 'api_trigger',
      config: {
        method: 'GET',
        path: '/v1/users/{userId}/orders/summary',
        parameters: [
          { name: 'userId', in: 'path', dataType: 'string', required: true, description: '用户 ID' },
          { name: 'limit', in: 'query', dataType: 'integer', required: false, defaultValue: 20, description: '返回条数' },
        ],
        body: { mode: 'none' },
        auth: { type: 'oauth2', requiredScopes: ['order:read'] },
      },
    },
    steps: [
      {
        id: 'var_order',
        name: '初始化查询参数',
        type: 'var_declare',
        config: {
          schema: {
            type: 'object',
            description: '查询参数对象',
            properties: {
              pageLimit: { type: 'integer', description: '查询上限', default: 20 },
            },
          },
        },
      },
      {
        id: 'connect_mysql_order',
        name: '查询 ERP 订单表',
        type: 'connector_invoke',
        config: {
          mode: 'inline_sql',
          connectionCode: 'erp_mysql',
          actionKind: 'db_query',
          resultMode: 'list',
          timeoutMs: 5000,
          sql: 'SELECT order_no, amount, status, created_at FROM erp_orders WHERE user_id = @userId ORDER BY created_at DESC LIMIT @limit',
          inputs: {
            params: {
              userId: { sourceType: 'select', path: 'request.path.userId' },
              limit: { sourceType: 'select', path: 'vars.pageLimit' },
            },
          },
          outputSchema: {
            type: 'object',
            properties: {
              rows: { type: 'array', items: { type: 'object' } },
              totalAmount: { type: 'number' },
            },
          },
        },
      },
    ],
    response: {
      id: 'response_order',
      name: '返回数据',
      type: 'api_response',
      config: {
        statusCode: { sourceType: 'const', value: 200 },
        contentType: 'application/json',
        bodyMode: 'json',
        headers: { 'X-ApiCenter-Flow': { sourceType: 'const', value: 'get_user_order_summary' } },
        body: {
          sourceType: 'object',
          properties: {
            userId: { sourceType: 'select', path: 'request.path.userId' },
            totalAmount: { sourceType: 'select', path: 'steps.connect_mysql_order.output.totalAmount' },
            items: { sourceType: 'select', path: 'steps.connect_mysql_order.output.rows' },
          },
        },
      },
    },
  };

  const cronSyncDsl: FlowDefinition = {
    schemaVersion: '2.0',
    flowCode: 'sync_daily_erp_orders',
    name: '定时同步 ERP 增量订单',
    triggerType: 'cron',
    tags: ['ERP', '定时同步'],
    description: '每 15 分钟拉取 ERP 增量订单并刷新 Redis 缓存摘要。',
    settings: {
      timeoutMs: 60000,
      traceMode: 'all',
      traceSampleRate: 1,
      slowThresholdMs: 5000,
      maxNestingDepth: 16,
      maxNodeCount: 200,
      maxExecutedSteps: 2000,
    },
    trigger: {
      id: 'cron_sync',
      name: '定时触发',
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
      },
    },
    steps: [
      {
        id: 'connect_mysql_sync',
        name: '拉取增量订单',
        type: 'connector_invoke',
        config: {
          mode: 'inline_sql',
          connectionCode: 'erp_mysql',
          actionKind: 'db_query',
          resultMode: 'list',
          sql: 'SELECT order_no, user_id, amount, status FROM erp_orders WHERE updated_at >= NOW() - INTERVAL 15 MINUTE',
          inputs: {},
        },
      },
      {
        id: 'connect_redis_sync',
        name: '更新最新同步时间',
        type: 'connector_invoke',
        config: {
          mode: 'action',
          connectionCode: 'shared_redis',
          actionCode: 'set',
          settings: {},
          inputs: {
            params: {
              key: { sourceType: 'const', value: 'erp:orders:last_sync' },
              value: { sourceType: 'select', path: 'trigger.fireTime' },
            },
          },
        },
      },
    ],
    response: null,
  };

  const ticketDraftDsl = createDefaultFlowDsl({
    flowCode: 'create_customer_ticket',
    name: '创建客户工单',
    triggerType: 'api',
    description: '接收业务门户工单创建请求并转发至 CRM 开放接口。',
  });
  if (ticketDraftDsl.trigger.type === 'api_trigger') {
    ticketDraftDsl.trigger.config.method = 'POST';
    ticketDraftDsl.trigger.config.path = '/v1/tickets';
    ticketDraftDsl.trigger.config.body = {
      mode: 'raw',
      contentType: 'application/json',
      schema: {
        type: 'object',
        properties: {
          customerId: { type: 'string', description: '客户编号' },
          title: { type: 'string', description: '工单标题' },
          priority: { type: 'string', description: '优先级' },
        },
      },
    };
  }
  ticketDraftDsl.tags = ['工单', 'CRM'];

  const erpMysqlConfig = {
    host: 'erp-db.internal.example',
    port: 3306,
    database: 'erp_prod',
    username: 'apicenter_ro',
    readOnly: true,
  };
  const crmHttpConfig = {
    baseUrl: 'https://crm-gateway.example.com',
    timeoutMs: 8000,
    authType: 'bearer',
  };
  const redisConfig = {
    host: 'redis.internal.example',
    port: 6379,
    database: 0,
    keyPrefix: 'ac:',
  };

  const sigCode = `function signPayload(payload, secret, ttlSeconds) {
  const ts = Math.floor(Date.now() / 1000);
  const body = JSON.stringify(payload || {});
  const token = body.length + ':' + String(secret || '').length + ':' + (ts + (ttlSeconds || 300));
  return {
    signature: token,
    issuedAt: ts,
    expiresIn: ttlSeconds || 300
  };
}

function maskPhone(phone) {
  const s = String(phone || '');
  return s.length === 11 ? s.slice(0, 3) + '****' + s.slice(7) : s;
}

module.exports = { signPayload, maskPhone };`;

  const fmtCode = `function formatOrderSummary(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const totalAmount = list.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  return {
    orderCount: list.length,
    totalAmount: Number(totalAmount.toFixed(2)),
    currency: 'CNY'
  };
}

module.exports = { formatOrderSummary };`;

  const pkgCode = `module.exports = {
  formatIso: (d) => new Date(d || Date.now()).toISOString(),
  addMinutes: (d, m) => new Date(new Date(d || Date.now()).getTime() + m * 60000).toISOString()
};`;

  const sampleClientSecret = `ac_sec_${crypto.randomBytes(16).toString('hex')}`;
  const sampleClientPrefix = sampleClientSecret.slice(0, 10);

  const flow1Record: StoredFlowRecord = {
    flowId: 'flow_order_summary',
    groupId: 'grp_core',
    code: 'get_user_order_summary',
    name: '获取用户订单汇总',
    triggerType: 'api',
    tags: ['订单', '核心接口'],
    description: orderSummaryDsl.description,
    layoutMode: 'vertical',
    latestVersion: 2,
    publishedVersion: 2,
    isPublished: true,
    hasDraftVersion: false,
    cronEnabled: false,
    rowVersion: 3,
    updatedAt: ago(18),
    publishedAt: ago(18),
    draftDsl: orderSummaryDsl,
    versions: [
      {
        meta: {
          versionId: 'ver_order_2',
          flowId: 'flow_order_summary',
          version: 2,
          dslSha256: sha256Hex(JSON.stringify(orderSummaryDsl)),
          httpMethod: 'GET',
          httpPath: '/v1/users/{userId}/orders/summary',
          normalizedPath: '/v1/users/{userId}/orders/summary',
          cronExpression: null,
          timeZone: null,
          changeComment: '新增订单总额聚合映射节点',
          publishedAt: ago(18),
        },
        dsl: structuredClone(orderSummaryDsl),
      },
      {
        meta: {
          versionId: 'ver_order_1',
          flowId: 'flow_order_summary',
          version: 1,
          dslSha256: sha256Hex('v1_order_summary'),
          httpMethod: 'GET',
          httpPath: '/v1/users/{userId}/orders/summary',
          normalizedPath: '/v1/users/{userId}/orders/summary',
          cronExpression: null,
          timeZone: null,
          changeComment: '初始版本发布',
          publishedAt: ago(240),
        },
        dsl: {
          ...structuredClone(orderSummaryDsl),
          steps: structuredClone(orderSummaryDsl.steps.slice(0, 2)),
        },
      },
    ],
    lastCronFireTime: null,
    lastCronStatus: null,
  };

  const flow2Record: StoredFlowRecord = {
    flowId: 'flow_sync_erp',
    groupId: 'grp_sync',
    code: 'sync_daily_erp_orders',
    name: '定时同步 ERP 增量订单',
    triggerType: 'cron',
    tags: ['ERP', '定时同步'],
    description: cronSyncDsl.description,
    layoutMode: 'vertical',
    latestVersion: 1,
    publishedVersion: 1,
    isPublished: true,
    hasDraftVersion: false,
    cronEnabled: true,
    rowVersion: 2,
    updatedAt: ago(45),
    publishedAt: ago(45),
    draftDsl: cronSyncDsl,
    versions: [
      {
        meta: {
          versionId: 'ver_sync_1',
          flowId: 'flow_sync_erp',
          version: 1,
          dslSha256: sha256Hex(JSON.stringify(cronSyncDsl)),
          httpMethod: null,
          httpPath: null,
          normalizedPath: null,
          cronExpression: '*/15 * * * *',
          timeZone: 'Asia/Shanghai',
          changeComment: '发布 ERP 15 分钟增量同步任务',
          publishedAt: ago(45),
        },
        dsl: structuredClone(cronSyncDsl),
      },
    ],
    lastCronFireTime: ago(15),
    lastCronStatus: 'succeeded',
  };

  const flow3Record: StoredFlowRecord = {
    flowId: 'flow_create_ticket',
    groupId: 'grp_open',
    code: 'create_customer_ticket',
    name: '创建客户工单',
    triggerType: 'api',
    tags: ['工单', 'CRM'],
    description: ticketDraftDsl.description,
    layoutMode: 'vertical',
    latestVersion: 0,
    publishedVersion: null,
    isPublished: false,
    hasDraftVersion: true,
    cronEnabled: false,
    rowVersion: 1,
    updatedAt: ago(90),
    publishedAt: null,
    draftDsl: ticketDraftDsl,
    versions: [],
    lastCronFireTime: null,
    lastCronStatus: null,
  };

  const exec1: ExecutionDetailDto = {
    executionId: 'exec_demo_001',
    traceId: 'tr_94f8a21c7e3b4d01a85f2201',
    flowId: flow1Record.flowId,
    flowCode: flow1Record.code,
    flowName: flow1Record.name,
    flowVersion: 2,
    triggerType: 'api',
    triggerSource: 'gateway',
    status: 'succeeded',
    startedAt: ago(12),
    finishedAt: ago(12),
    durationMs: 64,
    summary: { statusCode: 200, orderCount: 3 },
    errorSummary: null,
    entryInput: {
      method: 'GET',
      rawPath: '/v1/users/U10086/orders/summary',
      path: { userId: 'U10086' },
      query: { limit: 20 },
    },
    response: {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'X-ApiCenter-Flow': 'get_user_order_summary' },
      body: {
        userId: 'U10086',
        totalAmount: 1849.5,
        items: [
          { orderNo: 'ORD-20261208-001', amount: 899.5, status: 'PAID' },
          { orderNo: 'ORD-20261208-002', amount: 950.0, status: 'SHIPPED' },
        ],
      },
    },
    flowDsl: structuredClone(orderSummaryDsl),
    nodes: [
      {
        seqNo: 1,
        parentSeqNo: null,
        nodeId: 'API 请求',
        nodeType: 'api_trigger',
        nodeName: 'API 请求',
        scopePath: 'root',
        iterationIndex: null,
        attempt: 1,
        status: 'succeeded',
        startedAt: ago(12),
        durationMs: 3,
        truncated: false,
        input: { path: { userId: 'U10086' }, query: { limit: 20 } },
        output: { authenticated: true, path: { userId: 'U10086' }, query: { limit: 20 } },
        meta: { method: 'GET', path: '/v1/users/{userId}/orders/summary' },
        logs: [{ level: 'info', message: '网关路由匹配成功，OAuth2 鉴权通过', timestamp: ago(12) }],
        error: null,
      },
      {
        seqNo: 2,
        parentSeqNo: null,
        nodeId: '初始化查询参数',
        nodeType: 'var_declare',
        nodeName: '初始化查询参数',
        scopePath: 'root',
        iterationIndex: null,
        attempt: 1,
        status: 'succeeded',
        startedAt: ago(12),
        durationMs: 2,
        truncated: false,
        input: { limit: 20 },
        output: { pageLimit: 20 },
        meta: {},
        logs: [],
        error: null,
      },
      {
        seqNo: 3,
        parentSeqNo: null,
        nodeId: '查询 ERP 订单表',
        nodeType: 'connector_invoke',
        nodeName: '查询 ERP 订单表',
        scopePath: 'root',
        iterationIndex: null,
        attempt: 1,
        status: 'succeeded',
        startedAt: ago(12),
        durationMs: 46,
        truncated: false,
        input: { userId: 'U10086', limit: 20 },
        output: {
          rows: [
            { orderNo: 'ORD-20261208-001', amount: 899.5, status: 'PAID' },
            { orderNo: 'ORD-20261208-002', amount: 950.0, status: 'SHIPPED' },
          ],
          totalAmount: 1849.5,
        },
        meta: { connectionCode: 'erp_mysql', actionCode: 'list_user_orders' },
        logs: [{ level: 'info', message: '参数化 SQL 返回 2 行记录 (46ms)', timestamp: ago(12) }],
        error: null,
      },
      {
        seqNo: 4,
        parentSeqNo: null,
        nodeId: '返回数据',
        nodeType: 'api_response',
        nodeName: '返回数据',
        scopePath: 'root',
        iterationIndex: null,
        attempt: 1,
        status: 'succeeded',
        startedAt: ago(12),
        durationMs: 9,
        truncated: false,
        input: { userId: 'U10086', rowCount: 2 },
        output: {
          userId: 'U10086',
          totalAmount: 1849.5,
          items: [
            { orderNo: 'ORD-20261208-001', amount: 899.5, status: 'PAID' },
            { orderNo: 'ORD-20261208-002', amount: 950.0, status: 'SHIPPED' },
          ],
        },
        meta: { mode: 'mapping' },
        logs: [],
        error: null,
      },
      {
        seqNo: 5,
        parentSeqNo: null,
        nodeId: 'api_response_1',
        nodeType: 'api_response',
        nodeName: '返回数据',
        scopePath: 'root',
        iterationIndex: null,
        attempt: 1,
        status: 'succeeded',
        startedAt: ago(12),
        durationMs: 4,
        truncated: false,
        input: { statusCode: 200 },
        output: { statusCode: 200, bytes: 196 },
        meta: { contentType: 'application/json' },
        logs: [],
        error: null,
      },
    ],
  };

  const exec2: ExecutionDetailDto = {
    executionId: 'exec_demo_002',
    traceId: 'tr_62c1e90a4b1f4c77b21099e3',
    flowId: flow2Record.flowId,
    flowCode: flow2Record.code,
    flowName: flow2Record.name,
    flowVersion: 1,
    triggerType: 'cron',
    triggerSource: 'cron',
    status: 'succeeded',
    startedAt: ago(15),
    finishedAt: ago(15),
    durationMs: 41,
    summary: { syncedCount: 14 },
    errorSummary: null,
    entryInput: { triggerSource: 'cron', scheduledTime: ago(15) },
    response: null,
    flowDsl: structuredClone(cronSyncDsl),
    nodes: [
      {
        seqNo: 1,
        parentSeqNo: null,
        nodeId: 'cron_trigger_1',
        nodeType: 'cron_trigger',
        nodeName: '定时触发',
        scopePath: 'root',
        iterationIndex: null,
        attempt: 1,
        status: 'succeeded',
        startedAt: ago(15),
        durationMs: 2,
        truncated: false,
        input: { scheduledTime: ago(15) },
        output: { fireTime: ago(15) },
        meta: { cronExpression: '*/15 * * * *' },
        logs: [],
        error: null,
      },
      {
        seqNo: 2,
        parentSeqNo: null,
        nodeId: 'connector_invoke_sync',
        nodeType: 'connector_invoke',
        nodeName: '拉取增量订单',
        scopePath: 'root',
        iterationIndex: null,
        attempt: 1,
        status: 'succeeded',
        startedAt: ago(15),
        durationMs: 31,
        truncated: false,
        input: {},
        output: { count: 14 },
        meta: { connectionCode: 'erp_mysql', actionCode: 'list_recent_orders' },
        logs: [{ level: 'info', message: '拉取到 14 条增量订单', timestamp: ago(15) }],
        error: null,
      },
      {
        seqNo: 3,
        parentSeqNo: null,
        nodeId: 'connector_invoke_cache_sync',
        nodeType: 'connector_invoke',
        nodeName: '更新最新同步时间',
        scopePath: 'root',
        iterationIndex: null,
        attempt: 1,
        status: 'succeeded',
        startedAt: ago(15),
        durationMs: 8,
        truncated: false,
        input: { key: 'erp:orders:last_sync' },
        output: { ok: true },
        meta: { connectionCode: 'shared_redis', actionCode: 'set' },
        logs: [],
        error: null,
      },
    ],
  };

  return {
    nodeDescriptors: [
      {
        type: 'api_trigger',
        label: 'API 请求',
        displayName: 'API 请求',
        category: 'entry',
        categoryLabel: '出入口',
        description: 'HTTP API 入口触发器：配置路由、鉴权、参数、Body Schema、CORS 与自定义错误模板。',
        isContainer: false,
        isAnchored: true,
        isSystemFixed: true,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['api'],
        defaultConfig: {
          method: 'POST',
          path: '/api/example',
          auth: { type: 'oauth2', requiredScopes: [] },
          cors: {
            enabled: false,
            allowedOrigins: ['*'],
            allowedMethods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
            allowedHeaders: ['Content-Type', 'Authorization'],
            exposedHeaders: ['X-Trace-Id'],
            allowCredentials: false,
            maxAgeSeconds: 600,
          },
          errorTemplate: {
            enabled: false,
            forceHttpStatus: null,
            contentType: 'application/json',
            bodyTemplate: '',
          },
          parameters: [],
          body: {
            mode: 'raw',
            contentType: 'application/json',
            maxBytes: 2097152,
            schema: { type: 'object', properties: {} },
          },
        },
      },
      {
        type: 'cron_trigger',
        label: '定时触发',
        displayName: '定时触发',
        category: 'entry',
        categoryLabel: '出入口',
        description: 'Cron 定时调度入口：配置 5/6 位 Cron 表达式、IANA 时区、并发与补跑策略及静态入参。',
        isContainer: false,
        isAnchored: true,
        isSystemFixed: true,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['cron'],
        defaultConfig: {
          cronExpression: '0 */15 * * * *',
          timeZone: 'Asia/Shanghai',
          enabled: true,
          concurrencyPolicy: 'skip',
          maxQueueSize: 10,
          maxConcurrency: 4,
          misfirePolicy: 'ignore',
          misfireGraceSeconds: 60,
          retryOnFailure: { maxAttempts: 0, delaySeconds: 30 },
          staticInputSchema: { type: 'object', properties: {} },
          staticInput: {},
        },
      },
      {
        type: 'api_response',
        label: '返回数据',
        displayName: '返回数据',
        category: 'entry',
        categoryLabel: '出入口',
        description: 'API 默认出口节点：组装 HTTP 状态码、响应头与响应体（json / raw / binary / empty）。',
        isContainer: false,
        isAnchored: true,
        isSystemFixed: true,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['api'],
        defaultConfig: {
          statusCode: { sourceType: 'const', value: 200 },
          contentType: 'application/json',
          bodyMode: 'json',
          headers: {},
          body: { sourceType: 'object', properties: { ok: { sourceType: 'const', value: true } } },
        },
      },
      {
        type: 'var_declare',
        label: '创建变量',
        displayName: '创建变量',
        category: 'data',
        categoryLabel: '变量与数据',
        description: '以对象属性结构声明编排变量，支持嵌套对象/数组 Schema 与默认值。',
        isContainer: false,
        isAnchored: false,
        isSystemFixed: false,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['api', 'cron'],
        defaultConfig: {
          schema: { type: 'object', properties: {} },
        },
      },
      {
        type: 'var_assign',
        label: '设置变量',
        displayName: '设置变量',
        category: 'data',
        categoryLabel: '变量与数据',
        description: '按序更新已声明变量或其点分嵌套子路径与数组元素。',
        isContainer: false,
        isAnchored: false,
        isSystemFixed: false,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['api', 'cron'],
        defaultConfig: {
          assignments: [{ targetPath: '', value: { sourceType: 'const', value: '' } }],
        },
      },
      {
        type: 'list_op',
        label: '数组操作',
        displayName: '数组操作',
        category: 'data',
        categoryLabel: '变量与数据',
        description: '非破坏性执行 filter / map / distinct / concat / slice / first / last / count / sort 9 类数组算子。',
        isContainer: false,
        isAnchored: false,
        isSystemFixed: false,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['api', 'cron'],
        defaultConfig: {
          source: { sourceType: 'const', value: [] },
          operation: 'filter',
          itemAlias: 'item',
          indexAlias: 'index',
          predicateExpr: 'Boolean(item)',
        },
      },
      {
        type: 'condition',
        label: '条件分支',
        displayName: '条件分支',
        category: 'control',
        categoryLabel: '流程控制',
        description: '顺序评估条件分支（基于可视化规则匹配），命中首条执行。',
        isContainer: true,
        isAnchored: false,
        isSystemFixed: false,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['api', 'cron'],
        defaultConfig: {
          branches: [
            {
              id: 'branch_1',
              label: '条件分支 1',
              isDefault: false,
              mode: 'rules',
              logic: 'and',
              rules: [{ left: { sourceType: 'const', value: '' }, operator: 'is_not_empty' }],
              steps: [],
            },
            {
              id: 'branch_default',
              label: '默认分支',
              isDefault: true,
              mode: 'rules',
              steps: [],
            },
          ],
        },
      },
      {
        type: 'foreach',
        label: '遍历循环',
        displayName: '遍历循环',
        category: 'control',
        categoryLabel: '流程控制',
        description: '数组遍历容器，自动向顶层作用域注入 item 与 index。',
        isContainer: true,
        isAnchored: false,
        isSystemFixed: false,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['api', 'cron'],
        defaultConfig: {
          source: { sourceType: 'const', value: [] },
          itemAlias: 'item',
          indexAlias: 'index',
          steps: [],
        },
      },
      {
        type: 'while',
        label: '条件循环',
        displayName: '条件循环',
        category: 'control',
        categoryLabel: '流程控制',
        description: '满足规则条件时重复执行子步骤，受 maxIterations 硬上限保护。',
        isContainer: true,
        isAnchored: false,
        isSystemFixed: false,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['api', 'cron'],
        defaultConfig: {
          logic: 'and',
          rules: [
            {
              left: { sourceType: 'const', value: false },
              operator: 'eq',
              right: { sourceType: 'const', value: true },
            },
          ],
          maxIterations: 100,
          steps: [],
        },
      },
      {
        type: 'loop_break',
        label: '跳出循环',
        displayName: '跳出循环',
        category: 'control',
        categoryLabel: '流程控制',
        description: '立即中断当前最内层串行 foreach 或 while 循环，继续执行循环后续步骤。',
        isContainer: false,
        isAnchored: false,
        isSystemFixed: false,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['api', 'cron'],
        defaultConfig: {},
      },
      {
        type: 'parallel',
        label: '并行分支',
        displayName: '并行分支',
        category: 'control',
        categoryLabel: '流程控制',
        description: '并发执行多条子步骤链，任一失败即终止（fail_fast）。',
        isContainer: true,
        isAnchored: false,
        isSystemFixed: false,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['api', 'cron'],
        defaultConfig: {
          maxConcurrency: 8,
          branches: [
            { id: 'par_1', name: '并行支路 1', steps: [] },
            { id: 'par_2', name: '并行支路 2', steps: [] },
          ],
        },
      },
      {
        type: 'try_catch',
        label: '异常捕获',
        displayName: '异常捕获',
        category: 'control',
        categoryLabel: '流程控制',
        description: '原生 try / catch 异常处理容器，catch 块内自动注入顶层只读上下文 error。',
        isContainer: true,
        isAnchored: false,
        isSystemFixed: false,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['api', 'cron'],
        defaultConfig: {
          trySteps: [],
          catchSteps: [],
        },
      },
      {
        type: 'throw_error',
        label: '自定义异常',
        displayName: '自定义异常',
        category: 'control',
        categoryLabel: '流程控制',
        description: '主动抛出带业务错误码、HTTP 状态码与公共异常模板响应体的 FlowNodeException。',
        isContainer: false,
        isAnchored: false,
        isSystemFixed: false,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['api', 'cron'],
        defaultConfig: buildThrowErrorConfig(null),
      },
      {
        type: 'early_return',
        label: '提前返回',
        displayName: '提前返回',
        category: 'control',
        categoryLabel: '流程控制',
        description: '无异常短路返回当前编排（API 模式输出响应负载，Cron 模式输出任务摘要）。',
        isContainer: false,
        isAnchored: false,
        isSystemFixed: false,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['api', 'cron'],
        defaultConfig: {
          statusCode: { sourceType: 'const', value: 200 },
          contentType: 'application/json',
          bodyMode: 'json',
          headers: {},
          body: { sourceType: 'object', properties: { ok: { sourceType: 'const', value: true } } },
        },
        defaultConfigByTrigger: {
          api: {
            statusCode: { sourceType: 'const', value: 200 },
            contentType: 'application/json',
            bodyMode: 'json',
            headers: {},
            body: { sourceType: 'object', properties: { ok: { sourceType: 'const', value: true } } },
          },
          cron: {
            status: 'success',
            reason: { sourceType: 'const', value: '满足提前退出条件' },
          },
        },
      },
      {
        type: 'connector_invoke',
        label: '调用连接器',
        displayName: '调用连接器',
        category: 'external',
        categoryLabel: '外部与事务',
        description: '调用连接中心 HTTP/DB 动作，或在数据库模式直写强制参数化 SQL（inline_sql）。',
        isContainer: false,
        isAnchored: false,
        isSystemFixed: false,
        supportsErrorPolicy: true,
        supportedTriggerTypes: ['api', 'cron'],
        defaultConfig: {
          mode: 'action',
          connectionCode: '',
          actionCode: '',
          timeoutMs: 15000,
          failOnHttpError: true,
          inputs: { path: {}, query: {}, header: {}, body: null, params: {} },
        },
      },
      {
        type: 'db_transaction',
        label: '数据库事务',
        displayName: '数据库事务',
        category: 'external',
        categoryLabel: '外部与事务',
        description: '绑定读写数据库连接开启原子事务，自动复用给容器内所有同连接数据库调用。',
        isContainer: true,
        isAnchored: false,
        isSystemFixed: false,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['api', 'cron'],
        defaultConfig: {
          connectionCode: '',
          isolationLevel: 'read_committed',
          timeoutMs: 30000,
          steps: [],
        },
      },
      {
        type: 'redis_lock',
        label: 'Redis 资源锁',
        displayName: 'Redis 资源锁',
        category: 'external',
        categoryLabel: '外部与事务',
        description: '绑定 Redis 连接对指定 Key 加互斥锁，容器内全部节点受该锁保护，离开范围（含早返回与异常）自动原子释放。',
        isContainer: true,
        isAnchored: false,
        isSystemFixed: false,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['api', 'cron'],
        defaultConfig: {
          connectionCode: '',
          lockKey: { sourceType: 'const', value: '' },
          lockTtlSeconds: 30,
          conflictPolicy: 'fail_fast',
          waitTimeoutSeconds: 5,
          steps: [],
        },
      },
      {
        type: 'sse_emit',
        label: '推送 SSE 帧',
        displayName: '推送 SSE 帧',
        category: 'entry',
        categoryLabel: '出入口',
        description: '向当前 SSE 流式 API 响应实时推送一条 Server-Sent Events 帧（仅限 responseMode=sse）。',
        isContainer: false,
        isAnchored: false,
        isSystemFixed: false,
        supportsErrorPolicy: false,
        supportedTriggerTypes: ['api'],
        defaultConfig: {
          event: { sourceType: 'const', value: 'message' },
          id: null,
          dataMode: 'json',
          data: { sourceType: 'const', value: {} },
          retryMs: null,
        },
      },
    ],
    groups: [
      { id: 'grp_core', groupId: 'grp_core', parentId: null, name: '核心业务接口', sortOrder: 1, flowCount: 1, createdAt: ago(300), children: [] },
      { id: 'grp_sync', groupId: 'grp_sync', parentId: null, name: '数据同步调度', sortOrder: 2, flowCount: 1, createdAt: ago(300), children: [] },
      { id: 'grp_open', groupId: 'grp_open', parentId: null, name: '开放平台网关', sortOrder: 3, flowCount: 1, createdAt: ago(300), children: [] },
    ],
    flows: [flow1Record, flow2Record, flow3Record],
    connections: [
      {
        meta: {
          connectionId: 'conn_erp_mysql',
          code: 'erp_mysql',
          name: 'ERP 订单库 (MySQL)',
          kind: 'database',
          providerType: 'mysql',
          groupName: '核心业务',
          tags: ['erp', 'readonly'],
          description: '只读从库，用于订单与客户信息聚合查询',
          enabled: true,
          config: erpMysqlConfig,
          configHash: sha256Hex(JSON.stringify(erpMysqlConfig)),
          health: {
            connectionCode: 'erp_mysql',
            healthy: true,
            lastLatencyMs: 14,
            lastCheckedAtUtc: ago(10),
            lastError: null,
            circuitOpen: false,
          },
          rowVersion: 2,
          createdAt: ago(400),
          updatedAt: ago(25),
        },
        secretValues: { password: 'configured-demo-secret' },
        actions: [
          {
            actionId: 'act_erp_mysql_read',
            connectionId: 'conn_erp_mysql',
            actionCode: 'db_read',
            name: '读取数据',
            actionKind: 'db_query',
            description: '执行查询类 SQL（SELECT），支持 @param 参数绑定并返回结果集',
            spec: { operation: 'read', resultMode: 'list' },
            inputSchema: { type: 'object', properties: {} },
            outputSchema: {
              type: 'object',
              properties: {
                rows: { type: 'array', items: { type: 'object' } },
                rowCount: { type: 'integer' },
              },
            },
            rowVersion: 1,
            updatedAt: ago(60),
          },
        ],
        dbSchema: [
          {
            schemaName: 'erp_prod',
            tableName: 'erp_orders',
            comment: 'ERP 销售订单主表',
            columns: [
              { columnName: 'id', dataType: 'bigint', isNullable: false, isPrimaryKey: true, comment: '主键 ID' },
              { columnName: 'order_no', dataType: 'varchar(64)', isNullable: false, isPrimaryKey: false, comment: '订单编号' },
              { columnName: 'user_id', dataType: 'varchar(64)', isNullable: false, isPrimaryKey: false, comment: '下单用户 ID' },
              { columnName: 'amount', dataType: 'decimal(12,2)', isNullable: false, isPrimaryKey: false, comment: '订单金额' },
              { columnName: 'status', dataType: 'varchar(32)', isNullable: false, isPrimaryKey: false, comment: '订单状态' },
              { columnName: 'created_at', dataType: 'datetime', isNullable: false, isPrimaryKey: false, comment: '创建时间' },
            ],
          },
          {
            schemaName: 'erp_prod',
            tableName: 'erp_customers',
            comment: '客户档案表',
            columns: [
              { columnName: 'user_id', dataType: 'varchar(64)', isNullable: false, isPrimaryKey: true, comment: '用户 ID' },
              { columnName: 'display_name', dataType: 'varchar(128)', isNullable: false, isPrimaryKey: false, comment: '客户名称' },
              { columnName: 'vip_level', dataType: 'varchar(16)', isNullable: true, isPrimaryKey: false, comment: '会员等级' },
            ],
          },
        ],
      },
      {
        meta: {
          connectionId: 'conn_crm_api',
          code: 'crm_api',
          name: 'CRM 开放接口',
          kind: 'http',
          providerType: 'http',
          groupName: '外部系统',
          tags: ['crm', 'rest'],
          description: '客户工单与会员画像 REST 网关',
          enabled: true,
          config: crmHttpConfig,
          configHash: sha256Hex(JSON.stringify(crmHttpConfig)),
          health: {
            connectionCode: 'crm_api',
            healthy: true,
            lastLatencyMs: 38,
            lastCheckedAtUtc: ago(30),
            lastError: null,
            circuitOpen: false,
          },
          rowVersion: 1,
          createdAt: ago(380),
          updatedAt: ago(30),
        },
        secretValues: { bearerToken: 'configured-crm-token' },
        actions: [
          {
            actionId: 'act_crm_get_token',
            connectionId: 'conn_crm_api',
            actionCode: 'get_access_token',
            name: '获取访问 Token 接口',
            actionKind: 'http_api',
            description: '通过业务编码与私钥换取 CRM 开放接口访问令牌',
            spec: {
              method: 'POST',
              path: '/apiCenter/token',
              tags: ['鉴权'],
              requestParams: [],
              bodyType: 'raw',
              contentType: 'application/json',
              requestBodySchema: {
                id: 'root_req',
                name: 'RequestBody',
                dataType: 'object',
                required: true,
                description: '',
                children: [
                  { id: 'req_1', name: 'businessCode', dataType: 'string', required: true, description: '业务系统对接编码' },
                  { id: 'req_2', name: 'privateKey', dataType: 'string', required: true, description: '业务系统对接私钥' },
                  { id: 'req_3', name: 'userId', dataType: 'string', required: true, description: 'CRM 系统在册账号' },
                ],
              },
              responses: [
                {
                  statusCode: '200',
                  headers: [],
                  contentType: 'application/json',
                  bodySchema: {
                    id: 'root_res_200',
                    name: 'ResponseBody',
                    dataType: 'object',
                    required: true,
                    description: '',
                    children: [
                      { id: 'res_1', name: 'access_token', dataType: 'string', required: false, description: '鉴权令牌，默认有效期 1 小时，接口成功返回' },
                      { id: 'res_2', name: 'error', dataType: 'string', required: false, description: '接口异常错误文案，调用失败返回' },
                    ],
                  },
                },
              ],
            },
            inputSchema: { type: 'object', properties: {} },
            outputSchema: { type: 'object', properties: {} },
            rowVersion: 1,
            updatedAt: ago(25),
          },
          {
            actionId: 'act_crm_create_ticket',
            connectionId: 'conn_crm_api',
            actionCode: 'create_ticket',
            name: '创建 CRM 工单',
            actionKind: 'http_api',
            description: '向客户工单系统提交新的售后服务工单',
            spec: {
              method: 'POST',
              path: '/api/v1/tickets',
              tags: ['工单'],
              requestParams: [
                { id: 'p_1', name: 'X-Tenant-Id', location: 'header', dataType: 'string', required: true, description: '租户标识' },
              ],
              bodyType: 'raw',
              contentType: 'application/json',
              requestBodySchema: {
                id: 'root_req_t',
                name: 'RequestBody',
                dataType: 'object',
                required: true,
                description: '',
                children: [
                  { id: 't_1', name: 'customerId', dataType: 'string', required: true, description: '客户 ID' },
                  { id: 't_2', name: 'subject', dataType: 'string', required: true, description: '工单标题' },
                  { id: 't_3', name: 'priority', dataType: 'string', required: false, description: '优先级（low/normal/high）' },
                ],
              },
              responses: [
                {
                  statusCode: '200',
                  headers: [],
                  contentType: 'application/json',
                  bodySchema: {
                    id: 'root_res_t',
                    name: 'ResponseBody',
                    dataType: 'object',
                    required: true,
                    description: '',
                    children: [
                      { id: 'tr_1', name: 'ticketId', dataType: 'string', required: false, description: '新建工单编号' },
                      { id: 'tr_2', name: 'status', dataType: 'string', required: false, description: '工单状态' },
                    ],
                  },
                },
              ],
            },
            inputSchema: { type: 'object', properties: {} },
            outputSchema: { type: 'object', properties: {} },
            rowVersion: 1,
            updatedAt: ago(30),
          },
        ],
        dbSchema: [],
      },
      {
        meta: {
          connectionId: 'conn_shared_redis',
          code: 'shared_redis',
          name: '共享缓存集群 (Redis)',
          kind: 'redis',
          providerType: 'redis',
          groupName: '基础设施',
          tags: ['cache'],
          description: '限流计数与增量同步水位缓存',
          enabled: true,
          config: redisConfig,
          configHash: sha256Hex(JSON.stringify(redisConfig)),
          health: {
            connectionCode: 'shared_redis',
            healthy: true,
            lastLatencyMs: 3,
            lastCheckedAtUtc: ago(5),
            lastError: null,
            circuitOpen: false,
          },
          rowVersion: 1,
          createdAt: ago(360),
          updatedAt: ago(20),
        },
        secretValues: {},
        actions: createBuiltinConnectionActions('conn_shared_redis', 'redis', ago(20)),
        dbSchema: [],
      },
    ],
    scriptGroups: [
      { groupId: 'sgrp_security', name: '安全合规', scriptCount: 1 },
      { groupId: 'sgrp_business', name: '业务工具', scriptCount: 1 },
      { groupId: 'sgrp_common', name: '通用脚本', scriptCount: 0 },
    ],
    scriptModules: [
      {
        moduleId: 'mod_signature_utils',
        moduleCode: 'signatureUtils',
        name: '签名与脱敏工具',
        groupName: '安全合规',
        description: '提供请求摘要签名与手机号脱敏函数',
        code: sigCode,
        dtsContent:
          'export function signPayload(payload: Record<string, unknown>, secret: string, ttlSeconds?: number): { signature: string; issuedAt: number; expiresIn: number };\nexport function maskPhone(phone: string): string;\n',
        codeSha256: sha256Hex(sigCode),
        deps: [],
        referenceCount: 1,
        rowVersion: 2,
        createdAt: ago(300),
        updatedAt: ago(35),
      },
      {
        moduleId: 'mod_order_formatter',
        moduleCode: 'orderFormatter',
        name: '订单金额汇总格式化',
        groupName: '业务工具',
        description: '将多笔订单明细汇总为标准金额结构',
        code: fmtCode,
        dtsContent:
          'export function formatOrderSummary(rows: Array<{ amount: number }>): { orderCount: number; totalAmount: number; currency: string };\n',
        codeSha256: sha256Hex(fmtCode),
        deps: [],
        referenceCount: 0,
        rowVersion: 1,
        createdAt: ago(200),
        updatedAt: ago(80),
      },
    ],
    jsPackages: [
      {
        packageId: 'pkg_dayjs_lite',
        packageName: 'dayjs-lite',
        defaultAlias: 'dayjs',
        version: '1.11.0',
        moduleFormat: 'cjs',
        bundleCode: pkgCode,
        dtsContent: null,
        codeSha256: sha256Hex(pkgCode),
        sizeBytes: Buffer.byteLength(pkgCode, 'utf8'),
        enabled: true,
        description: '轻量级日期格式化与偏移计算工具包',
        referenceCount: 0,
        rowVersion: 1,
        updatedAt: ago(180),
      },
    ],
    variables: [
      {
        variableId: 'var_tenant',
        varKey: 'ERP_TENANT_ID',
        valueType: 'string',
        isSecret: false,
        rawValue: 'TENANT_CN_EAST_01',
        groupName: '全局默认',
        description: '默认 ERP 租户标识',
        rowVersion: 1,
        createdAt: ago(320),
        updatedAt: ago(320),
      },
      {
        variableId: 'var_page_limit',
        varKey: 'ORDER_PAGE_LIMIT',
        valueType: 'number',
        isSecret: false,
        rawValue: 50,
        groupName: '业务限流',
        description: '单次订单查询最大条数',
        rowVersion: 1,
        createdAt: ago(280),
        updatedAt: ago(120),
      },
      {
        variableId: 'var_crm_secret',
        varKey: 'CRM_SIGN_SECRET',
        valueType: 'string',
        isSecret: true,
        rawValue: 'configured-crm-hmac-key',
        groupName: '安全合规',
        description: 'CRM 回调验签密钥',
        rowVersion: 1,
        createdAt: ago(260),
        updatedAt: ago(60),
      },
    ],
    oauthClients: [
      {
        dto: {
          oauthClientId: 'oauth_portal_01',
          apiKeyId: 'oauth_portal_01',
          clientId: 'ac_cli_portal_prod',
          clientName: '业务门户调用方',
          keyName: '业务门户调用方',
          secretPrefix: sampleClientPrefix,
          keyPrefix: sampleClientPrefix,
          scopes: ['order:read', 'sso:read'],
          allowAllFlows: true,
          authorizedFlowIds: [],
          enabled: true,
          expiresAt: null,
          description: '供内部业务门户调用已发布编排接口',
          rowVersion: 1,
          createdAt: ago(300),
          updatedAt: ago(40),
        },
        secretHash: hashSecret(sampleClientSecret),
      },
    ],
    executions: [exec1, exec2],
    runtimeSettings: {
      defaultApiTemplate: {
        enabled: true,
        httpStatus: 200,
        contentType: 'application/json',
        bodyTemplate: JSON.stringify(
          { code: 0, message: 'ok', data: '{{data}}', traceId: '{{traceId}}' },
          null,
          2,
        ),
      },
      defaultErrorTemplate: {
        enabled: true,
        forceHttpStatus: null,
        contentType: 'application/json',
        bodyTemplate: JSON.stringify(
          { code: '{{error.code}}', message: '{{error.message}}', traceId: '{{traceId}}' },
          null,
          2,
        ),
      },
      blockPrivateNetworks: true,
      allowedOutboundCidrs: [],
      blockedCidrs: ['127.0.0.0/8', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16'],
      maxRedirects: 3,
      updatedAt: ago(100),
      templateDefaults: {
        apiTemplate: {
          enabled: true,
          httpStatus: 200,
          contentType: 'application/json',
          bodyTemplate: JSON.stringify(
            { code: 0, message: 'ok', data: '{{data}}', traceId: '{{traceId}}' },
            null,
            2,
          ),
        },
        errorTemplate: {
          enabled: true,
          forceHttpStatus: null,
          contentType: 'application/json',
          bodyTemplate: JSON.stringify(
            { code: '{{error.code}}', message: '{{error.message}}', traceId: '{{traceId}}' },
            null,
            2,
          ),
        },
        contentTypeOptions: [
          { value: 'application/json', label: 'application/json' },
          { value: 'text/plain', label: 'text/plain' },
          { value: 'application/xml', label: 'application/xml' },
        ],
        apiTemplateVars: ['{{data}}', '{{traceId}}', '{{timestamp}}'],
        errorTemplateVars: ['{{error.code}}', '{{error.message}}', '{{traceId}}', '{{error.status}}'],
      },
    },
    users: [
      {
        id: '00000000-0000-7000-8000-000000000001',
        userName: 'admin',
        displayName: '超级管理员',
        email: 'admin@apicenter.local',
        passwordHash: hashSecret(process.env.APICENTER_INITIAL_ADMIN_PASSWORD || 'Admin@123456'),
        isEnabled: true,
        failedLoginCount: 0,
        lockoutEnd: null,
        roles: ['SuperAdmin'],
        createdAt: ago(1440),
        updatedAt: ago(1440),
        lastLoginAt: null,
      },
    ],
    sessions: new Map(),
    auditLogs: [
      {
        id: 2,
        entityType: 'flow',
        entityId: flow1Record.flowId,
        entityCode: flow1Record.code,
        action: 'publish',
        beforeSnapshot: null,
        detail: { version: 2, comment: '新增订单总额聚合映射节点' },
        operatedAt: ago(18),
      },
      {
        id: 1,
        entityType: 'connection',
        entityId: 'conn_erp_mysql',
        entityCode: 'erp_mysql',
        action: 'create',
        beforeSnapshot: null,
        detail: { providerType: 'mysql', name: 'ERP 订单库 (MySQL)' },
        operatedAt: ago(400),
      },
    ],
    nextAuditId: 3,
  };
}
