import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Plus } from 'lucide-react';
import {
  getConnectionActionSchema,
  listAvailableConnectionActions,
  listConnectionActions,
} from '@/app/modules/connections/api';
import { LightCodeEditor } from '@/app/shared/editor';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { toast } from '@/app/shared/lib/toast';
import type {
  ConnectionActionDto,
  ConnectorActionDescriptor,
  ConnectorActionSummary,
  FlowNode,
} from '@/app/shared/types/apicenter';
import { ParamMappingEditor } from '../../expression/ParamMappingEditor';
import type { NodeFormBaseProps } from '../nodeFormTypes';
import { ActionUiSchemaRenderer } from './ActionUiSchemaRenderer';

const DB_ACTION_OPTIONS = [
  { value: 'db_query', label: '读取数据 (db_read)' },
];

const ISOLATION_LEVEL_OPTIONS = [
  { value: 'read_committed', label: '读已提交（Read Committed）' },
  { value: 'repeatable_read', label: '可重复读（Repeatable Read）' },
  { value: 'serializable', label: '串行化（Serializable）' },
];

const REDIS_LOCK_CONFLICT_POLICY_OPTIONS = [
  { value: 'fail_fast', label: '立即失败 (fail_fast)' },
  { value: 'wait', label: '等待重试 (wait)' },
];

export function ConnectorInvokeForm({
  node,
  variables,
  connections,
  scriptModules,
  jsPackages,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'connector_invoke' }>>) {
  const [availableActions, setAvailableActions] = useState<ConnectorActionSummary[]>([]);
  const [storedActions, setStoredActions] = useState<ConnectionActionDto[]>([]);
  const [actionSchema, setActionSchema] = useState<ConnectorActionDescriptor | null>(null);
  const [loadingSchema, setLoadingSchema] = useState(false);

  const connectorCode = node.config.connectionCode;
  const selectedConn = useMemo(
    () => connections.find((c) => c.code === connectorCode) ?? null,
    [connections, connectorCode],
  );
  const selectedActionCode = node.config.mode === 'action' ? node.config.actionCode : '';
  const selectedConnCode = selectedConn?.code ?? '';
  const selectedConnId = selectedConn?.connectionId ?? '';
  const actionOutputSchema = node.config.mode === 'action' ? node.config.outputSchema : undefined;

  const mutateRef = useRef(mutate);
  const outputSchemaRef = useRef(actionOutputSchema);
  useEffect(() => {
    mutateRef.current = mutate;
    outputSchemaRef.current = actionOutputSchema;
  });

  useEffect(() => {
    if (!connectorCode || !selectedConnCode || !selectedConnId) {
      setAvailableActions([]);
      setStoredActions([]);
      return;
    }
    let active = true;
    Promise.all([
      listAvailableConnectionActions(selectedConnCode).catch(() => null),
      listConnectionActions(selectedConnId).catch(() => [] as ConnectionActionDto[]),
    ])
      .then(([avail, stored]) => {
        if (!active) return;
        setStoredActions(stored);
        if (avail && avail.length > 0) {
          setAvailableActions(avail);
        } else {
          setAvailableActions(
            stored.map((a) => ({
              actionCode: a.actionCode,
              displayName: `${a.name} (${a.actionCode})`,
              description: a.description,
              sourceKind: 'dynamic',
            })),
          );
        }
      })
      .catch((e) => {
        if (active) {
          setAvailableActions([]);
          setStoredActions([]);
          toast.error(e instanceof Error ? e.message : String(e));
        }
      });
    return () => {
      active = false;
    };
  }, [connectorCode, selectedConnCode, selectedConnId]);

  useEffect(() => {
    if (!selectedConnCode || node.config.mode !== 'action' || !selectedActionCode) {
      setActionSchema(null);
      return;
    }
    let active = true;
    setLoadingSchema(true);
    getConnectionActionSchema(selectedConnCode, selectedActionCode)
      .then((schema) => {
        if (!active) return;
        setActionSchema(schema);
        if (schema.outputSchema) {
          const nextSerialized = JSON.stringify(schema.outputSchema);
          const curSerialized = JSON.stringify(outputSchemaRef.current ?? null);
          if (nextSerialized !== curSerialized) {
            mutateRef.current((d) => {
              if (d.type === 'connector_invoke' && d.config.mode === 'action') {
                d.config.outputSchema = schema.outputSchema ?? undefined;
              }
            });
          }
        }
      })
      .catch(() => {
        if (active) setActionSchema(null);
      })
      .finally(() => {
        if (active) setLoadingSchema(false);
      });
    return () => {
      active = false;
    };
  }, [selectedConnCode, node.config.mode, selectedActionCode]);

  const allConnectionOptions = useMemo(
    () => [
      { value: '', label: '请选择连接...' },
      ...connections.map((c) => ({
        value: c.code,
        label: c.name,
      })),
    ],
    [connections],
  );

  const actionOptions = useMemo(
    () => [
      { value: '', label: '请选择动作...' },
      ...availableActions.map((a) => ({
        value: a.actionCode,
        label: a.displayName,
      })),
    ],
    [availableActions],
  );

  const selectedStoredAction = selectedActionCode
    ? storedActions.find((a) => a.actionCode === selectedActionCode) ?? null
    : null;

  const updateActionConfig = useCallback(
    (updater: (draft: Record<string, unknown>) => Record<string, unknown>) => {
      mutate((d) => {
        if (d.type !== 'connector_invoke' || d.config.mode !== 'action') return;
        const next = updater({ ...(d.config as unknown as Record<string, unknown>) });
        d.config = next as unknown as typeof d.config;
      });
    },
    [mutate],
  );

  const paramsMap = node.config.inputs.params ?? {};
  const sqlParamsKey = JSON.stringify(Object.keys(paramsMap));
  const inlineSqlCompletionContext = useMemo(
    () => ({ sqlParams: JSON.parse(sqlParamsKey) as string[] }),
    [sqlParamsKey],
  );

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">
          连接 <span className="text-destructive">*</span>
        </Label>
        <div className="min-w-0 flex-1">
          <SelectField
            value={node.config.connectionCode}
            disabled={readOnly}
            onValueChange={(next) => {
              mutate((d) => {
                if (d.type !== 'connector_invoke') return;
                d.config = {
                  mode: 'action',
                  connectionCode: next,
                  actionCode: '',
                  settings: {},
                  inputs: {},
                };
              });
            }}
            options={allConnectionOptions}
            placeholder="请选择连接..."
          />
        </div>
        {selectedConn && (
          <Link
            to={`/connections/${selectedConn.connectionId}`}
            className="shrink-0 text-xs font-medium whitespace-nowrap text-primary hover:underline"
          >
            详情
          </Link>
        )}
      </div>

      {node.config.mode === 'inline_sql' ? (
        <>
          <div className="rounded-md border border-border bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground">
            旧版 SQL 模式仅建议用于只读查询；数据新增、更新、删除请改用连接器内置动作（db_insert / db_update / db_delete）。
          </div>
          <div className="flex items-center gap-3">
            <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">
              动作 <span className="text-destructive">*</span>
            </Label>
            <div className="min-w-0 flex-1">
              <SelectField
                value={node.config.actionKind}
                disabled={readOnly}
                onValueChange={(next) =>
                  mutate((d) => {
                    if (d.type === 'connector_invoke' && d.config.mode === 'inline_sql') {
                      d.config.actionKind = next as 'db_query' | 'db_execute';
                    }
                  })
                }
                options={DB_ACTION_OPTIONS}
              />
            </div>
          </div>

          <LightCodeEditor
            value={node.config.sql || ''}
            readOnly={readOnly}
            onChange={(nextSql) =>
              mutate((d) => {
                if (d.type === 'connector_invoke' && d.config.mode === 'inline_sql') {
                  d.config.sql = nextSql;
                }
              })
            }
            headerTitle={
              node.config.actionKind === 'db_execute'
                ? '写入 SQL（支持 @param 参数绑定）'
                : '查询 SQL（支持 @param 参数绑定）'
            }
            language="SQL"
            rows={6}
            completionContext={inlineSqlCompletionContext}
          />

          <div className="space-y-2.5 border-t border-border/70 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">参数映射</span>
              {!readOnly && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() =>
                    mutate((d) => {
                      if (d.type !== 'connector_invoke') return;
                      const nextParams = { ...(d.config.inputs.params ?? {}) };
                      const nextKey = `param${Object.keys(nextParams).length + 1}`;
                      nextParams[nextKey] = { sourceType: 'select', path: '' };
                      d.config.inputs.params = nextParams;
                    })
                  }
                  className="text-primary hover:bg-primary/10 hover:text-primary"
                >
                  <Plus className="h-3 w-3" />
                  添加参数
                </Button>
              )}
            </div>

            {Object.entries(paramsMap).length === 0 ? (
              <div className="rounded-md border border-dashed border-border py-3.5 text-center text-[11.5px] text-muted-foreground">
                暂无入参映射
              </div>
            ) : (
              <div className="space-y-2.5">
                {Object.entries(paramsMap).map(([paramKey, paramSpec]) =>
                  paramSpec.sourceType === 'object' ? (
                    <div key={paramKey} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-foreground">
                          <span className="h-2 w-2 rounded-full border-2 border-emerald-500" />
                          {paramKey}
                        </span>
                      </div>
                      <ParamMappingEditor
                        scriptModules={scriptModules}
                        jsPackages={jsPackages}
                        value={paramSpec}
                        onChange={(nextVal) =>
                          mutate((d) => {
                            if (d.type !== 'connector_invoke') return;
                            d.config.inputs.params = {
                              ...(d.config.inputs.params ?? {}),
                              [paramKey]: nextVal,
                            };
                          })
                        }
                        variables={variables}
                        compact
                      />
                    </div>
                  ) : (
                    <div key={paramKey} className="flex items-center gap-3">
                      <span
                        title={paramKey}
                        className="inline-flex w-20 shrink-0 items-center gap-1.5 truncate font-mono text-xs font-medium text-foreground"
                      >
                        <span className="h-2 w-2 shrink-0 rounded-full border-2 border-emerald-500" />
                        <span className="truncate">{paramKey}</span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <ParamMappingEditor
                          scriptModules={scriptModules}
                          jsPackages={jsPackages}
                          value={paramSpec}
                          onChange={(nextVal) =>
                            mutate((d) => {
                              if (d.type !== 'connector_invoke') return;
                              d.config.inputs.params = {
                                ...(d.config.inputs.params ?? {}),
                                [paramKey]: nextVal,
                              };
                            })
                          }
                          variables={variables}
                          compact
                        />
                      </div>
                    </div>
                  ),
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">
              动作 <span className="text-destructive">*</span>
            </Label>
            <div className="min-w-0 flex-1">
              <SelectField
                value={selectedActionCode}
                disabled={readOnly || !selectedConn}
                onValueChange={(next) =>
                  mutate((d) => {
                    if (d.type === 'connector_invoke' && d.config.mode === 'action') {
                      d.config.actionCode = next;
                      d.config.settings = {};
                      d.config.inputs = {};
                      delete d.config.outputSchema;
                    }
                  })
                }
                options={actionOptions}
                placeholder="请选择动作..."
              />
            </div>
          </div>

          {selectedStoredAction && selectedStoredAction.actionKind === 'http_api' && (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
              <Badge variant="info" className="shrink-0 font-mono">
                {String(selectedStoredAction.spec?.method ?? 'GET').toUpperCase()}
              </Badge>
              <span className="min-w-0 truncate font-mono text-foreground">
                {String(selectedStoredAction.spec?.path ?? '/')}
              </span>
            </div>
          )}

          {loadingSchema ? (
            <div className="rounded-md border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
              正在加载动作配置面板...
            </div>
          ) : actionSchema && selectedConn ? (
            <ActionUiSchemaRenderer
              connectionCode={selectedConn.code}
              actionCode={selectedActionCode}
              uiSchema={actionSchema.uiSchema}
              config={node.config as unknown as Record<string, unknown>}
              onUpdateConfig={updateActionConfig}
              variables={variables}
              scriptModules={scriptModules}
              jsPackages={jsPackages}
              readOnly={readOnly}
            />
          ) : (
            selectedActionCode && (
              <div className="space-y-2.5 border-t border-border/70 pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground">参数映射</span>
                  {!readOnly && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() =>
                        mutate((d) => {
                          if (d.type !== 'connector_invoke') return;
                          const nextParams = { ...(d.config.inputs.params ?? {}) };
                          const nextKey = `param${Object.keys(nextParams).length + 1}`;
                          nextParams[nextKey] = { sourceType: 'select', path: '' };
                          d.config.inputs.params = nextParams;
                        })
                      }
                      className="text-primary hover:bg-primary/10 hover:text-primary"
                    >
                      <Plus className="h-3 w-3" />
                      添加参数
                    </Button>
                  )}
                </div>

                {Object.entries(paramsMap).length === 0 ? (
                  <div className="rounded-md border border-dashed border-border py-3.5 text-center text-[11.5px] text-muted-foreground">
                    暂无入参映射
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {Object.entries(paramsMap).map(([paramKey, paramSpec]) =>
                      paramSpec.sourceType === 'object' ? (
                        <div key={paramKey} className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-foreground">
                              <span className="h-2 w-2 rounded-full border-2 border-emerald-500" />
                              {paramKey}
                            </span>
                          </div>
                          <ParamMappingEditor
                            scriptModules={scriptModules}
                            jsPackages={jsPackages}
                            value={paramSpec}
                            onChange={(nextVal) =>
                              mutate((d) => {
                                if (d.type !== 'connector_invoke') return;
                                d.config.inputs.params = {
                                  ...(d.config.inputs.params ?? {}),
                                  [paramKey]: nextVal,
                                };
                              })
                            }
                            variables={variables}
                            compact
                          />
                        </div>
                      ) : (
                        <div key={paramKey} className="flex items-center gap-3">
                          <span
                            title={paramKey}
                            className="inline-flex w-20 shrink-0 items-center gap-1.5 truncate font-mono text-xs font-medium text-foreground"
                          >
                            <span className="h-2 w-2 shrink-0 rounded-full border-2 border-emerald-500" />
                            <span className="truncate">{paramKey}</span>
                          </span>
                          <div className="min-w-0 flex-1">
                            <ParamMappingEditor
                              scriptModules={scriptModules}
                              jsPackages={jsPackages}
                              value={paramSpec}
                              onChange={(nextVal) =>
                                mutate((d) => {
                                  if (d.type !== 'connector_invoke') return;
                                  d.config.inputs.params = {
                                    ...(d.config.inputs.params ?? {}),
                                    [paramKey]: nextVal,
                                  };
                                })
                              }
                              variables={variables}
                              compact
                            />
                          </div>
                        </div>
                      ),
                    )}
                  </div>
                )}
              </div>
            )
          )}
        </>
      )}
    </section>
  );
}

export function DbTransactionForm({
  node,
  connections,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'db_transaction' }>>) {
  const dbConnectionOptions = useMemo(
    () =>
      connections
        .filter((c) => c.kind === 'database')
        .map((c) => ({ value: c.code, label: c.name })),
    [connections],
  );

  return (
    <section className="space-y-3.5">
      <div className="flex items-center gap-3">
        <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">目标数据库</Label>
        <div className="min-w-0 flex-1">
          <SelectField
            value={node.config.connectionCode}
            disabled={readOnly}
            onValueChange={(next) =>
              mutate((d) => {
                if (d.type === 'db_transaction') d.config.connectionCode = next;
              })
            }
            options={dbConnectionOptions}
            placeholder="请选择数据库连接"
          />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">隔离级别</Label>
        <div className="min-w-0 flex-1">
          <SelectField
            value={node.config.isolationLevel ?? 'read_committed'}
            disabled={readOnly}
            onValueChange={(next) =>
              mutate((d) => {
                if (d.type === 'db_transaction') {
                  d.config.isolationLevel = next as typeof d.config.isolationLevel;
                }
              })
            }
            options={ISOLATION_LEVEL_OPTIONS}
          />
        </div>
      </div>
    </section>
  );
}

export function RedisLockForm({
  node,
  variables,
  connections,
  scriptModules,
  jsPackages,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'redis_lock' }>>) {
  const redisConnectionOptions = useMemo(
    () =>
      connections
        .filter((c) => c.kind === 'redis')
        .map((c) => ({ value: c.code, label: c.name })),
    [connections],
  );

  const conflictPolicy = node.config.conflictPolicy ?? 'fail_fast';

  return (
    <section className="space-y-4">
      <div className="space-y-1.5">
        <Label className="text-[11.5px] text-muted-foreground">
          Redis 连接 <span className="text-destructive">*</span>
        </Label>
        <SelectField
          value={node.config.connectionCode}
          disabled={readOnly}
          onValueChange={(next) =>
            mutate((d) => {
              if (d.type === 'redis_lock') d.config.connectionCode = next;
            })
          }
          options={redisConnectionOptions}
          placeholder="请选择 Redis 连接"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-[11.5px] text-muted-foreground">
          锁 Key <span className="text-destructive">*</span>
        </Label>
        <ParamMappingEditor
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          value={node.config.lockKey}
          onChange={(nextVal) =>
            mutate((d) => {
              if (d.type === 'redis_lock') d.config.lockKey = nextVal;
            })
          }
          variables={variables}
          compact
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-[11.5px] text-muted-foreground">冲突策略</Label>
        <SelectField
          value={conflictPolicy}
          disabled={readOnly}
          onValueChange={(next) =>
            mutate((d) => {
              if (d.type !== 'redis_lock') return;
              d.config.conflictPolicy = next as 'fail_fast' | 'wait';
              if (next === 'wait' && (!d.config.waitTimeoutSeconds || d.config.waitTimeoutSeconds < 1)) {
                d.config.waitTimeoutSeconds = 5;
              }
            })
          }
          options={REDIS_LOCK_CONFLICT_POLICY_OPTIONS}
        />
      </div>

      {conflictPolicy === 'wait' && (
        <div className="space-y-1.5">
          <Label className="text-[11.5px] text-muted-foreground">等待超时 (秒)</Label>
          <Input
            type="number"
            min={1}
            max={60}
            value={node.config.waitTimeoutSeconds ?? 5}
            disabled={readOnly}
            onChange={(e) => {
              const parsed = Number.parseInt(e.target.value, 10);
              mutate((d) => {
                if (d.type === 'redis_lock') {
                  d.config.waitTimeoutSeconds = Number.isNaN(parsed) ? 5 : parsed;
                }
              });
            }}
          />
        </div>
      )}

      <div className="space-y-1.5">
        <Label className="text-[11.5px] text-muted-foreground">锁过期时间 (秒)</Label>
        <Input
          type="number"
          min={1}
          max={300}
          value={node.config.lockTtlSeconds ?? 30}
          disabled={readOnly}
          onChange={(e) => {
            const parsed = Number.parseInt(e.target.value, 10);
            mutate((d) => {
              if (d.type === 'redis_lock') {
                d.config.lockTtlSeconds = Number.isNaN(parsed) ? 30 : parsed;
              }
            });
          }}
        />
      </div>
    </section>
  );
}
