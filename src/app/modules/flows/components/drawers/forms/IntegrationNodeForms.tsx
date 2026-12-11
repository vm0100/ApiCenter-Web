import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight, Plus } from 'lucide-react';
import { createConnectionAction, listConnectionActions } from '@/app/modules/connections/api';
import { LightCodeEditor } from '@/app/shared/components/editor/LightCodeEditor';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Label } from '@/app/shared/components/ui/label';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { Tabs, TabsList, TabsTrigger } from '@/app/shared/components/ui/tabs';
import { toast } from '@/app/shared/lib/toast';
import type { ConnectionActionDto, ConnectionDto, FlowNode } from '@/app/shared/types/apicenter';
import { ParamMappingEditor } from '../../expression/ParamMappingEditor';
import type { NodeFormBaseProps } from '../nodeFormTypes';

const CONNECTION_KIND_LABELS: Record<ConnectionDto['kind'], string> = {
  http: 'HTTP',
  database: '数据库',
  redis: 'Redis',
};

const DB_ACTION_OPTIONS = [
  { value: 'db_query', label: '读取数据 (db_read)' },
  { value: 'db_execute', label: '写入数据 (db_write)' },
];

const ISOLATION_LEVEL_OPTIONS = [
  { value: 'read_committed', label: '读已提交（Read Committed）' },
  { value: 'repeatable_read', label: '可重复读（Repeatable Read）' },
  { value: 'serializable', label: '串行化（Serializable）' },
];

const CACHE_OP_OPTIONS: Array<{ value: 'get' | 'set' | 'del' | 'incr' | 'expire'; label: string }> = [
  { value: 'get', label: '读取' },
  { value: 'set', label: '写入' },
  { value: 'del', label: '删除' },
  { value: 'incr', label: '自增' },
  { value: 'expire', label: '设过期' },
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
  const [connActions, setConnActions] = useState<ConnectionActionDto[]>([]);

  const connectorCode = node.config.connectionCode;
  useEffect(() => {
    if (!connectorCode) {
      setConnActions([]);
      return;
    }
    const conn = connections.find((c) => c.code === connectorCode);
    if (!conn) {
      setConnActions([]);
      return;
    }
    let active = true;
    listConnectionActions(conn.connectionId)
      .then((list) => {
        if (active) setConnActions(list);
      })
      .catch((e) => {
        if (active) {
          setConnActions([]);
          toast.error(e instanceof Error ? e.message : String(e));
        }
      });
    return () => {
      active = false;
    };
  }, [connectorCode, connections]);

  const allConnectionOptions = useMemo(
    () => [
      { value: '', label: '请选择连接...' },
      ...connections.map((c) => ({
        value: c.code,
        label: `${c.name} (${c.code}) · ${CONNECTION_KIND_LABELS[c.kind]}`,
      })),
    ],
    [connections],
  );

  const actionOptions = useMemo(
    () => [
      { value: '', label: '请选择动作...' },
      ...connActions.map((a) => ({
        value: a.actionCode,
        label: `${a.name} (${a.actionCode})`,
      })),
    ],
    [connActions],
  );

  const selectedConn = connections.find((c) => c.code === node.config.connectionCode) ?? null;
  const selectedActionCode = node.config.mode === 'action' ? node.config.actionCode : '';
  const selectedAction = selectedActionCode
    ? connActions.find((a) => a.actionCode === selectedActionCode) ?? null
    : null;

  const paramsMap = node.config.inputs.params ?? {};

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <Label className="w-16 shrink-0 text-muted-foreground">
          连接 <span className="text-destructive">*</span>
        </Label>
        <div className="min-w-0 flex-1">
          <SelectField
            value={node.config.connectionCode}
            disabled={readOnly}
            onValueChange={(next) => {
              const target = connections.find((c) => c.code === next);
              mutate((d) => {
                if (d.type !== 'connector_invoke') return;
                if (target?.kind === 'database') {
                  d.config = {
                    mode: 'inline_sql',
                    connectionCode: next,
                    actionKind: 'db_query',
                    resultMode: 'list',
                    sql: d.config.mode === 'inline_sql' ? d.config.sql : '',
                    inputs: { params: d.config.inputs.params ?? {} },
                  };
                } else {
                  d.config = {
                    mode: 'action',
                    connectionCode: next,
                    actionCode: '',
                    inputs: { params: d.config.inputs.params ?? {} },
                  };
                }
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
          <div className="flex items-center gap-3">
            <Label className="w-16 shrink-0 text-muted-foreground">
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
            completionContext={{
              sqlParams: Object.keys(paramsMap),
            }}
          />
        </>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <Label className="w-16 shrink-0 text-muted-foreground">
              动作 <span className="text-destructive">*</span>
            </Label>
            <div className="min-w-0 flex-1">
              <SelectField
                value={node.config.actionCode || ''}
                disabled={readOnly}
                onValueChange={(next) =>
                  mutate((d) => {
                    if (d.type === 'connector_invoke' && d.config.mode === 'action') {
                      d.config.actionCode = next;
                    }
                  })
                }
                options={actionOptions}
                placeholder="请选择动作..."
              />
            </div>
          </div>

          {selectedAction && selectedAction.actionKind === 'http_api' && (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
              <Badge variant="info" className="shrink-0 font-mono">
                {String(selectedAction.spec?.method ?? 'GET').toUpperCase()}
              </Badge>
              <span className="min-w-0 truncate font-mono text-foreground">
                {String(selectedAction.spec?.path ?? '/')}
              </span>
            </div>
          )}
        </>
      )}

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
            {Object.entries(paramsMap).map(([paramKey, paramSpec]) => (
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
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function HttpRequestForm({
  node,
  variables,
  connections,
  scriptModules,
  jsPackages,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'http_request' }>>) {
  const httpConnectionOptions = useMemo(
    () => [
      { value: '', label: '不复用，直接请求完整地址' },
      ...connections
        .filter((c) => c.kind === 'http')
        .map((c) => ({ value: c.code, label: `${c.name} (${c.code})` })),
    ],
    [connections],
  );

  const promoteHttpToAction = async () => {
    const httpConn = connections.find((c) => c.kind === 'http');
    if (!httpConn) {
      toast.warning('请先在连接中心创建一个 HTTP 类型连接');
      return;
    }
    const actionCode = `promoted_${node.id}`;
    try {
      await createConnectionAction(httpConn.connectionId, {
        actionCode,
        name: node.name,
        actionKind: 'http_api',
        spec: {
          method: node.config.method,
          path: node.config.url.sourceType === 'const' ? String(node.config.url.value) : '/',
          timeoutMs: node.config.timeoutMs,
        },
        inputSchema: { type: 'object', properties: {} },
        outputSchema: node.config.outputSchema ?? { type: 'object', properties: {} },
      });
      toast.success(`已保存至连接 ${httpConn.name}（${actionCode}）`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label className="text-[11.5px] text-muted-foreground">复用 HTTP 连接（可选）</Label>
          {!readOnly && (
            <Button
              type="button"
              variant="link"
              size="xs"
              onClick={promoteHttpToAction}
              className="h-auto px-0 text-[11px]"
            >
              <ArrowUpRight className="h-3 w-3" />
              保存为连接动作
            </Button>
          )}
        </div>
        <SelectField
          value={node.config.connectionCode || ''}
          disabled={readOnly}
          onValueChange={(next) =>
            mutate((d) => {
              if (d.type === 'http_request') d.config.connectionCode = next || null;
            })
          }
          options={httpConnectionOptions}
        />
      </div>

      <div className="space-y-3 border-t border-border/70 pt-4">
        <div className="space-y-1.5">
          <Label className="text-[11.5px] text-muted-foreground">请求方式</Label>
          <Tabs
            value={node.config.method}
            onValueChange={(m) => {
              if (readOnly) return;
              mutate((d) => {
                if (d.type === 'http_request') d.config.method = m as typeof d.config.method;
              });
            }}
          >
            <TabsList className="grid w-full grid-cols-5">
              {(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const).map((m) => (
                <TabsTrigger key={m} value={m} className="font-mono text-[11px] data-active:text-primary">
                  {m}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>

        <ParamMappingEditor
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          label="请求地址"
          value={node.config.url}
          onChange={(v) =>
            mutate((d) => {
              if (d.type === 'http_request') d.config.url = v;
            })
          }
          variables={variables}
        />
      </div>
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
        .map((c) => ({ value: c.code, label: `${c.name} (${c.code})` })),
    [connections],
  );

  return (
    <section className="space-y-4">
      <div className="space-y-1.5">
        <Label className="text-[11.5px] text-muted-foreground">目标数据库</Label>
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
      <div className="space-y-1.5">
        <Label className="text-[11.5px] text-muted-foreground">隔离级别</Label>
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
    </section>
  );
}

export function CacheOpForm({
  node,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'cache_op' }>>) {
  return (
    <section className="space-y-4">
      <div className="space-y-1.5">
        <Label className="text-[11.5px] text-muted-foreground">操作类型</Label>
        <Tabs
          value={node.config.operation}
          onValueChange={(op) => {
            if (readOnly) return;
            mutate((d) => {
              if (d.type === 'cache_op') d.config.operation = op as typeof d.config.operation;
            });
          }}
        >
          <TabsList className="grid w-full grid-cols-5">
            {CACHE_OP_OPTIONS.map((op) => (
              <TabsTrigger key={op.value} value={op.value} className="text-[11px]">
                {op.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      <ParamMappingEditor
        scriptModules={scriptModules}
        jsPackages={jsPackages}
        label="缓存键"
        value={node.config.key}
        onChange={(v) =>
          mutate((d) => {
            if (d.type === 'cache_op') d.config.key = v;
          })
        }
        variables={variables}
      />
      {node.config.operation === 'set' && (
        <ParamMappingEditor
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          label="写入值"
          value={node.config.value ?? { sourceType: 'const', value: '' }}
          onChange={(v) =>
            mutate((d) => {
              if (d.type === 'cache_op') d.config.value = v;
            })
          }
          variables={variables}
        />
      )}
    </section>
  );
}
