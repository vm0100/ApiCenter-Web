import { Router } from 'express';
import type {
  ActionUiField,
  ActionUiSection,
  ConnectorActionAnalysisResult,
  ConnectorActionDescriptor,
  ConnectorActionDiagnostic,
  ConnectorActionSummary,
  ConnectorDescriptor,
  ConnectorSelectOption,
  DataSchemaNode,
  SecretFieldPatch,
} from '../../src/app/shared/types/apicenter.ts';
import {
  appendAudit,
  applySecretPatch,
  collectConnectionReferences,
  createBuiltinConnectionActions,
  newId,
  parseIfMatch,
  sha256Hex,
  toConnectionDto,
  validateOutboundUrl,
  type ApiCenterStore,
  type MockConnectionActionDto,
} from '../store.ts';
import { paginateItems, sendApiError } from './common.ts';

type PredefinedParamRow = {
  name: string;
  in: 'path' | 'query' | 'header';
  type: string;
  required: boolean;
  lockedMeta: true;
};

const HTTP_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>`;
const MYSQL_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.66 3.58 3 8 3s8-1.34 8-3V6"/><path d="M4 12v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6"/></svg>`;
const REDIS_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>`;

const DATABASE_ACTIONS: ConnectorActionSummary[] = [
  {
    actionCode: 'db_read',
    displayName: '读取数据 (db_read)',
    description: '执行参数化 SELECT 查询并返回列表、单行或标量结果',
    sourceKind: 'static',
  },
  {
    actionCode: 'db_insert',
    displayName: '新增数据 (db_insert)',
    description: '传入对象数组，通过 BulkCopy 批量快速写入目标表',
    sourceKind: 'static',
  },
  {
    actionCode: 'db_update',
    displayName: '更新数据 (db_update)',
    description: '传入对象数组，按主键通过 BulkCopy 批量更新目标表',
    sourceKind: 'static',
  },
  {
    actionCode: 'db_delete',
    displayName: '删除数据 (db_delete)',
    description: '按需添加 WHERE 条件（=、!=、>、>=、<、<=、IN、NOT IN、LIKE、IS NULL、IS NOT NULL），以 AND 组合安全删除数据',
    sourceKind: 'static',
  },
];

const REDIS_ACTIONS: ConnectorActionSummary[] = [
  {
    actionCode: 'cache_get',
    displayName: '读取缓存 (cache_get)',
    description: '按 Key 读取缓存值',
    sourceKind: 'static',
  },
  {
    actionCode: 'cache_set',
    displayName: '写入缓存 (cache_set)',
    description: '写入缓存值并可选设置 TTL',
    sourceKind: 'static',
  },
  {
    actionCode: 'cache_del',
    displayName: '删除缓存 (cache_del)',
    description: '删除指定 Key',
    sourceKind: 'static',
  },
  {
    actionCode: 'cache_incr',
    displayName: '原子自增 (cache_incr)',
    description: '对整数缓存 Key 执行原子递增',
    sourceKind: 'static',
  },
  {
    actionCode: 'cache_expire',
    displayName: '设置过期 (cache_expire)',
    description: '刷新或设置 Key 的过期时间',
    sourceKind: 'static',
  },
  {
    actionCode: 'cache_set_nx',
    displayName: '原子加锁 (cache_set_nx)',
    description: '仅当 Key 不存在时原子写入并设置 TTL',
    sourceKind: 'static',
  },
  {
    actionCode: 'cache_unlock',
    displayName: '原子解锁 (cache_unlock)',
    description: '校验锁令牌匹配后原子删除 Key',
    sourceKind: 'static',
  },
  {
    actionCode: 'cache_decr',
    displayName: '原子自减 (cache_decr)',
    description: '对整数缓存 Key 执行原子递减',
    sourceKind: 'static',
  },
];

const CONNECTION_PROVIDER_META: Record<
  'http' | 'mysql' | 'redis',
  { kind: 'http' | 'database' | 'redis'; defaultGroupName: string }
> = {
  http: { kind: 'http', defaultGroupName: '外部系统' },
  mysql: { kind: 'database', defaultGroupName: '核心业务' },
  redis: { kind: 'redis', defaultGroupName: '基础设施' },
};

const DATABASE_ACTION_CODES = new Set(DATABASE_ACTIONS.map((action) => action.actionCode));

function buildDatabaseDescriptor(
  providerCode: string,
  displayName: string,
  description: string,
  icon: string,
  accentColor: string,
  defaultPort: number,
  sslModes: string[],
  defaultSslMode: string,
): ConnectorDescriptor {
  return {
    providerCode,
    category: 'database',
    displayName,
    description,
    icon: { format: 'svg', value: icon, accentColor },
    actionDiscoveryMode: 'Hybrid',
    connectionFields: [
      { key: 'host', label: '数据库服务器', fieldType: 'string', required: true, section: 'basic' },
      { key: 'port', label: '数据库端口', fieldType: 'number', required: true, defaultValue: defaultPort, section: 'basic' },
      { key: 'username', label: '用户名', fieldType: 'string', required: true, section: 'basic' },
      { key: 'database', label: '数据库', fieldType: 'string', required: true, section: 'basic' },
      {
        key: 'charset',
        label: '连接编码',
        fieldType: 'select',
        required: true,
        defaultValue: 'utf8',
        options: ['utf8', 'utf8mb4', 'gbk', 'latin1'],
        section: 'basic',
      },
      {
        key: 'readOnly',
        label: '只读连接开关',
        fieldType: 'boolean',
        required: false,
        defaultValue: false,
        description: '开启后严格禁止 db_execute、写 SQL 与 db_transaction 绑定',
        section: 'security',
      },
      {
        key: 'sslMode',
        label: 'SSL 模式',
        fieldType: 'select',
        required: false,
        defaultValue: defaultSslMode,
        options: sslModes,
        section: 'security',
      },
      { key: 'poolMinSize', label: '最小连接池', fieldType: 'number', required: false, defaultValue: 1, section: 'pool' },
      { key: 'poolMaxSize', label: '最大连接池', fieldType: 'number', required: false, defaultValue: 20, section: 'pool' },
      {
        key: 'connectTimeoutSeconds',
        label: '建连超时 (秒)',
        fieldType: 'number',
        required: false,
        defaultValue: 10,
        section: 'pool',
      },
      {
        key: 'commandTimeoutSeconds',
        label: '命令超时 (秒)',
        fieldType: 'number',
        required: false,
        defaultValue: 15,
        section: 'pool',
      },
    ],
    secretFields: [
      {
        key: 'password',
        label: '密码',
        fieldType: 'secret',
        required: true,
        description: '使用 AES-256-GCM 密钥环加密落盘',
        section: 'basic',
      },
    ],
    capabilities: {
      supportsProbe: true,
      supportsTransactions: true,
      supportsSchemaInspection: true,
      supportsDynamicOptions: true,
      supportsActionAnalysis: true,
    },
  };
}

const HTTP_DESCRIPTOR: ConnectorDescriptor = {
  providerCode: 'http',
  category: 'http',
  displayName: 'HTTP / REST 服务',
  description:
    '访问上游 HTTP/HTTPS API，内置 SSRF ConnectCallback 防护、多种认证策略、OAuth2 SingleFlight 防击穿与 Polly 熔断。',
  icon: { format: 'svg', value: HTTP_ICON, accentColor: '#1677ff' },
  actionDiscoveryMode: 'Dynamic',
  connectionFields: [
    {
      key: 'baseUrl',
      label: '基础地址 (Base URL)',
      fieldType: 'string',
      required: true,
      description: '上游服务基础地址，如 https://api.example.com',
      section: 'basic',
    },
    {
      key: 'timeoutMs',
      label: '默认超时 (ms)',
      fieldType: 'number',
      required: true,
      defaultValue: 10_000,
      description: '单次请求默认超时毫秒数',
      section: 'basic',
    },
    {
      key: 'defaultHeaders',
      label: '默认请求头',
      fieldType: 'key_value',
      required: false,
      defaultValue: {},
      description: '附加到所有请求的公共 HTTP Header',
      section: 'basic',
    },
    {
      key: 'tls.skipCertificateValidation',
      label: '跳过 TLS 证书校验',
      fieldType: 'boolean',
      required: false,
      defaultValue: false,
      description: '仅限内网自签名证书场景启用',
      section: 'tls',
    },
    {
      key: 'auth.type',
      label: '认证方式',
      fieldType: 'select',
      required: true,
      defaultValue: 'none',
      options: ['none', 'api_key', 'bearer', 'basic', 'oauth2_client_credentials', 'custom_script'],
      description: '上游服务认证策略',
      section: 'auth',
    },
    {
      key: 'auth.apiKeyHeader',
      label: 'API Key 请求头',
      fieldType: 'string',
      required: false,
      defaultValue: 'X-Api-Key',
      section: 'auth',
      visibleWhen: "auth.type == 'api_key'",
    },
    {
      key: 'auth.apiKeyQuery',
      label: 'API Key Query 参数名',
      fieldType: 'string',
      required: false,
      section: 'auth',
      visibleWhen: "auth.type == 'api_key'",
    },
    {
      key: 'auth.tokenHeaderName',
      label: '令牌请求头名',
      fieldType: 'string',
      required: false,
      defaultValue: 'Authorization',
      section: 'auth',
      visibleWhen: "auth.type == 'bearer' || auth.type == 'oauth2_client_credentials'",
    },
    {
      key: 'auth.tokenPrefix',
      label: '令牌前缀',
      fieldType: 'string',
      required: false,
      defaultValue: 'Bearer ',
      section: 'auth',
      visibleWhen: "auth.type == 'bearer' || auth.type == 'oauth2_client_credentials'",
    },
    {
      key: 'auth.username',
      label: 'Basic 用户名',
      fieldType: 'string',
      required: false,
      section: 'auth',
      visibleWhen: "auth.type == 'basic'",
    },
    {
      key: 'auth.tokenUrl',
      label: 'OAuth2 Token URL',
      fieldType: 'string',
      required: false,
      section: 'auth',
      visibleWhen: "auth.type == 'oauth2_client_credentials'",
    },
    {
      key: 'auth.clientId',
      label: 'OAuth2 Client ID',
      fieldType: 'string',
      required: false,
      section: 'auth',
      visibleWhen: "auth.type == 'oauth2_client_credentials'",
    },
    {
      key: 'auth.scope',
      label: 'OAuth2 Scope',
      fieldType: 'string',
      required: false,
      section: 'auth',
      visibleWhen: "auth.type == 'oauth2_client_credentials'",
    },
    {
      key: 'auth.moduleCode',
      label: '签名脚本模块编码',
      fieldType: 'string',
      required: false,
      section: 'auth',
      visibleWhen: "auth.type == 'custom_script'",
    },
    {
      key: 'auth.exportName',
      label: '签名导出函数名',
      fieldType: 'string',
      required: false,
      section: 'auth',
      visibleWhen: "auth.type == 'custom_script'",
    },
    {
      key: 'circuitBreaker.enabled',
      label: '启用熔断器',
      fieldType: 'boolean',
      required: false,
      defaultValue: true,
      section: 'resilience',
    },
    {
      key: 'circuitBreaker.failureThreshold',
      label: '熔断连续失败阈值',
      fieldType: 'number',
      required: false,
      defaultValue: 5,
      section: 'resilience',
      visibleWhen: 'circuitBreaker.enabled == true',
    },
    {
      key: 'circuitBreaker.breakDurationSeconds',
      label: '熔断持续时间 (秒)',
      fieldType: 'number',
      required: false,
      defaultValue: 30,
      section: 'resilience',
      visibleWhen: 'circuitBreaker.enabled == true',
    },
  ],
  secretFields: [
    {
      key: 'apiKey',
      label: 'API Key 密钥',
      fieldType: 'secret',
      required: false,
      description: '用于 api_key 认证模式',
      section: 'auth',
      visibleWhen: "auth.type == 'api_key'",
    },
    {
      key: 'bearerToken',
      label: 'Bearer Token',
      fieldType: 'secret',
      required: false,
      description: '用于 bearer 认证模式',
      section: 'auth',
      visibleWhen: "auth.type == 'bearer'",
    },
    {
      key: 'basicPassword',
      label: 'Basic 密码',
      fieldType: 'secret',
      required: false,
      description: '用于 basic 认证模式',
      section: 'auth',
      visibleWhen: "auth.type == 'basic'",
    },
    {
      key: 'clientSecret',
      label: 'OAuth2 Client Secret',
      fieldType: 'secret',
      required: false,
      description: '用于 oauth2_client_credentials 模式',
      section: 'auth',
      visibleWhen: "auth.type == 'oauth2_client_credentials'",
    },
  ],
  capabilities: {
    supportsProbe: true,
    supportsTransactions: false,
    supportsSchemaInspection: false,
    supportsDynamicOptions: false,
    supportsActionAnalysis: false,
    supportsStreaming: true,
  },
};

const REDIS_DESCRIPTOR: ConnectorDescriptor = {
  providerCode: 'redis',
  category: 'cache',
  displayName: '单机 Redis',
  description: '访问业务单机 Redis 实例，支持键值读写、自增与过期控制。',
  icon: { format: 'svg', value: REDIS_ICON, accentColor: '#d82c20' },
  actionDiscoveryMode: 'Static',
  connectionFields: [
    { key: 'host', label: '主机地址', fieldType: 'string', required: true, defaultValue: '127.0.0.1', section: 'basic' },
    { key: 'port', label: '端口', fieldType: 'number', required: true, defaultValue: 6379, section: 'basic' },
    { key: 'database', label: '逻辑库号 (DB)', fieldType: 'number', required: false, defaultValue: 0, section: 'basic' },
    { key: 'ssl', label: '启用 TLS/SSL', fieldType: 'boolean', required: false, defaultValue: false, section: 'security' },
    {
      key: 'connectTimeoutMs',
      label: '建连超时 (ms)',
      fieldType: 'number',
      required: false,
      defaultValue: 5_000,
      section: 'pool',
    },
    { key: 'keyPrefix', label: 'Key 前缀', fieldType: 'string', required: false, defaultValue: 'ac:', section: 'basic' },
  ],
  secretFields: [
    {
      key: 'password',
      label: '访问密码 (AUTH)',
      fieldType: 'secret',
      required: false,
      description: '单机 Redis 密码（可选），AES-256-GCM 加密存储',
      section: 'basic',
    },
  ],
  capabilities: {
    supportsProbe: true,
    supportsTransactions: false,
    supportsSchemaInspection: false,
    supportsDynamicOptions: false,
    supportsActionAnalysis: false,
  },
};

const CONNECTOR_DESCRIPTORS: ConnectorDescriptor[] = [
  HTTP_DESCRIPTOR,
  buildDatabaseDescriptor(
    'mysql',
    'MySQL 数据库',
    '通过 MySqlConnector 访问 MySQL 8.0+ / MariaDB 数据库，支持参数化查询、写入与多步原子事务。',
    MYSQL_ICON,
    '#00758f',
    3306,
    ['None', 'Preferred', 'Required', 'VerifyCA', 'VerifyFull'],
    'Preferred',
  ),
  REDIS_DESCRIPTOR,
];

function findConnectionByCode(
  store: ApiCenterStore,
  connectionCode: string,
): ApiCenterStore['connections'][number] | undefined {
  const normalized = connectionCode.trim().toLowerCase();
  return store.connections.find((connection) => connection.meta.code.toLowerCase() === normalized);
}

function buildHttpActionDisplayName(action: MockConnectionActionDto): string {
  const path = typeof action.spec?.path === 'string' ? action.spec.path.trim() : '';
  return path ? `${path} (${action.actionCode})` : action.name;
}

function listAvailableActions(conn: ApiCenterStore['connections'][number]): ConnectorActionSummary[] {
  if (conn.meta.kind === 'http') {
    return conn.actions.map<ConnectorActionSummary>((action) => ({
      actionCode: action.actionCode,
      displayName: buildHttpActionDisplayName(action),
      description: action.description ?? null,
      sourceKind: 'dynamic',
    }));
  }

  if (conn.meta.kind === 'database') {
    const storedActions = conn.actions
      .filter((action) => !DATABASE_ACTION_CODES.has(action.actionCode.toLowerCase()))
      .map<ConnectorActionSummary>((action) => ({
        actionCode: action.actionCode,
        displayName: action.name,
        description: action.description ?? null,
        sourceKind: 'dynamic',
      }));
    return [...DATABASE_ACTIONS, ...storedActions];
  }

  return REDIS_ACTIONS;
}

function buildParamsSection(): ActionUiSection {
  return {
    key: 'params_section',
    title: '参数映射',
    fields: [
      {
        bindPath: 'inputs.params',
        label: '参数映射',
        controlType: 'param_mapping_list',
        props: {
          allowManualAdd: true,
          allowedSources: ['dynamic', 'static', 'expression'],
        },
      },
    ],
  };
}

function buildDatabaseActionDescriptor(action: ConnectorActionSummary): ConnectorActionDescriptor {
  if (action.actionCode === 'db_read') {
    const sections: ActionUiSection[] = [
      {
        key: 'sql_section',
        title: null,
        fields: [
          {
            bindPath: 'settings.sql',
            label: '查询 SQL（支持 @param 参数绑定）',
            controlType: 'code_editor',
            required: true,
            props: {
              language: 'sql',
              minLines: 5,
              placeholder: 'SELECT * FROM table_name WHERE id = @id',
              helperHint: '输入 @ 提示已声明参数',
              completion: {
                triggerCharacter: '@',
                sourceBindPath: 'inputs.params',
              },
              serverAnalyze: {
                enabled: true,
                actionLabel: '识别 SQL 参数',
                targetBindPath: 'inputs.params',
              },
            },
          },
        ],
      },
      buildParamsSection(),
      {
        key: 'advanced_section',
        title: '高级设置',
        collapsible: true,
        defaultCollapsed: true,
        fields: [
          {
            bindPath: 'settings.resultMode',
            label: '结果模式',
            controlType: 'select',
            defaultValue: 'list',
            props: {
              options: [
                { label: '多行列表 (list)', value: 'list' },
                { label: '单行对象 (single)', value: 'single' },
                { label: '首行首列标量 (scalar)', value: 'scalar' },
              ],
            },
          },
          {
            bindPath: 'settings.maxRows',
            label: '最大返回行数',
            controlType: 'number',
            defaultValue: 500,
          },
        ],
      },
    ];

    return {
      actionCode: action.actionCode,
      displayName: action.displayName,
      description: action.description,
      uiSchema: { sections },
      outputSchema: {
        type: 'object',
        properties: {
          rows: { type: 'array' },
          rowCount: { type: 'number' },
        },
      },
      isIdempotent: true,
    };
  }

  const writeOutputSchema: DataSchemaNode = {
    type: 'object',
    properties: {
      affectedRows: { type: 'number' },
    },
  };

  if (action.actionCode === 'db_delete') {
    return {
      actionCode: action.actionCode,
      displayName: action.displayName,
      description: action.description,
      uiSchema: {
        sections: [
          {
            key: 'table_section',
            title: null,
            fields: [
              {
                bindPath: 'settings.table',
                label: '目标数据表',
                controlType: 'dynamic_select',
                required: true,
                props: {
                  optionKey: 'tables',
                  clearPathsOnChange: ['inputs.conditions'],
                },
              },
            ],
          },
          {
            key: 'conditions_section',
            title: '删除条件',
            fields: [
              {
                bindPath: 'inputs.conditions',
                label: '删除条件',
                controlType: 'dynamic_field_conditions',
                required: true,
                props: {
                  optionKey: 'table_columns',
                  dependsOnBindPath: 'settings.table',
                  operators: ['=', '!=', '>', '>=', '<', '<=', 'IN', 'NOT IN', 'LIKE', 'IS NULL', 'IS NOT NULL'],
                },
              },
            ],
          },
        ],
      },
      outputSchema: writeOutputSchema,
      isIdempotent: false,
    };
  }

  const isInsert = action.actionCode === 'db_insert';
  const outputSchema: DataSchemaNode = isInsert
    ? {
        type: 'object',
        properties: {
          affectedRows: { type: 'number' },
          lastInsertId: { type: 'number', description: '自增主键值（无自增主键或批量多行时可能为 null）' },
        },
      }
    : writeOutputSchema;
  return {
    actionCode: action.actionCode,
    displayName: action.displayName,
    description: action.description,
    uiSchema: {
      sections: [
        {
          key: 'table_section',
          title: null,
          fields: [
            {
              bindPath: 'settings.table',
              label: '目标数据表',
              controlType: 'dynamic_select',
              required: true,
              props: {
                optionKey: 'tables',
                clearPathsOnChange: ['inputs.rows'],
              },
            },
          ],
        },
        {
          key: 'rows_section',
          title: isInsert ? '新增数据' : '更新数据',
          fields: [
            {
              bindPath: 'inputs.rows',
              label: isInsert ? '待写入数据' : '待更新数据',
              controlType: 'dynamic_table_rows',
              required: true,
              hint: isInsert ? null : '传入对象数组，每条记录必须包含目标表主键',
              props: {
                optionKey: 'table_columns',
                dependsOnBindPath: 'settings.table',
                mode: isInsert ? 'insert' : 'update',
                schema: {
                  name: 'rows',
                  type: 'array',
                },
              },
            },
          ],
        },
      ],
    },
    outputSchema,
    isIdempotent: false,
  };
}

function buildStoredDatabaseActionDescriptor(action: MockConnectionActionDto): ConnectorActionDescriptor {
  return {
    actionCode: action.actionCode,
    displayName: action.name,
    description: action.description ?? null,
    uiSchema: { sections: [buildParamsSection()] },
    outputSchema: null,
    isIdempotent: action.actionKind === 'db_query',
  };
}

function appendPredefinedRow(
  rows: PredefinedParamRow[],
  seen: Set<string>,
  name: string,
  location: PredefinedParamRow['in'],
  type: string,
  required: boolean,
): void {
  const key = `${location}:${name.toLowerCase()}`;
  if (seen.has(key)) return;
  seen.add(key);
  rows.push({ name, in: location, type, required, lockedMeta: true });
}

function appendLocationRows(
  section: DataSchemaNode | undefined,
  location: PredefinedParamRow['in'],
  rows: PredefinedParamRow[],
  seen: Set<string>,
): void {
  if (!section?.properties) return;
  const requiredNames = new Set(section.required ?? []);
  for (const [name, field] of Object.entries(section.properties)) {
    appendPredefinedRow(rows, seen, name, location, field.type, requiredNames.has(name));
  }
}

function extractPredefinedRows(action: MockConnectionActionDto): PredefinedParamRow[] {
  const rows: PredefinedParamRow[] = [];
  const seen = new Set<string>();
  const inputProperties = action.inputSchema?.properties;

  if (inputProperties) {
    appendLocationRows(inputProperties.path, 'path', rows, seen);
    appendLocationRows(inputProperties.query, 'query', rows, seen);
    appendLocationRows(inputProperties.header ?? inputProperties.headers, 'header', rows, seen);
  }

  if (Array.isArray(action.spec?.requestParams)) {
    for (const rawParam of action.spec.requestParams) {
      if (!rawParam || typeof rawParam !== 'object') continue;
      const param = rawParam as Record<string, unknown>;
      const name = typeof param.name === 'string' ? param.name.trim() : '';
      if (!name) continue;
      const rawLocation =
        typeof param.location === 'string'
          ? param.location.toLowerCase()
          : typeof param.in === 'string'
            ? param.in.toLowerCase()
            : 'query';
      const location = rawLocation === 'path' || rawLocation === 'header' ? rawLocation : 'query';
      const type =
        typeof param.dataType === 'string'
          ? param.dataType
          : typeof param.type === 'string'
            ? param.type
            : 'string';
      appendPredefinedRow(rows, seen, name, location, type, param.required === true);
    }
  }

  return rows;
}

function extractBodySchema(action: MockConnectionActionDto): unknown {
  const bodyFromInput = action.inputSchema?.properties?.body;
  if (bodyFromInput) return bodyFromInput;
  return action.spec?.requestBodySchema ?? null;
}

function buildHttpActionDescriptor(action: MockConnectionActionDto): ConnectorActionDescriptor {
  const method = typeof action.spec?.method === 'string' ? action.spec.method.trim().toUpperCase() : 'GET';
  const sections: ActionUiSection[] = [
    {
      key: 'api_params_section',
      title: 'API 参数映射',
      fields: [
        {
          bindPath: 'inputs.apiParams',
          label: 'API 参数映射',
          controlType: 'param_mapping_table',
          props: {
            columns: ['name', 'in', 'type', 'value'],
            allowAddCustomRow: true,
            predefinedRows: extractPredefinedRows(action),
          },
        },
      ],
    },
  ];

  const bodySchema = extractBodySchema(action);
  if (bodySchema !== null || ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const bodyProps: Record<string, unknown> = {
      enableSampleData: true,
      enableVisualMapper: true,
    };
    if (bodySchema !== null) {
      bodyProps.schema = bodySchema;
    }
    sections.push({
      key: 'body_section',
      title: 'Body 参数映射',
      fields: [
        {
          bindPath: 'inputs.body',
          label: 'Body 参数映射',
          controlType: 'body_mapper',
          props: bodyProps,
        },
      ],
    });
  }

  return {
    actionCode: action.actionCode,
    displayName: buildHttpActionDisplayName(action),
    description: action.description ?? null,
    uiSchema: { sections },
    outputSchema: action.outputSchema,
    isIdempotent: ['GET', 'HEAD', 'OPTIONS'].includes(method),
  };
}

function buildRedisActionDescriptor(action: ConnectorActionSummary): ConnectorActionDescriptor {
  const fields: ActionUiField[] = [
    { bindPath: 'inputs.key', label: '缓存 Key', controlType: 'text', required: true },
  ];

  if (action.actionCode === 'cache_set') {
    fields.push({ bindPath: 'inputs.value', label: '缓存值', controlType: 'textarea', required: true });
    fields.push({ bindPath: 'settings.ttlSeconds', label: '过期时间 (秒)', controlType: 'number' });
  } else if (action.actionCode === 'cache_set_nx') {
    fields.push({ bindPath: 'inputs.value', label: '锁值 / 令牌', controlType: 'text', required: true });
    fields.push({ bindPath: 'settings.ttlSeconds', label: '过期时间 (秒)', controlType: 'number', required: true });
  } else if (action.actionCode === 'cache_unlock') {
    fields.push({ bindPath: 'inputs.token', label: '锁令牌', controlType: 'text', required: true });
  } else if (action.actionCode === 'cache_incr') {
    fields.push({ bindPath: 'settings.incrementBy', label: '增量步长', controlType: 'number', defaultValue: 1 });
  } else if (action.actionCode === 'cache_decr') {
    fields.push({ bindPath: 'settings.decrementBy', label: '递减步长', controlType: 'number', defaultValue: 1 });
  } else if (action.actionCode === 'cache_expire') {
    fields.push({ bindPath: 'settings.ttlSeconds', label: '过期时间 (秒)', controlType: 'number', required: true });
  }

  return {
    actionCode: action.actionCode,
    displayName: action.displayName,
    description: action.description,
    uiSchema: { sections: [{ key: 'cache_section', title: '缓存参数', fields }] },
    outputSchema: null,
    isIdempotent: action.actionCode === 'cache_get',
  };
}

function buildActionDescriptor(
  conn: ApiCenterStore['connections'][number],
  actionCode: string,
): ConnectorActionDescriptor | null {
  const normalized = actionCode.trim().toLowerCase();

  if (conn.meta.kind === 'database') {
    const staticAction = DATABASE_ACTIONS.find((action) => action.actionCode === normalized);
    if (staticAction) return buildDatabaseActionDescriptor(staticAction);
    const storedAction = conn.actions.find((action) => action.actionCode.toLowerCase() === normalized);
    return storedAction ? buildStoredDatabaseActionDescriptor(storedAction) : null;
  }

  if (conn.meta.kind === 'http') {
    const storedAction = conn.actions.find((action) => action.actionCode.toLowerCase() === normalized);
    return storedAction ? buildHttpActionDescriptor(storedAction) : null;
  }

  const redisAction = REDIS_ACTIONS.find((action) => action.actionCode === normalized);
  return redisAction ? buildRedisActionDescriptor(redisAction) : null;
}

function buildTableOptions(
  conn: ApiCenterStore['connections'][number],
  context?: Record<string, unknown> | null,
): ConnectorSelectOption[] {
  const allOptions = conn.dbSchema.map<ConnectorSelectOption>((table) => {
    const fullName = table.schemaName ? `${table.schemaName}.${table.tableName}` : table.tableName;
    return { label: table.tableName, value: fullName, description: table.comment ?? null };
  });
  const baseOptions =
    allOptions.length > 0
      ? allOptions
      : [
          { label: 'erp_orders', value: 'erp_prod.erp_orders', description: 'ERP 销售订单主表' },
          { label: 'erp_customers', value: 'erp_prod.erp_customers', description: '客户档案表' },
          { label: 'erp_order_items', value: 'erp_prod.erp_order_items', description: '订单明细表' },
        ];

  const keyword = typeof context?.keyword === 'string' ? context.keyword.trim().toLowerCase() : '';
  const offset = typeof context?.offset === 'number' && Number.isFinite(context.offset) && context.offset >= 0
    ? Math.floor(context.offset)
    : 0;
  const limit = typeof context?.limit === 'number' && Number.isFinite(context.limit) && context.limit > 0
    ? Math.floor(context.limit)
    : null;

  const filtered = keyword
    ? baseOptions.filter(
        (opt) =>
          opt.label.toLowerCase().includes(keyword) ||
          (opt.description ? opt.description.toLowerCase().includes(keyword) : false),
      )
    : baseOptions;

  return limit !== null ? filtered.slice(offset, offset + limit) : filtered.slice(offset);
}

function buildTableColumnOptions(
  conn: ApiCenterStore['connections'][number],
  tableName: string,
): ConnectorSelectOption[] {
  const trimmed = tableName.trim().toLowerCase();
  if (!trimmed) return [];

  const matched = conn.dbSchema.find((table) => {
    const fullName = table.schemaName ? `${table.schemaName}.${table.tableName}` : table.tableName;
    return fullName.toLowerCase() === trimmed || table.tableName.toLowerCase() === trimmed;
  });

  if (matched) {
    return matched.columns.map((col) => ({
      label: col.isPrimaryKey ? `${col.columnName} [PK]` : col.columnName,
      value: col.columnName,
      description: col.comment ? `${col.dataType} · ${col.comment}` : col.dataType,
    }));
  }

  return [
    { label: 'id [PK]', value: 'id', description: 'bigint · 主键 ID' },
    { label: 'status', value: 'status', description: 'varchar · 状态' },
    { label: 'created_at', value: 'created_at', description: 'datetime · 创建时间' },
  ];
}

function analyzeSql(sql: string): ConnectorActionAnalysisResult {
  const parameters: string[] = [];
  const seenParameters = new Set<string>();
  let codeOnly = '';
  let index = 0;

  while (index < sql.length) {
    const char = sql[index];

    if (char === "'") {
      index += 1;
      while (index < sql.length) {
        if (sql[index] === "'") {
          if (sql[index + 1] === "'") {
            index += 2;
            continue;
          }
          index += 1;
          break;
        }
        index += 1;
      }
      codeOnly += ' ';
      continue;
    }

    if (char === '-' && sql[index + 1] === '-') {
      index += 2;
      while (index < sql.length && sql[index] !== '\n') index += 1;
      codeOnly += '\n';
      continue;
    }

    if (char === '/' && sql[index + 1] === '*') {
      index += 2;
      while (index < sql.length && !(sql[index] === '*' && sql[index + 1] === '/')) index += 1;
      index = Math.min(sql.length, index + 2);
      codeOnly += ' ';
      continue;
    }

    if (char === '@') {
      if (sql[index + 1] === '@') {
        index += 2;
        while (index < sql.length && /[A-Za-z0-9_$.]/.test(sql[index])) index += 1;
        codeOnly += ' ';
        continue;
      }

      index += 1;
      let name = '';
      if (index < sql.length && /[A-Za-z_]/.test(sql[index])) {
        while (index < sql.length && /[A-Za-z0-9_]/.test(sql[index])) {
          name += sql[index];
          index += 1;
        }
      }
      if (name) {
        if (!seenParameters.has(name)) {
          seenParameters.add(name);
          parameters.push(name);
        }
        codeOnly += ' ';
      } else {
        codeOnly += '@';
      }
      continue;
    }

    codeOnly += char;
    index += 1;
  }

  const diagnostics: ConnectorActionDiagnostic[] = [];
  const ddlMatch = /\b(DROP|ALTER|TRUNCATE|CREATE|GRANT|REVOKE)\b/i.exec(codeOnly);
  if (ddlMatch) {
    diagnostics.push({
      severity: 'error',
      code: 'SQL_DDL_FORBIDDEN',
      message: `检测到 DDL/权限关键字 ${ddlMatch[1].toUpperCase()}，仅允许参数化 DML 或查询语句。`,
    });
  }
  if (/;\s*\S/.test(codeOnly)) {
    diagnostics.push({
      severity: 'error',
      code: 'SQL_MULTI_STATEMENT',
      message: '检测到多语句 SQL，禁止一次执行多条语句。',
    });
  }

  return { detectedParameters: parameters, diagnostics };
}

export function createConnectionsRouter(store: ApiCenterStore): Router {
  const router = Router();

  router.get('/connectors/descriptors', (_req, res) => {
    res.json(CONNECTOR_DESCRIPTORS);
  });

  router.get('/connections', (req, res) => {
    const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim().toLowerCase() : '';
    const kind = typeof req.query.kind === 'string' ? req.query.kind.trim() : '';
    const providerType = typeof req.query.providerType === 'string' ? req.query.providerType.trim() : '';
    const groupName = typeof req.query.groupName === 'string' ? req.query.groupName.trim() : '';

    let items = store.connections.map((c) => toConnectionDto(c));
    if (kind) items = items.filter((c) => c.kind === kind);
    if (providerType) items = items.filter((c) => c.providerType === providerType);
    if (groupName) items = items.filter((c) => c.groupName === groupName);
    if (keyword) {
      items = items.filter((c) => {
        const cfg = c.config ?? {};
        const endpoint =
          c.kind === 'http'
            ? String(cfg.baseUrl ?? '')
            : `${String(cfg.host ?? '')}:${String(cfg.port ?? '')}`;
        return (
          c.name.toLowerCase().includes(keyword) ||
          c.code.toLowerCase().includes(keyword) ||
          c.groupName.toLowerCase().includes(keyword) ||
          (c.description ?? '').toLowerCase().includes(keyword) ||
          endpoint.toLowerCase().includes(keyword)
        );
      });
    }
    res.json(paginateItems(items, req));
  });

  router.post('/connections', (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const providerType = String(req.body?.providerType ?? '') as 'http' | 'mysql' | 'redis';
    const matchedType = Object.hasOwn(CONNECTION_PROVIDER_META, providerType)
      ? CONNECTION_PROVIDER_META[providerType]
      : undefined;
    if (!code || !name || !matchedType) {
      sendApiError(res, 400, 'CONNECTION_INVALID_INPUT', '连接编码、名称与连接器类型不能为空');
      return;
    }
    if (store.connections.some((c) => c.meta.code === code)) {
      sendApiError(res, 409, 'CONNECTION_CODE_DUPLICATE', `连接编码 "${code}" 已存在`);
      return;
    }
    const kind = matchedType.kind;
    const config = (req.body?.config && typeof req.body.config === 'object' ? req.body.config : {}) as Record<
      string,
      unknown
    >;
    const secretValues = applySecretPatch({}, req.body?.secrets as Record<string, SecretFieldPatch> | undefined);
    const now = new Date().toISOString();
    const connectionId = newId('conn');
    const defaultActions = createBuiltinConnectionActions(connectionId, kind, now);
    const record = {
      meta: {
        connectionId,
        code,
        name,
        kind,
        providerType,
        groupName:
          typeof req.body?.groupName === 'string' && req.body.groupName
            ? req.body.groupName
            : matchedType.defaultGroupName,
        tags: Array.isArray(req.body?.tags) ? req.body.tags.map(String) : [],
        description: typeof req.body?.description === 'string' ? req.body.description : null,
        enabled: true,
        config,
        configHash: sha256Hex(JSON.stringify(config)),
        health: null,
        rowVersion: 1,
        createdAt: now,
        updatedAt: now,
      },
      secretValues,
      actions: defaultActions,
      dbSchema: [],
    };
    store.connections.unshift(record);
    appendAudit(store, {
      entityType: 'connection',
      entityId: record.meta.connectionId,
      entityCode: record.meta.code,
      action: 'create',
      detail: { providerType, name },
    });
    res.status(201).json(toConnectionDto(record));
  });

  router.get('/connections/:connectionId', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    res.json(toConnectionDto(conn, true));
  });

  router.put('/connections/:connectionId', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    const ifMatch = parseIfMatch(req.header('If-Match'));
    if (ifMatch.present && !ifMatch.valid) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '请求头 If-Match 格式非法');
      return;
    }
    if (ifMatch.rowVersion !== null && ifMatch.rowVersion !== conn.meta.rowVersion) {
      sendApiError(res, 409, 'COMMON_CONCURRENCY_CONFLICT', '连接配置已被修改，请刷新重试');
      return;
    }
    const before = toConnectionDto(conn);
    if (typeof req.body?.name === 'string' && req.body.name.trim()) conn.meta.name = req.body.name.trim();
    if (typeof req.body?.groupName === 'string') conn.meta.groupName = req.body.groupName.trim() || '默认分组';
    if (Array.isArray(req.body?.tags)) conn.meta.tags = req.body.tags.map(String);
    if (typeof req.body?.description === 'string') conn.meta.description = req.body.description;
    if (typeof req.body?.enabled === 'boolean') conn.meta.enabled = req.body.enabled;
    if (req.body?.config && typeof req.body.config === 'object') {
      conn.meta.config = structuredClone(req.body.config as Record<string, unknown>);
      conn.meta.configHash = sha256Hex(JSON.stringify(conn.meta.config));
    }
    conn.secretValues = applySecretPatch(
      conn.secretValues,
      req.body?.secrets as Record<string, SecretFieldPatch> | undefined,
    );
    conn.meta.rowVersion += 1;
    conn.meta.updatedAt = new Date().toISOString();

    appendAudit(store, {
      entityType: 'connection',
      entityId: conn.meta.connectionId,
      entityCode: conn.meta.code,
      action: 'update',
      beforeSnapshot: before,
      detail: { rowVersion: conn.meta.rowVersion },
    });
    res.json(toConnectionDto(conn));
  });

  router.delete('/connections/:connectionId', (req, res) => {
    const idx = store.connections.findIndex((c) => c.meta.connectionId === req.params.connectionId);
    if (idx < 0) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    const conn = store.connections[idx];
    store.connections.splice(idx, 1);
    appendAudit(store, {
      entityType: 'connection',
      entityId: conn.meta.connectionId,
      entityCode: conn.meta.code,
      action: 'delete',
      beforeSnapshot: toConnectionDto(conn),
    });
    res.status(204).end();
  });

  router.post('/connections/:connectionId/test', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    const now = new Date().toISOString();
    if (conn.meta.kind === 'http') {
      const baseUrl = String(conn.meta.config?.baseUrl ?? '');
      const check = validateOutboundUrl(baseUrl, store.runtimeSettings.blockPrivateNetworks);
      if (!check.ok) {
        conn.meta.health = {
          connectionCode: conn.meta.code,
          healthy: false,
          lastLatencyMs: 2,
          lastCheckedAtUtc: now,
          lastError: check.message,
          circuitOpen: false,
        };
        res.json({
          succeeded: false,
          latencyMs: 2,
          message: check.message,
          errorCode: check.code,
          checkedAtUtc: now,
        });
        return;
      }
    }

    const latencyMs = conn.meta.kind === 'redis' ? 4 : conn.meta.kind === 'database' ? 12 : 26;
    conn.meta.health = {
      connectionCode: conn.meta.code,
      healthy: true,
      lastLatencyMs: latencyMs,
      lastCheckedAtUtc: now,
      lastError: null,
      circuitOpen: false,
    };
    res.json({
      succeeded: true,
      latencyMs,
      message: '连接配置与连通性探活通过',
      errorCode: null,
      checkedAtUtc: now,
    });
  });

  router.get('/connections/:connectionId/references', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    res.json(collectConnectionReferences(store, conn.meta.code));
  });

  router.get('/connections/:connectionCode/actions/available', (req, res) => {
    const conn = findConnectionByCode(store, req.params.connectionCode);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    res.json(listAvailableActions(conn));
  });

  router.get('/connections/:connectionCode/actions/:actionCode/schema', (req, res) => {
    const conn = findConnectionByCode(store, req.params.connectionCode);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    const descriptor = buildActionDescriptor(conn, req.params.actionCode);
    if (!descriptor) {
      sendApiError(res, 404, 'ACTION_NOT_FOUND', '动作不存在');
      return;
    }
    res.json(descriptor);
  });

  router.post('/connections/:connectionCode/options/:optionKey', (req, res) => {
    const conn = findConnectionByCode(store, req.params.connectionCode);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    const optionKey = req.params.optionKey.trim().toLowerCase();
    if (conn.meta.kind === 'database') {
      if (optionKey === 'tables') {
        const ctx = req.body?.context && typeof req.body.context === 'object' ? req.body.context : null;
        res.json(buildTableOptions(conn, ctx));
        return;
      }
      if (optionKey === 'table_columns') {
        const table = typeof req.body?.context?.table === 'string' ? req.body.context.table : '';
        res.json(buildTableColumnOptions(conn, table));
        return;
      }
    }
    res.json([]);
  });

  router.post('/connections/:connectionCode/actions/:actionCode/analyze', (req, res) => {
    const conn = findConnectionByCode(store, req.params.connectionCode);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    const sql = typeof req.body?.settings?.sql === 'string' ? req.body.settings.sql : '';
    res.json(analyzeSql(sql));
  });

  router.get('/connections/:connectionId/actions', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    res.json(conn.actions);
  });

  router.post('/connections/:connectionId/actions', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    const actionCode = typeof req.body?.actionCode === 'string' ? req.body.actionCode.trim() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!actionCode || !name) {
      sendApiError(res, 400, 'ACTION_INVALID_INPUT', '动作编码和名称不能为空');
      return;
    }
    if (conn.actions.some((a) => a.actionCode === actionCode)) {
      sendApiError(res, 409, 'ACTION_CODE_DUPLICATE', `动作编码 "${actionCode}" 已存在`);
      return;
    }
    const action: MockConnectionActionDto = {
      actionId: newId('act'),
      connectionId: conn.meta.connectionId,
      actionCode,
      name,
      actionKind:
        req.body?.actionKind === 'http_api' ||
        req.body?.actionKind === 'db_query' ||
        req.body?.actionKind === 'db_execute'
          ? req.body.actionKind
          : conn.meta.kind === 'http'
            ? 'http_api'
            : 'db_query',
      description: typeof req.body?.description === 'string' ? req.body.description : null,
      spec: (req.body?.spec && typeof req.body.spec === 'object' ? req.body.spec : {}) as Record<string, unknown>,
      inputSchema: req.body?.inputSchema ?? { type: 'object', properties: {} },
      outputSchema: req.body?.outputSchema ?? { type: 'object', properties: {} },
      rowVersion: 1,
      updatedAt: new Date().toISOString(),
    };
    conn.actions.push(action);
    appendAudit(store, {
      entityType: 'connection_action',
      entityId: action.actionId,
      entityCode: `${conn.meta.code}.${action.actionCode}`,
      action: 'create',
      detail: { name: action.name, actionKind: action.actionKind },
    });
    res.status(201).json(action);
  });

  router.put('/connections/:connectionId/actions/:actionId', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    const action = conn.actions.find((a) => a.actionId === req.params.actionId);
    if (!action) {
      sendApiError(res, 404, 'ACTION_NOT_FOUND', '动作不存在');
      return;
    }
    const nextCode = typeof req.body?.actionCode === 'string' ? req.body.actionCode.trim() : action.actionCode;
    const nextName = typeof req.body?.name === 'string' ? req.body.name.trim() : action.name;
    if (!nextCode || !nextName) {
      sendApiError(res, 400, 'ACTION_INVALID_INPUT', '动作编码和名称不能为空');
      return;
    }
    if (nextCode !== action.actionCode && conn.actions.some((a) => a.actionCode === nextCode)) {
      sendApiError(res, 409, 'ACTION_CODE_DUPLICATE', `动作编码 "${nextCode}" 已存在`);
      return;
    }
    const before = structuredClone(action);
    action.actionCode = nextCode;
    action.name = nextName;
    if (typeof req.body?.description === 'string') {
      action.description = req.body.description;
    }
    if (req.body?.spec && typeof req.body.spec === 'object') {
      action.spec = structuredClone(req.body.spec as Record<string, unknown>);
    }
    if (req.body?.inputSchema) {
      action.inputSchema = req.body.inputSchema;
    }
    if (req.body?.outputSchema) {
      action.outputSchema = req.body.outputSchema;
    }
    action.rowVersion += 1;
    action.updatedAt = new Date().toISOString();
    appendAudit(store, {
      entityType: 'connection_action',
      entityId: action.actionId,
      entityCode: `${conn.meta.code}.${action.actionCode}`,
      action: 'update',
      beforeSnapshot: before,
      detail: { name: action.name },
    });
    res.json(action);
  });

  router.delete('/connections/:connectionId/actions/:actionId', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    const idx = conn.actions.findIndex((a) => a.actionId === req.params.actionId);
    if (idx < 0) {
      sendApiError(res, 404, 'ACTION_NOT_FOUND', '动作不存在');
      return;
    }
    const [removed] = conn.actions.splice(idx, 1);
    appendAudit(store, {
      entityType: 'connection_action',
      entityId: removed.actionId,
      entityCode: `${conn.meta.code}.${removed.actionCode}`,
      action: 'delete',
      beforeSnapshot: removed,
    });
    res.status(204).end();
  });

  return router;
}
