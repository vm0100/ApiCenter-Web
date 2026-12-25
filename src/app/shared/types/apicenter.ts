export type FlowNodeType =
  | 'api_trigger'
  | 'cron_trigger'
  | 'api_response'
  | 'var_declare'
  | 'var_assign'
  | 'list_op'
  | 'condition'
  | 'foreach'
  | 'while'
  | 'loop_break'
  | 'parallel'
  | 'try_catch'
  | 'throw_error'
  | 'early_return'
  | 'connector_invoke'
  | 'db_transaction'
  | 'redis_lock'
  | 'sse_emit';

export type ContainerNodeType =
  | 'condition'
  | 'foreach'
  | 'while'
  | 'parallel'
  | 'try_catch'
  | 'db_transaction'
  | 'redis_lock';

export type DataSchemaType =
  | 'object'
  | 'array'
  | 'string'
  | 'integer'
  | 'number'
  | 'boolean'
  | 'any';

export interface DataSchemaNode {
  type: DataSchemaType;
  description?: string;
  default?: unknown;
  'x-secret'?: boolean;
  required?: string[];
  properties?: Record<string, DataSchemaNode>;
  items?: DataSchemaNode;
}

export type ScriptImportRef =
  | { type: 'script_module'; moduleCode: string }
  | { type: 'js_package'; packageName: string; alias?: string };

export type ParamMappingSpec =
  | { sourceType: 'const'; value: unknown }
  | { sourceType: 'select'; path: string }
  | { sourceType: 'template'; template: string }
  | { sourceType: 'script'; expression: string; imports?: ScriptImportRef[] }
  | { sourceType: 'object'; properties: Record<string, ParamMappingSpec> }
  | {
      sourceType: 'array';
      source: ParamMappingSpec;
      itemAlias?: string;
      indexAlias?: string;
      itemMapping: ParamMappingSpec;
    };

export interface NodeRetryPolicy {
  maxAttempts: number;
  backoff: 'fixed' | 'exponential';
  initialDelayMs: number;
  retryStatusCodes?: number[];
}

export interface ErrorPolicy {
  mode: 'fail' | 'retry' | 'continue';
  retry?: NodeRetryPolicy;
}

export interface ApiParamDef {
  name: string;
  in: 'path' | 'query' | 'header';
  dataType: 'string' | 'integer' | 'number' | 'boolean' | 'array';
  required: boolean;
  defaultValue?: unknown;
  secret?: boolean;
  description?: string;
}

export interface ErrorTemplateSpec {
  enabled: boolean;
  forceHttpStatus: number | null;
  contentType: string;
  bodyTemplate: string;
}

export interface ApiResponseTemplateSpec {
  enabled: boolean;
  httpStatus: number;
  contentType: string;
  bodyTemplate: string;
}

export interface ApiTriggerConfig {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  path: string;
  parameters: ApiParamDef[];
  body: {
    mode: 'none' | 'raw' | 'x-www-form-urlencoded' | 'form-data' | 'binary';
    contentType?: string;
    maxBytes?: number;
    schema?: DataSchemaNode;
  };
  auth: {
    type: 'oauth2' | 'none';
    requiredScopes?: string[];
  };
  cors?: {
    enabled: boolean;
    allowedOrigins: string[];
    allowedMethods: string[];
    allowedHeaders: string[];
    exposedHeaders: string[];
    allowCredentials: boolean;
    maxAgeSeconds: number;
  };
  errorTemplate?: ErrorTemplateSpec | null;
  responseMode?: 'standard' | 'sse';
  sse?: {
    heartbeatIntervalMs?: number;
    maxDurationMs?: number;
    idleTimeoutMs?: number;
    maxEvents?: number;
    retryMs?: number;
    headers?: Record<string, string>;
  };
}

export interface CronTriggerConfig {
  cronExpression: string;
  timeZone: string;
  enabled: boolean;
  concurrencyPolicy: 'skip' | 'queue' | 'parallel';
  maxQueueSize: number;
  maxConcurrency: number;
  misfirePolicy: 'ignore' | 'fire_once';
  misfireGraceSeconds: number;
  retryOnFailure?: {
    maxAttempts: number;
    delaySeconds: number;
  };
  staticInputSchema?: DataSchemaNode;
  staticInput?: Record<string, unknown>;
}

export interface ApiResponseConfig {
  statusCode: ParamMappingSpec;
  contentType: string;
  bodyMode: 'json' | 'raw' | 'binary' | 'empty';
  headers: Record<string, ParamMappingSpec>;
  body?: ParamMappingSpec | null;
}

export interface VarAssignItem {
  targetPath: string;
  value: ParamMappingSpec;
}

export type ConditionOperator =
  | 'eq'
  | 'ne'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'contains'
  | 'starts_with'
  | 'ends_with'
  | 'in'
  | 'is_empty'
  | 'is_not_empty';

export interface ConditionRule {
  left: ParamMappingSpec;
  operator: ConditionOperator;
  right?: ParamMappingSpec;
}

export interface ConditionBranch {
  id: string;
  label: string;
  isDefault: boolean;
  mode: 'rules' | 'expr';
  logic?: 'and' | 'or';
  rules?: ConditionRule[];
  expr?: string;
  steps: FlowNode[];
}

export interface ParallelBranch {
  id: string;
  name: string;
  steps: FlowNode[];
}

export interface BaseFlowNode {
  id: string;
  name: string;
  type: FlowNodeType;
  description?: string;
  errorPolicy?: ErrorPolicy;
}

export interface ApiTriggerNode extends BaseFlowNode {
  type: 'api_trigger';
  config: ApiTriggerConfig;
}

export interface CronTriggerNode extends BaseFlowNode {
  type: 'cron_trigger';
  config: CronTriggerConfig;
}

export interface ApiResponseNode extends BaseFlowNode {
  type: 'api_response';
  config: ApiResponseConfig;
}

export interface VarDeclareNode extends BaseFlowNode {
  type: 'var_declare';
  config: {
    schema: DataSchemaNode;
  };
}

export interface VarAssignNode extends BaseFlowNode {
  type: 'var_assign';
  config: { assignments: VarAssignItem[] };
}

export interface ListOpNode extends BaseFlowNode {
  type: 'list_op';
  config: {
    source: ParamMappingSpec;
    operation:
      | 'filter'
      | 'map'
      | 'distinct'
      | 'concat'
      | 'slice'
      | 'first'
      | 'last'
      | 'count'
      | 'sort';
    itemAlias?: string;
    indexAlias?: string;
    predicateExpr?: string;
    mapSpec?: ParamMappingSpec;
    keyExpr?: string;
    secondSource?: ParamMappingSpec;
    start?: number;
    end?: number;
    sortField?: string;
    sortOrder?: 'asc' | 'desc';
  };
}

export interface ConditionNode extends BaseFlowNode {
  type: 'condition';
  config: { branches: ConditionBranch[] };
}

export interface ForeachNode extends BaseFlowNode {
  type: 'foreach';
  config: {
    source: ParamMappingSpec;
    itemAlias?: string;
    indexAlias?: string;
    maxIterations?: number;
    maxConcurrency?: number;
    steps: FlowNode[];
  };
}

export interface WhileNode extends BaseFlowNode {
  type: 'while';
  config: {
    logic: 'and' | 'or';
    rules: ConditionRule[];
    maxIterations?: number;
    steps: FlowNode[];
  };
}

export interface LoopBreakNode extends BaseFlowNode {
  type: 'loop_break';
  config: Record<string, never>;
}

export interface ParallelNode extends BaseFlowNode {
  type: 'parallel';
  config: {
    failStrategy?: 'fail_fast' | 'wait_all';
    maxConcurrency: number;
    branches: ParallelBranch[];
  };
}

export interface TryCatchNode extends BaseFlowNode {
  type: 'try_catch';
  config: {
    trySteps: FlowNode[];
    catchSteps: FlowNode[];
  };
}

export interface ThrowErrorNode extends BaseFlowNode {
  type: 'throw_error';
  config: {
    errorCode: string;
    httpStatusCode: number;
    contentType?: string;
    bodyMode?: 'json' | 'raw' | 'binary' | 'empty';
    headers?: Record<string, ParamMappingSpec>;
    body?: ParamMappingSpec | null;
    message?: ParamMappingSpec;
    details?: ParamMappingSpec;
    retryable?: boolean;
  };
}

export interface EarlyReturnNode extends BaseFlowNode {
  type: 'early_return';
  config: {
    statusCode?: ParamMappingSpec;
    contentType?: string;
    bodyMode?: 'json' | 'raw' | 'binary' | 'empty';
    headers?: Record<string, ParamMappingSpec>;
    body?: ParamMappingSpec | null;
    status?: 'success' | 'failed';
    reason?: ParamMappingSpec;
    summary?: ParamMappingSpec;
  };
}

export interface ConnectorInvokeActionConfig {
  mode: 'action';
  connectionCode: string;
  actionCode: string;
  timeoutMs?: number;
  failOnHttpError?: boolean;
  settings?: Record<string, unknown>;
  inputs: {
    path?: Record<string, ParamMappingSpec>;
    query?: Record<string, ParamMappingSpec>;
    header?: Record<string, ParamMappingSpec>;
    body?: ParamMappingSpec | null;
    params?: Record<string, ParamMappingSpec>;
    apiParams?: {
      path?: Record<string, ParamMappingSpec>;
      query?: Record<string, ParamMappingSpec>;
      header?: Record<string, ParamMappingSpec>;
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
  outputSchema?: DataSchemaNode;
}

export interface ConnectorInvokeInlineSqlConfig {
  mode: 'inline_sql';
  connectionCode: string;
  actionKind: 'db_query' | 'db_execute';
  resultMode?: 'list' | 'single' | 'scalar' | 'paged';
  maxRows?: number;
  timeoutMs?: number;
  sql: string;
  countSql?: string | null;
  inputs: {
    params?: Record<string, ParamMappingSpec>;
  };
  outputSchema?: DataSchemaNode;
}

export interface ConnectorInvokeNode extends BaseFlowNode {
  type: 'connector_invoke';
  config: ConnectorInvokeActionConfig | ConnectorInvokeInlineSqlConfig;
}

export interface DbTransactionNode extends BaseFlowNode {
  type: 'db_transaction';
  config: {
    connectionCode: string;
    isolationLevel?: 'read_committed' | 'repeatable_read' | 'serializable';
    timeoutMs?: number;
    steps: FlowNode[];
  };
}

export interface RedisLockNode extends BaseFlowNode {
  type: 'redis_lock';
  config: {
    connectionCode: string;
    lockKey: ParamMappingSpec;
    lockTtlSeconds?: number;
    conflictPolicy?: 'fail_fast' | 'wait';
    waitTimeoutSeconds?: number;
    steps: FlowNode[];
  };
}

export interface SseEmitNode extends BaseFlowNode {
  type: 'sse_emit';
  config: {
    event?: ParamMappingSpec | null;
    id?: ParamMappingSpec | null;
    dataMode?: 'json' | 'raw';
    data: ParamMappingSpec;
    retryMs?: number | null;
  };
}

export type FlowNode =
  | ApiTriggerNode
  | CronTriggerNode
  | ApiResponseNode
  | VarDeclareNode
  | VarAssignNode
  | ListOpNode
  | ConditionNode
  | ForeachNode
  | WhileNode
  | LoopBreakNode
  | ParallelNode
  | TryCatchNode
  | ThrowErrorNode
  | EarlyReturnNode
  | ConnectorInvokeNode
  | DbTransactionNode
  | RedisLockNode
  | SseEmitNode;

export interface FlowSettings {
  timeoutMs: number;
  traceMode: 'off' | 'on_error' | 'sampled' | 'all';
  traceSampleRate: number;
  slowThresholdMs: number;
  maxNestingDepth: number;
  maxNodeCount: number;
  maxExecutedSteps: number;
}

export interface FlowDefinition {
  schemaVersion: '2.0';
  flowCode: string;
  name: string;
  triggerType: 'api' | 'cron';
  tags: string[];
  description: string;
  settings: FlowSettings;
  trigger: ApiTriggerNode | CronTriggerNode;
  steps: FlowNode[];
  response: ApiResponseNode | null;
}

export interface ValidationDiagnostic {
  severity: 'error' | 'warning';
  nodeId: string;
  fieldPath?: string;
  code: string;
  message: string;
}

export interface PagedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface FlowGroupDto {
  id?: string;
  groupId: string;
  parentId: string | null;
  name: string;
  sortOrder: number;
  flowCount: number;
  createdAt?: string;
  children?: FlowGroupDto[];
}

export interface FlowSummaryDto {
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
  publishedHttpMethod: string | null;
  publishedNormalizedPath: string | null;
  publishedCronExpression: string | null;
  publishedTimeZone: string | null;
  cronEnabled: boolean;
  rowVersion: number;
  updatedAt: string;
  publishedAt: string | null;
}

export interface FlowDetailDto {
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
}

export interface FlowVersionDto {
  versionId: string;
  flowId: string;
  version: number;
  dslSha256: string;
  httpMethod: string | null;
  httpPath: string | null;
  normalizedPath: string | null;
  cronExpression: string | null;
  timeZone: string | null;
  changeComment: string | null;
  publishedAt: string;
}

export interface FlowVersionNodeDiffDto {
  nodeId: string;
  nodeType: FlowNodeType;
  nodeName: string;
  scopePath: string;
  changeKind: 'added' | 'removed' | 'modified';
  beforeNode: FlowNode | null;
  afterNode: FlowNode | null;
  changedFields: string[];
}

export interface FlowVersionDiffDto {
  flowId: string;
  fromLabel: string;
  toLabel: string;
  triggerChanged: boolean;
  responseChanged: boolean;
  settingsChanged: boolean;
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
  nodes: FlowVersionNodeDiffDto[];
}

export interface FlowExportDocument {
  schemaVersion: string;
  exportedAtUtc: string;
  flowCode: string;
  name: string;
  triggerType: 'api' | 'cron';
  description: string | null;
  tags: string[];
  layoutMode: 'vertical';
  version: number | null;
  dsl: FlowDefinition;
}

export type ExecutionStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'cancelled'
  | 'timed_out';

export type NodeExecutionStatus =
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'cancelled'
  | 'degraded';

export type TriggerSource = 'gateway' | 'cron' | 'manual' | 'debug';

export interface ExecutionNodeRecordDto {
  seqNo: number;
  parentSeqNo: number | null;
  nodeId: string;
  nodeType: FlowNodeType;
  nodeName: string;
  scopePath: string;
  iterationIndex: number | null;
  attempt: number;
  status: NodeExecutionStatus;
  startedAt: string;
  durationMs: number;
  truncated: boolean;
  input: unknown;
  output: unknown;
  meta: Record<string, unknown>;
  logs: Array<{
    level: 'info' | 'warn' | 'error';
    message: string;
    data?: unknown;
    timestamp: string;
  }>;
  error: {
    code: string;
    message: string;
    nodeId?: string;
    httpStatus?: number;
    details?: unknown;
  } | null;
}

export interface ExecutionSummaryDto {
  executionId: string;
  traceId: string;
  flowId: string;
  flowCode: string;
  flowName: string;
  flowVersion: number;
  triggerType: 'api' | 'cron';
  triggerSource: TriggerSource;
  status: ExecutionStatus;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number;
  summary: Record<string, unknown>;
  errorSummary: {
    code: string;
    message: string;
    nodeId?: string;
    httpStatus?: number;
    details?: unknown;
  } | null;
}

export interface ExecutionDetailDto extends ExecutionSummaryDto {
  entryInput: unknown;
  response: {
    statusCode: number;
    headers: Record<string, string>;
    body: unknown;
  } | null;
  flowDsl: FlowDefinition | null;
  nodes: ExecutionNodeRecordDto[];
}

export type SecretFieldPatch =
  | { mode: 'keep' }
  | { mode: 'set'; value: string }
  | { mode: 'clear' };

export interface SecretEchoValue {
  hasValue: boolean;
  maskedValue: '***';
}

export interface ConnectionHealthSnapshot {
  connectionCode: string;
  healthy: boolean;
  lastLatencyMs: number | null;
  lastCheckedAtUtc: string | null;
  lastError: string | null;
  circuitOpen: boolean;
}

export interface ConnectionDto {
  connectionId: string;
  code: string;
  name: string;
  kind: 'http' | 'database' | 'redis' | (string & {});
  providerType: 'http' | 'mysql' | 'redis' | (string & {});
  groupName: string;
  tags: string[];
  description?: string | null;
  enabled: boolean;
  config?: Record<string, unknown>;
  secrets?: Record<string, SecretEchoValue>;
  configHash: string;
  health: ConnectionHealthSnapshot | null;
  actionCount?: number;
  actions?: ConnectionActionDto[];
  rowVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface ConnectorIcon {
  format: 'svg' | 'icon_key' | 'url' | (string & {});
  value: string;
  accentColor?: string | null;
}

export type ConnectorActionDiscoveryMode = 'Static' | 'Dynamic' | 'Hybrid';

export interface ConnectorCapabilities {
  supportsProbe: boolean;
  supportsTransactions: boolean;
  supportsSchemaInspection: boolean;
  supportsDynamicOptions: boolean;
  supportsActionAnalysis: boolean;
  supportsStreaming?: boolean;
}

export interface ConnectorFieldSpec {
  key: string;
  label: string;
  fieldType: 'string' | 'number' | 'boolean' | 'select' | 'key_value' | 'secret' | (string & {});
  required: boolean;
  defaultValue?: unknown;
  options?: string[] | null;
  description?: string | null;
  section: string;
  visibleWhen?: string | null;
}

export interface ConnectorDescriptor {
  providerCode: string;
  category: string;
  displayName: string;
  description: string;
  icon: ConnectorIcon;
  actionDiscoveryMode: ConnectorActionDiscoveryMode;
  connectionFields: ConnectorFieldSpec[];
  secretFields: ConnectorFieldSpec[];
  capabilities: ConnectorCapabilities;
}

export type ActionUiControlType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'boolean'
  | 'select'
  | 'code_editor'
  | 'param_mapping'
  | 'param_mapping_list'
  | 'param_mapping_table'
  | 'body_mapper'
  | 'key_value'
  | 'dynamic_select'
  | 'dynamic_field_conditions'
  | 'dynamic_table_rows'
  | (string & {});

export interface ActionUiField {
  bindPath: string;
  label: string;
  controlType: ActionUiControlType;
  required?: boolean;
  defaultValue?: unknown;
  hint?: string | null;
  visibleWhen?: string | null;
  props?: Record<string, unknown> | null;
}

export interface ActionUiSection {
  key: string;
  title?: string | null;
  fields: ActionUiField[];
  collapsible?: boolean;
  defaultCollapsed?: boolean;
}

export interface ActionUiSchema {
  sections: ActionUiSection[];
}

export interface ConnectorActionSummary {
  actionCode: string;
  displayName: string;
  description?: string | null;
  sourceKind: 'static' | 'dynamic' | (string & {});
}

export interface ConnectorActionDescriptor {
  actionCode: string;
  displayName: string;
  description?: string | null;
  uiSchema: ActionUiSchema;
  outputSchema?: DataSchemaNode | null;
  isIdempotent?: boolean;
}

export interface ConnectorSelectOption {
  label: string;
  value: string;
  description?: string | null;
}

export interface ConnectorActionDiagnostic {
  severity: 'error' | 'warning' | (string & {});
  code: string;
  message: string;
}

export interface ConnectorActionAnalysisResult {
  detectedParameters: string[];
  diagnostics: ConnectorActionDiagnostic[];
}

export interface ConnectionTestResultDto {
  succeeded: boolean;
  latencyMs: number;
  message?: string | null;
  errorCode?: string | null;
  checkedAtUtc?: string;
}

export interface DbColumnSchemaDto {
  columnName: string;
  dataType: string;
  isNullable: boolean;
  isPrimaryKey: boolean;
  maxLength?: number | null;
  comment?: string | null;
}

export interface DbTableSchemaDto {
  schemaName: string;
  tableName: string;
  columns: DbColumnSchemaDto[];
  comment?: string | null;
}

export interface ConnectionActionDto {
  actionId: string;
  connectionId: string;
  actionCode: string;
  name: string;
  actionKind: 'http_api' | 'db_query' | 'db_execute';
  description?: string | null;
  spec: Record<string, unknown>;
  inputSchema: DataSchemaNode;
  outputSchema: DataSchemaNode;
  rowVersion: number;
  updatedAt: string;
}

export interface ScriptModuleDep {
  type: 'script_module' | 'js_package';
  ref: string;
  alias?: string;
}

export interface ScriptGroupDto {
  groupId: string;
  name: string;
  scriptCount: number;
}

export interface ScriptModuleDto {
  moduleId: string;
  moduleCode: string;
  name: string;
  groupName: string;
  description?: string | null;
  code?: string;
  dtsContent?: string | null;
  codeSha256: string;
  deps: ScriptModuleDep[];
  referenceCount: number;
  rowVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface ScriptTypingsFileDto {
  filePath: string;
  content: string;
}

export interface ScriptTypingsResponseDto {
  files: ScriptTypingsFileDto[];
}

export interface ScriptTestLogEntry {
  level: string;
  message: string;
  timestamp: string;
  data?: unknown;
}

export interface ScriptTestErrorSummary {
  code: string;
  message: string;
  nodeId?: string | null;
  scopePath?: string | null;
  httpStatus?: number | null;
  details?: unknown;
}

export interface ScriptTestResponseDto {
  succeeded: boolean;
  durationMs: number;
  output?: unknown;
  inferredOutputSchema?: DataSchemaNode | null;
  logs: ScriptTestLogEntry[];
  error?: ScriptTestErrorSummary | null;
}

export interface JsPackageDto {
  packageId: string;
  packageName: string;
  defaultAlias: string;
  version: string;
  moduleFormat: 'cjs' | 'esm';
  bundleCode?: string;
  dtsContent?: string | null;
  codeSha256: string;
  sizeBytes: number;
  enabled: boolean;
  description?: string | null;
  referenceCount: number;
  rowVersion: number;
  updatedAt: string;
}

export interface GlobalVariableDto {
  variableId: string;
  varKey: string;
  valueType: 'string' | 'number' | 'boolean' | 'json';
  isSecret: boolean;
  value: unknown | SecretEchoValue;
  groupName: string;
  description?: string | null;
  rowVersion: number;
  createdAt?: string;
  updatedAt: string;
}

export interface ApiKeyDto {
  oauthClientId: string;
  apiKeyId: string;
  clientId: string;
  clientName: string;
  keyName: string;
  secretPrefix: string;
  keyPrefix: string;
  scopes: string[];
  allowAllFlows: boolean;
  authorizedFlowIds: string[];
  enabled: boolean;
  expiresAt: string | null;
  description?: string | null;
  rowVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateApiKeyResponse {
  apiKey: ApiKeyDto;
  oauthClientId: string;
  apiKeyId: string;
  clientId: string;
  clientName: string;
  clientSecret: string;
  plainKey: string;
  secretPrefix: string;
  keyPrefix: string;
  rowVersion: number;
}

export interface CronJobDto {
  flowId: string;
  flowCode: string;
  flowName: string;
  publishedVersion: number;
  cronExpression: string;
  timeZone: string;
  cronEnabled: boolean;
  concurrencyPolicy: 'skip' | 'queue' | 'parallel' | string;
  nextFireTime: string | null;
  lastFireTime: string | null;
  lastStatus: ExecutionStatus | null;
  runningExecutions: Array<{
    executionId: string;
    traceId: string;
    startedAt: string;
    triggerSource: TriggerSource;
  }>;
}

export interface AuditLogDto {
  id: number;
  entityType: string;
  entityId: string | null;
  entityCode: string | null;
  action: string;
  beforeSnapshot: unknown | null;
  detail: unknown | null;
  operatedAt: string;
}

export interface RuntimeTemplateDefaultsDto {
  apiTemplate: ApiResponseTemplateSpec;
  errorTemplate: ErrorTemplateSpec;
  contentTypeOptions: Array<{ value: string; label: string }>;
  apiTemplateVars: string[];
  errorTemplateVars: string[];
}

export interface RuntimeSettingsDto {
  defaultApiTemplate: ApiResponseTemplateSpec | null;
  defaultErrorTemplate: ErrorTemplateSpec | null;
  blockPrivateNetworks: boolean;
  allowedOutboundCidrs: string[];
  blockedCidrs: string[];
  maxRedirects: number;
  updatedAt: string;
  templateDefaults: RuntimeTemplateDefaultsDto;
}

export interface AssetReferenceDto {
  sourceType: 'flow' | 'script_module' | 'connection' | string;
  sourceId: string;
  sourceCode: string;
  sourceName: string;
  scope: 'draft' | 'published' | string;
  targetType:
    | 'connection'
    | 'connection_action'
    | 'script_module'
    | 'js_package'
    | 'global_var'
    | string;
  targetKey: string;
}

export interface NodeDescriptorDto {
  type: FlowNodeType;
  label: string;
  displayName?: string;
  category: 'entry' | 'data' | 'control' | 'external';
  categoryLabel: string;
  description: string;
  isContainer: boolean;
  isAnchored: boolean;
  isSystemFixed?: boolean;
  supportsErrorPolicy: boolean;
  supportedTriggerTypes?: Array<'api' | 'cron'>;
  defaultConfig?: Record<string, unknown>;
  defaultConfigByTrigger?: Partial<Record<'api' | 'cron', Record<string, unknown>>>;
}

export interface DropTarget {
  parentNodeId: string | 'root';
  slot: 'root' | 'steps' | 'try' | 'catch' | 'finally' | `branch:${string}`;
  index: number;
}

export type DragSource =
  | { kind: 'palette'; nodeType: FlowNodeType; connectionCode?: string }
  | { kind: 'canvas'; nodeId: string };

export interface VariableTreeNode {
  key: string;
  path: string;
  label: string;
  description?: string;
  dataType: DataSchemaType;
  isSecret?: boolean;
  sourceNodeId?: string;
  children?: VariableTreeNode[];
  itemNode?: VariableTreeNode;
}

export interface ProjectedNodeState {
  scopePath: string;
  status: NodeExecutionStatus;
  durationMs: number | null;
  attempt: number;
  totalAttempts: number;
  latestRecord: ExecutionNodeRecordDto | null;
  allAttempts: ExecutionNodeRecordDto[];
}
