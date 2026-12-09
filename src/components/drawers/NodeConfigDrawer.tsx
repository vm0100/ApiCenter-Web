import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Copy,
  Maximize2,
  Minimize2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../../api/client';
import type {
  ApiParamDef,
  ConnectionActionDto,
  ConnectionDto,
  FlowDefinition,
  FlowNode,
  GlobalVariableDto,
  JsPackageDto,
  ScriptModuleDto,
} from '../../types/apicenter';
import {
  ANCHORED_TYPES,
  ERROR_POLICY_TYPES,
  buildCurlSnippet,
  collectAvailableVariables,
  inferSchemaFromJson,
} from '../../lib/flowUtils';
import { ParamMappingEditor } from '../expression/ParamMappingEditor';
import { LightCodeBlock, LightCodeEditor } from '../common/LightCodeEditor';

interface NodeConfigDrawerProps {
  dsl: FlowDefinition;
  node: FlowNode;
  globalVariables: GlobalVariableDto[];
  connections: ConnectionDto[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  onUpdateNode: (nodeId: string, updater: (draft: FlowNode) => void) => void;
  onClose?: () => void;
  embedded?: boolean;
}

export function NodeConfigDrawer({
  dsl,
  node,
  globalVariables,
  connections,
  scriptModules,
  jsPackages,
  onUpdateNode,
  onClose,
  embedded = false,
}: NodeConfigDrawerProps) {
  const [wide, setWide] = useState(false);
  const [sampleModalOpen, setSampleModalOpen] = useState(false);
  const [sampleJsonText, setSampleJsonText] = useState('{\n  "userId": "U10086",\n  "role": "analyst"\n}');
  const [sampleTarget, setSampleTarget] = useState<'trigger_body' | 'output_schema'>('trigger_body');
  const [cronPreview, setCronPreview] = useState<string[]>([]);
  const [connActions, setConnActions] = useState<ConnectionActionDto[]>([]);
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [promoteNotice, setPromoteNotice] = useState<string | null>(null);

  const variables = useMemo(
    () => collectAvailableVariables(dsl, node.id, globalVariables),
    [dsl, node.id, globalVariables],
  );

  const isAnchored = ANCHORED_TYPES.has(node.type);
  const supportsErrorPolicy = ERROR_POLICY_TYPES.has(node.type);

  useEffect(() => {
    setPromoteNotice(null);
    setCronPreview([]);
  }, [node.id, node.type]);

  useEffect(() => {
    if (node.type !== 'connector_invoke' || !node.config.connectionCode) {
      setConnActions([]);
      return;
    }
    const conn = connections.find((c) => c.code === node.config.connectionCode);
    if (!conn) return;
    apiRequest<ConnectionActionDto[]>(`/connections/${conn.connectionId}/actions`)
      .then(setConnActions)
      .catch(() => setConnActions([]));
  }, [node, connections]);

  const mutate = (fn: (draft: FlowNode) => void) => onUpdateNode(node.id, fn);

  const syncApiPathParams = (newPath: string) => {
    mutate((draft) => {
      if (draft.type !== 'api_trigger') return;
      draft.config.path = newPath;
      const matches = Array.from(newPath.matchAll(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g)).map((m) => m[1]);
      const nonPath = draft.config.parameters.filter((p) => p.in !== 'path');
      const existingPathMap = new Map(
        draft.config.parameters.filter((p) => p.in === 'path').map((p) => [p.name, p]),
      );
      const syncedPath: ApiParamDef[] = matches.map(
        (name) =>
          existingPathMap.get(name) ?? {
            name,
            in: 'path',
            dataType: 'string',
            required: true,
            description: '',
          },
      );
      draft.config.parameters = [...syncedPath, ...nonPath];
    });
  };

  const previewCron = async (expr: string) => {
    const timeZone = node.type === 'cron_trigger' ? node.config.timeZone : 'Asia/Shanghai';
    const res = await apiRequest<{ nextRuns: string[] }>('/cron-jobs/preview-next-runs', {
      method: 'POST',
      body: { cronExpression: expr, timeZone, count: 5 },
    });
    setCronPreview(res.nextRuns);
  };

  const promoteHttpToAction = async () => {
    if (node.type !== 'http_request') return;
    const httpConn = connections.find((c) => c.kind === 'http');
    if (!httpConn) {
      setPromoteNotice('请先在连接中心创建一个 HTTP 类型连接');
      return;
    }
    const actionCode = `promoted_${node.id}`;
    await apiRequest(`/connections/${httpConn.connectionId}/actions`, {
      method: 'POST',
      body: {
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
      },
    });
    setPromoteNotice(`已提升为连接 ${httpConn.code} 下的动作 ${actionCode}`);
  };

  const applySampleSchema = () => {
    try {
      const parsed = JSON.parse(sampleJsonText);
      const inferred = inferSchemaFromJson(parsed);
      mutate((draft) => {
        if (sampleTarget === 'trigger_body' && draft.type === 'api_trigger') {
          draft.config.body.schema = inferred;
        } else if (
          sampleTarget === 'output_schema' &&
          (draft.type === 'http_request' || draft.type === 'connector_invoke')
        ) {
          draft.config.outputSchema = inferred;
        }
      });
      setSampleModalOpen(false);
    } catch {
      // ignore invalid json
    }
  };

  return (
    <div
      className={
        embedded
          ? 'flex min-h-0 flex-1 flex-col bg-white'
          : `flex h-full shrink-0 flex-col border-l border-slate-200 bg-white transition-all ${
              wide ? 'w-[680px]' : 'w-[420px]'
            }`
      }
    >
      {/* Drawer Header (standalone mode only; embedded mode uses FlowEditorPage panel header) */}
      {!embedded && (
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-slate-200/80 bg-white px-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="truncate text-xs font-semibold text-slate-900">{node.name}</span>
            <span className="font-mono text-[10.5px] text-slate-400">{node.type}</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setWide((w) => !w)}
              className="rounded p-1 text-slate-500 hover:bg-slate-100"
              title={wide ? '收窄面板' : '加宽面板'}
            >
              {wide ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Drawer Body */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3.5 text-xs">
        {/* Common Meta */}
        <section className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">步骤名称 *</label>
              <input
                value={node.name}
                onChange={(e) => mutate((d) => { d.name = e.target.value; })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">节点 ID</label>
              <input
                value={node.id}
                disabled={isAnchored}
                onChange={(e) => mutate((d) => { d.id = e.target.value; })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono disabled:bg-slate-100"
              />
            </div>
          </div>
          {!isAnchored && (
            <label className="inline-flex items-center gap-2 text-slate-600">
              <input
                type="checkbox"
                checked={Boolean(node.disabled)}
                onChange={(e) => mutate((d) => { d.disabled = e.target.checked; })}
              />
              禁用此节点（执行与变量推导均自动跳过）
            </label>
          )}
        </section>

        {/* 1. API TRIGGER */}
        {node.type === 'api_trigger' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-slate-900">基本信息</h3>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(buildCurlSnippet(dsl, window.location.origin));
                  setCopiedCurl(true);
                  setTimeout(() => setCopiedCurl(false), 1800);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
              >
                <Copy className="h-3 w-3" />
                {copiedCurl ? '已复制 cURL' : '一键复制 cURL'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block font-medium text-slate-700">HTTP Method *</label>
                <select
                  value={node.config.method}
                  onChange={(e) =>
                    mutate((d) => {
                      if (d.type === 'api_trigger') d.config.method = e.target.value as typeof d.config.method;
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                >
                  {(['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="mb-1 block font-medium text-slate-700">请求路径 *（支持 {'{param}'} 自动同步）</label>
                <input
                  value={node.config.path}
                  onChange={(e) => syncApiPathParams(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-medium text-slate-700">安全认证</label>
              <select
                value={node.config.auth.type}
                onChange={(e) =>
                  mutate((d) => {
                    if (d.type === 'api_trigger') {
                      d.config.auth.type = e.target.value as 'oauth2' | 'none';
                    }
                  })
                }
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
              >
                <option value="oauth2">OAuth 2.0 Bearer (oauth2)</option>
                <option value="none">公开匿名访问 (none)</option>
              </select>
            </div>

            {/* Parameters Table */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h4 className="font-semibold text-slate-900">请求参数（path / query / header）</h4>
                <button
                  type="button"
                  onClick={() =>
                    mutate((d) => {
                      if (d.type !== 'api_trigger') return;
                      d.config.parameters.push({
                        name: `param${d.config.parameters.length + 1}`,
                        in: 'query',
                        dataType: 'string',
                        required: false,
                        description: '',
                      });
                    })
                  }
                  className="inline-flex items-center gap-1 rounded bg-[#2563eb] px-2.5 py-1 text-[11px] font-medium text-white"
                >
                  <Plus className="h-3 w-3" />
                  新建
                </button>
              </div>
              <div className="space-y-1.5">
                {node.config.parameters.map((p, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-1.5 rounded-lg border border-slate-200 p-1.5">
                    <input
                      value={p.name}
                      disabled={p.in === 'path'}
                      onChange={(e) =>
                        mutate((d) => {
                          if (d.type === 'api_trigger') d.config.parameters[idx].name = e.target.value;
                        })
                      }
                      className="col-span-4 rounded border border-slate-200 px-1.5 py-1 font-mono text-[11px] disabled:bg-slate-50"
                    />
                    <select
                      value={p.in}
                      disabled={p.in === 'path'}
                      onChange={(e) =>
                        mutate((d) => {
                          if (d.type === 'api_trigger') d.config.parameters[idx].in = e.target.value as ApiParamDef['in'];
                        })
                      }
                      className="col-span-3 rounded border border-slate-200 px-1 py-1 text-[11px]"
                    >
                      <option value="path">path</option>
                      <option value="query">query</option>
                      <option value="header">header</option>
                    </select>
                    <select
                      value={p.dataType}
                      onChange={(e) =>
                        mutate((d) => {
                          if (d.type === 'api_trigger') d.config.parameters[idx].dataType = e.target.value as ApiParamDef['dataType'];
                        })
                      }
                      className="col-span-3 rounded border border-slate-200 px-1 py-1 text-[11px]"
                    >
                      <option value="string">string</option>
                      <option value="integer">integer</option>
                      <option value="number">number</option>
                      <option value="boolean">boolean</option>
                    </select>
                    <div className="col-span-2 flex items-center justify-end gap-1">
                      <input
                        type="checkbox"
                        checked={p.required}
                        title="必填"
                        onChange={(e) =>
                          mutate((d) => {
                            if (d.type === 'api_trigger') d.config.parameters[idx].required = e.target.checked;
                          })
                        }
                      />
                      {p.in !== 'path' && (
                        <button
                          type="button"
                          onClick={() =>
                            mutate((d) => {
                              if (d.type === 'api_trigger') d.config.parameters.splice(idx, 1);
                            })
                          }
                          className="text-slate-400 hover:text-red-500"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Body Schema */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <h4 className="font-semibold text-slate-900">请求体 Body Schema</h4>
                <button
                  type="button"
                  onClick={() => {
                    setSampleTarget('trigger_body');
                    setSampleModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2563eb] hover:underline"
                >
                  <Sparkles className="h-3 w-3" />
                  根据样例 JSON 生成模型
                </button>
              </div>
              <LightCodeBlock
                title="Body DataSchemaNode"
                language="JSON"
                code={JSON.stringify(node.config.body.schema ?? { type: 'object', properties: {} }, null, 2)}
                maxHeightClass="max-h-44"
              />
            </div>
          </section>
        )}

        {/* 2. CRON TRIGGER */}
        {node.type === 'cron_trigger' && (
          <section className="space-y-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Cron 表达式 (5/6 位) *</label>
              <div className="flex gap-2">
                <input
                  value={node.config.cronExpression}
                  onChange={(e) =>
                    mutate((d) => {
                      if (d.type === 'cron_trigger') d.config.cronExpression = e.target.value;
                    })
                  }
                  className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                />
                <button
                  type="button"
                  onClick={() => previewCron(node.config.cronExpression)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                >
                  预览未来 5 次
                </button>
              </div>
              {cronPreview.length > 0 && (
                <div className="mt-2 rounded-lg bg-slate-50 p-2 font-mono text-[11px] text-slate-600">
                  {cronPreview.map((t) => (
                    <div key={t}>{new Date(t).toLocaleString('zh-CN', { hour12: false })}</div>
                  ))}
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-medium text-slate-700">时区</label>
                <input
                  value={node.config.timeZone}
                  onChange={(e) =>
                    mutate((d) => {
                      if (d.type === 'cron_trigger') d.config.timeZone = e.target.value;
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">并发策略</label>
                <select
                  value={node.config.concurrencyPolicy}
                  onChange={(e) =>
                    mutate((d) => {
                      if (d.type === 'cron_trigger') d.config.concurrencyPolicy = e.target.value as typeof d.config.concurrencyPolicy;
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                >
                  <option value="skip">skip（跳过重叠）</option>
                  <option value="queue">queue（排队执行）</option>
                  <option value="parallel">parallel（允许并发）</option>
                </select>
              </div>
            </div>
          </section>
        )}

        {/* 3. API RESPONSE */}
        {node.type === 'api_response' && (
          <section className="space-y-4">
            <ParamMappingEditor
              scriptModules={scriptModules}
              jsPackages={jsPackages}
              label="HTTP 状态码 (statusCode)"
              value={node.config.statusCode}
              onChange={(v) =>
                mutate((d) => {
                  if (d.type === 'api_response') d.config.statusCode = v;
                })
              }
              variables={variables}
            />
            <div>
              <label className="mb-1 block font-medium text-slate-700">Content-Type</label>
              <input
                value={node.config.contentType}
                onChange={(e) =>
                  mutate((d) => {
                    if (d.type === 'api_response') d.config.contentType = e.target.value;
                  })
                }
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
              />
            </div>
            <ParamMappingEditor
              scriptModules={scriptModules}
              jsPackages={jsPackages}
              label="响应体映射 (body)"
              value={node.config.body ?? { sourceType: 'object', properties: {} }}
              onChange={(v) =>
                mutate((d) => {
                  if (d.type === 'api_response') d.config.body = v;
                })
              }
              variables={variables}
            />
          </section>
        )}

        {/* 4. VAR DECLARE */}
        {node.type === 'var_declare' && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-slate-900">批量声明变量 ({node.config.items.length})</h3>
              <button
                type="button"
                onClick={() =>
                  mutate((d) => {
                    if (d.type === 'var_declare') {
                      d.config.items.push({
                        varName: `var_${d.config.items.length + 1}`,
                        dataType: 'string',
                        initialValue: { sourceType: 'const', value: '' },
                      });
                    }
                  })
                }
                className="inline-flex items-center gap-1 rounded bg-[#2563eb] px-2.5 py-1 text-[11px] font-medium text-white"
              >
                <Plus className="h-3 w-3" />
                加变量
              </button>
            </div>
            {node.config.items.map((item, idx) => (
              <div key={idx} className="space-y-2 rounded-xl border border-slate-200 p-3">
                <div className="flex items-center gap-2">
                  <input
                    value={item.varName}
                    onChange={(e) =>
                      mutate((d) => {
                        if (d.type === 'var_declare') d.config.items[idx].varName = e.target.value;
                      })
                    }
                    placeholder="变量名"
                    className="flex-1 rounded border border-slate-200 px-2 py-1 font-mono"
                  />
                  <select
                    value={item.dataType}
                    onChange={(e) =>
                      mutate((d) => {
                        if (d.type === 'var_declare') d.config.items[idx].dataType = e.target.value as typeof item.dataType;
                      })
                    }
                    className="rounded border border-slate-200 px-2 py-1"
                  >
                    {['string', 'integer', 'number', 'boolean', 'object', 'array', 'any'].map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      mutate((d) => {
                        if (d.type === 'var_declare') d.config.items.splice(idx, 1);
                      })
                    }
                    className="text-slate-400 hover:text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <ParamMappingEditor
                  scriptModules={scriptModules}
                  jsPackages={jsPackages}
                  label="初始值"
                  value={item.initialValue}
                  onChange={(v) =>
                    mutate((d) => {
                      if (d.type === 'var_declare') d.config.items[idx].initialValue = v;
                    })
                  }
                  variables={variables}
                  compact
                />
              </div>
            ))}
          </section>
        )}

        {/* 5. VAR ASSIGN */}
        {node.type === 'var_assign' && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-slate-900">批量变量赋值 ({node.config.assignments.length})</h3>
              <button
                type="button"
                onClick={() =>
                  mutate((d) => {
                    if (d.type === 'var_assign') {
                      d.config.assignments.push({ targetPath: '', value: { sourceType: 'const', value: '' } });
                    }
                  })
                }
                className="inline-flex items-center gap-1 rounded bg-[#2563eb] px-2.5 py-1 text-[11px] font-medium text-white"
              >
                <Plus className="h-3 w-3" />
                加赋值行
              </button>
            </div>
            {node.config.assignments.map((a, idx) => (
              <div key={idx} className="space-y-2 rounded-xl border border-slate-200 p-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-slate-400">vars.</span>
                  <input
                    value={a.targetPath}
                    onChange={(e) =>
                      mutate((d) => {
                        if (d.type === 'var_assign') d.config.assignments[idx].targetPath = e.target.value;
                      })
                    }
                    placeholder="目标变量路径，如 ssoUrl"
                    className="flex-1 rounded border border-slate-200 px-2 py-1 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      mutate((d) => {
                        if (d.type === 'var_assign') d.config.assignments.splice(idx, 1);
                      })
                    }
                    className="text-slate-400 hover:text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <ParamMappingEditor
                  scriptModules={scriptModules}
                  jsPackages={jsPackages}
                  label="新值"
                  value={a.value}
                  onChange={(v) =>
                    mutate((d) => {
                      if (d.type === 'var_assign') d.config.assignments[idx].value = v;
                    })
                  }
                  variables={variables}
                  compact
                />
              </div>
            ))}
          </section>
        )}

        {/* 6. CONDITION */}
        {node.type === 'condition' && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-slate-900">条件分支列表</h3>
              <button
                type="button"
                onClick={() =>
                  mutate((d) => {
                    if (d.type !== 'condition') return;
                    const idx = Math.max(0, d.config.branches.length - 1);
                    d.config.branches.splice(idx, 0, {
                      id: `branch_${Date.now().toString().slice(-4)}`,
                      label: `条件分支 ${d.config.branches.length}`,
                      isDefault: false,
                      mode: 'expr',
                      expr: 'true',
                      steps: [],
                    });
                  })
                }
                className="inline-flex items-center gap-1 rounded bg-[#2563eb] px-2.5 py-1 text-[11px] font-medium text-white"
              >
                <Plus className="h-3 w-3" />
                新增分支
              </button>
            </div>
            {node.config.branches.map((b, idx) => (
              <div key={b.id} className="space-y-2 rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between gap-2">
                  <input
                    value={b.label}
                    onChange={(e) =>
                      mutate((d) => {
                        if (d.type === 'condition') d.config.branches[idx].label = e.target.value;
                      })
                    }
                    className="flex-1 rounded border border-slate-200 px-2 py-1 font-medium"
                  />
                  {b.isDefault ? (
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500">默认兜底</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        mutate((d) => {
                          if (d.type === 'condition') d.config.branches.splice(idx, 1);
                        })
                      }
                      className="text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                {!b.isDefault && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <select
                        value={b.mode || 'rules'}
                        onChange={(e) =>
                          mutate((d) => {
                            if (d.type === 'condition') d.config.branches[idx].mode = e.target.value as 'rules' | 'expr';
                          })
                        }
                        className="rounded border border-slate-200 px-2 py-1 text-[11px]"
                      >
                        <option value="rules">可视化规则 (rules)</option>
                        <option value="expr">JS 布尔表达式 (expr)</option>
                      </select>
                    </div>
                    {b.mode === 'expr' ? (
                      <input
                        value={b.expr || ''}
                        onChange={(e) =>
                          mutate((d) => {
                            if (d.type === 'condition') d.config.branches[idx].expr = e.target.value;
                          })
                        }
                        placeholder="例如：Boolean(request.body.userId)"
                        className="w-full rounded-md border border-slate-200 bg-[#f6f8fb] px-2.5 py-1.5 font-mono text-indigo-700 focus:border-[#3b82f6] focus:bg-white focus:outline-none"
                      />
                    ) : (
                      <div className="space-y-2">
                        {(b.rules ?? []).map((r, rIdx) => (
                          <div key={rIdx} className="space-y-1.5 rounded bg-slate-50 p-2">
                            <ParamMappingEditor
                              scriptModules={scriptModules}
                              jsPackages={jsPackages}
                              label="左值"
                              value={r.left}
                              onChange={(v) =>
                                mutate((d) => {
                                  if (d.type === 'condition' && d.config.branches[idx].rules) {
                                    d.config.branches[idx].rules![rIdx].left = v;
                                  }
                                })
                              }
                              variables={variables}
                              compact
                            />
                            <select
                              value={r.operator}
                              onChange={(e) =>
                                mutate((d) => {
                                  if (d.type === 'condition' && d.config.branches[idx].rules) {
                                    d.config.branches[idx].rules![rIdx].operator = e.target.value as typeof r.operator;
                                  }
                                })
                              }
                              className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                            >
                              <option value="is_not_empty">不为空 (is_not_empty)</option>
                              <option value="is_empty">为空 (is_empty)</option>
                              <option value="eq">等于 (eq)</option>
                              <option value="ne">不等于 (ne)</option>
                              <option value="gt">大于 (gt)</option>
                              <option value="gte">大于等于 (gte)</option>
                              <option value="lt">小于 (lt)</option>
                              <option value="lte">小于等于 (lte)</option>
                              <option value="contains">包含 (contains)</option>
                              <option value="starts_with">前缀匹配 (starts_with)</option>
                              <option value="ends_with">后缀匹配 (ends_with)</option>
                              <option value="in">属于 (in)</option>
                            </select>
                            {r.operator !== 'is_empty' && r.operator !== 'is_not_empty' && (
                              <ParamMappingEditor
                                scriptModules={scriptModules}
                                jsPackages={jsPackages}
                                label="右值"
                                value={r.right ?? { sourceType: 'const', value: '' }}
                                onChange={(v) =>
                                  mutate((d) => {
                                    if (d.type === 'condition' && d.config.branches[idx].rules) {
                                      d.config.branches[idx].rules![rIdx].right = v;
                                    }
                                  })
                                }
                                variables={variables}
                                compact
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </section>
        )}

        {/* 8. FOREACH / WHILE / PARALLEL / TRY_CATCH / DB_TX */}
        {node.type === 'foreach' && (
          <section className="space-y-3">
            <ParamMappingEditor
              scriptModules={scriptModules}
              jsPackages={jsPackages}
              label="遍历源数组 (source)"
              value={node.config.source}
              onChange={(v) => mutate((d) => { if (d.type === 'foreach') d.config.source = v; })}
              variables={variables}
            />
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-slate-600">元素别名</label>
                <input
                  value={node.config.itemAlias}
                  onChange={(e) => mutate((d) => { if (d.type === 'foreach') d.config.itemAlias = e.target.value; })}
                  className="w-full rounded border border-slate-200 px-2 py-1 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-600">索引别名</label>
                <input
                  value={node.config.indexAlias}
                  onChange={(e) => mutate((d) => { if (d.type === 'foreach') d.config.indexAlias = e.target.value; })}
                  className="w-full rounded border border-slate-200 px-2 py-1 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-600">最大轮次</label>
                <input
                  type="number"
                  value={node.config.maxIterations}
                  onChange={(e) => mutate((d) => { if (d.type === 'foreach') d.config.maxIterations = Number(e.target.value); })}
                  className="w-full rounded border border-slate-200 px-2 py-1 font-mono"
                />
              </div>
            </div>
          </section>
        )}

        {node.type === 'while' && (
          <section className="space-y-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">循环条件表达式 (conditionExpr)</label>
              <input
                value={node.config.conditionExpr}
                onChange={(e) => mutate((d) => { if (d.type === 'while') d.config.conditionExpr = e.target.value; })}
                className="w-full rounded-md border border-slate-200 bg-[#f6f8fb] px-2.5 py-1.5 font-mono text-indigo-700 focus:border-[#3b82f6] focus:bg-white focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-slate-600">索引别名</label>
                <input
                  value={node.config.indexAlias}
                  onChange={(e) => mutate((d) => { if (d.type === 'while') d.config.indexAlias = e.target.value; })}
                  className="w-full rounded border border-slate-200 px-2 py-1 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-600">最大次数</label>
                <input
                  type="number"
                  value={node.config.maxIterations}
                  onChange={(e) => mutate((d) => { if (d.type === 'while') d.config.maxIterations = Number(e.target.value); })}
                  className="w-full rounded border border-slate-200 px-2 py-1 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-600">触顶行为</label>
                <select
                  value={node.config.onMaxIterations}
                  onChange={(e) => mutate((d) => { if (d.type === 'while') d.config.onMaxIterations = e.target.value as 'fail' | 'break'; })}
                  className="w-full rounded border border-slate-200 px-2 py-1"
                >
                  <option value="break">break</option>
                  <option value="fail">fail</option>
                </select>
              </div>
            </div>
          </section>
        )}

        {node.type === 'parallel' && (
          <section className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-medium text-slate-700">失败策略</label>
                <select
                  value={node.config.failStrategy}
                  onChange={(e) => mutate((d) => { if (d.type === 'parallel') d.config.failStrategy = e.target.value as 'fail_fast' | 'wait_all'; })}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                >
                  <option value="fail_fast">fail_fast（任一失败即取消）</option>
                  <option value="wait_all">wait_all（等待全部完成）</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">最大并发度</label>
                <input
                  type="number"
                  value={node.config.maxConcurrency}
                  onChange={(e) => mutate((d) => { if (d.type === 'parallel') d.config.maxConcurrency = Number(e.target.value); })}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                mutate((d) => {
                  if (d.type === 'parallel') {
                    d.config.branches.push({
                      id: `par_${Date.now().toString().slice(-4)}`,
                      name: `并行支路 ${d.config.branches.length + 1}`,
                      steps: [],
                    });
                  }
                })
              }
              className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              新增并行支路
            </button>
          </section>
        )}

        {node.type === 'try_catch' && (
          <section className="space-y-2">
            <label className="block font-medium text-slate-700">捕获错误码（逗号分隔，留空捕获全部异常）</label>
            <input
              value={node.config.catchErrorCodes.join(', ')}
              onChange={(e) =>
                mutate((d) => {
                  if (d.type === 'try_catch') {
                    d.config.catchErrorCodes = e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean);
                  }
                })
              }
              placeholder="例如：HTTP_UPSTREAM_ERROR, BIZ_TIMEOUT"
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
            />
          </section>
        )}

        {node.type === 'throw_error' && (
          <section className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-medium text-slate-700">错误码 (errorCode)</label>
                <input
                  value={node.config.errorCode}
                  onChange={(e) => mutate((d) => { if (d.type === 'throw_error') d.config.errorCode = e.target.value; })}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">HTTP 状态码</label>
                <input
                  type="number"
                  value={node.config.httpStatusCode}
                  onChange={(e) => mutate((d) => { if (d.type === 'throw_error') d.config.httpStatusCode = Number(e.target.value); })}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                />
              </div>
            </div>
            <ParamMappingEditor
              scriptModules={scriptModules}
              jsPackages={jsPackages}
              label="异常消息 (message)"
              value={node.config.message}
              onChange={(v) => mutate((d) => { if (d.type === 'throw_error') d.config.message = v; })}
              variables={variables}
            />
          </section>
        )}

        {node.type === 'early_return' && (
          <section className="space-y-3">
            {dsl.triggerType === 'api' ? (
              <>
                <ParamMappingEditor
                  scriptModules={scriptModules}
                  jsPackages={jsPackages}
                  label="HTTP 状态码"
                  value={node.config.statusCode ?? { sourceType: 'const', value: 200 }}
                  onChange={(v) => mutate((d) => { if (d.type === 'early_return') d.config.statusCode = v; })}
                  variables={variables}
                />
                <ParamMappingEditor
                  scriptModules={scriptModules}
                  jsPackages={jsPackages}
                  label="提前返回体 (body)"
                  value={node.config.body ?? { sourceType: 'object', properties: {} }}
                  onChange={(v) => mutate((d) => { if (d.type === 'early_return') d.config.body = v; })}
                  variables={variables}
                />
              </>
            ) : (
              <>
                <select
                  value={node.config.status || 'success'}
                  onChange={(e) => mutate((d) => { if (d.type === 'early_return') d.config.status = e.target.value as 'success' | 'failed'; })}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                >
                  <option value="success">success（正常短路结束）</option>
                  <option value="failed">failed（标记失败结束）</option>
                </select>
                <ParamMappingEditor
                  scriptModules={scriptModules}
                  jsPackages={jsPackages}
                  label="退出原因 (reason)"
                  value={node.config.reason ?? { sourceType: 'const', value: '' }}
                  onChange={(v) => mutate((d) => { if (d.type === 'early_return') d.config.reason = v; })}
                  variables={variables}
                />
              </>
            )}
          </section>
        )}

        {/* 9. HTTP REQUEST */}
        {node.type === 'http_request' && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900">HTTP 调用配置</span>
              <button
                type="button"
                onClick={promoteHttpToAction}
                className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-medium text-[#2563eb] hover:bg-blue-100"
              >
                <ArrowUpRight className="h-3 w-3" />
                一键提升为连接动作
              </button>
            </div>
            {promoteNotice && (
              <div className="rounded bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-700">{promoteNotice}</div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-slate-600">复用 HTTP 连接器（可选）</label>
                <select
                  value={node.config.connectionCode || ''}
                  onChange={(e) => mutate((d) => { if (d.type === 'http_request') d.config.connectionCode = e.target.value || null; })}
                  className="w-full rounded border border-slate-200 px-2 py-1.5 font-mono"
                >
                  <option value="">独立直连</option>
                  {connections
                    .filter((c) => c.kind === 'http')
                    .map((c) => (
                      <option key={c.connectionId} value={c.code}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-slate-600">HTTP Method</label>
                <select
                  value={node.config.method}
                  onChange={(e) => mutate((d) => { if (d.type === 'http_request') d.config.method = e.target.value as typeof d.config.method; })}
                  className="w-full rounded border border-slate-200 px-2 py-1.5 font-mono"
                >
                  {['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <ParamMappingEditor
              scriptModules={scriptModules}
              jsPackages={jsPackages}
              label="请求 URL"
              value={node.config.url}
              onChange={(v) => mutate((d) => { if (d.type === 'http_request') d.config.url = v; })}
              variables={variables}
            />
          </section>
        )}

        {/* 10. CONNECTOR INVOKE */}
        {node.type === 'connector_invoke' && (
          <section className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-medium text-slate-700">调用模式</label>
                <select
                  value={node.config.mode}
                  onChange={(e) =>
                    mutate((d) => {
                      if (d.type !== 'connector_invoke') return;
                      if (e.target.value === 'inline_sql') {
                        d.config = {
                          mode: 'inline_sql',
                          connectionCode: d.config.connectionCode,
                          actionKind: 'db_query',
                          resultMode: 'list',
                          sql: 'SELECT 1',
                          inputs: { params: {} },
                        };
                      } else {
                        d.config = {
                          mode: 'action',
                          connectionCode: d.config.connectionCode,
                          actionCode: '',
                          inputs: {},
                        };
                      }
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                >
                  <option value="action">连接器动作 (action)</option>
                  <option value="inline_sql">强制参数化内联 SQL</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">选择连接</label>
                <select
                  value={node.config.connectionCode}
                  onChange={(e) => mutate((d) => { if (d.type === 'connector_invoke') d.config.connectionCode = e.target.value; })}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                >
                  <option value="">请选择...</option>
                  {connections.map((c) => (
                    <option key={c.connectionId} value={c.code}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {node.config.mode === 'action' ? (
              <div>
                <label className="mb-1 block font-medium text-slate-700">选择动作 (actionCode)</label>
                <select
                  value={node.config.actionCode || ''}
                  onChange={(e) =>
                    mutate((d) => {
                      if (d.type === 'connector_invoke' && d.config.mode === 'action') {
                        d.config.actionCode = e.target.value;
                      }
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                >
                  <option value="">请选择动作...</option>
                  {connActions.map((a) => (
                    <option key={a.actionId} value={a.actionCode}>
                      {a.name} ({a.actionCode})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <LightCodeEditor
                  value={node.config.sql || ''}
                  onChange={(nextSql) =>
                    mutate((d) => {
                      if (d.type === 'connector_invoke' && d.config.mode === 'inline_sql') {
                        d.config.sql = nextSql;
                      }
                    })
                  }
                  headerTitle="参数化 SQL（@param 绑定 · SqlSafetyLexer）"
                  language="SQL"
                  rows={6}
                />
              </div>
            )}
          </section>
        )}

        {/* 11. DB TRANSACTION */}
        {node.type === 'db_transaction' && (
          <section className="space-y-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">读写数据库连接</label>
              <select
                value={node.config.connectionCode}
                onChange={(e) => mutate((d) => { if (d.type === 'db_transaction') d.config.connectionCode = e.target.value; })}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
              >
                {connections
                  .filter((c) => c.kind === 'database')
                  .map((c) => (
                    <option key={c.connectionId} value={c.code}>
                      {c.name} ({c.code})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">隔离级别</label>
              <select
                value={node.config.isolationLevel}
                onChange={(e) => mutate((d) => { if (d.type === 'db_transaction') d.config.isolationLevel = e.target.value as typeof d.config.isolationLevel; })}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
              >
                <option value="read_committed">read_committed</option>
                <option value="repeatable_read">repeatable_read</option>
                <option value="serializable">serializable</option>
              </select>
            </div>
          </section>
        )}

        {/* 12. CACHE OP */}
        {node.type === 'cache_op' && (
          <section className="space-y-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">缓存操作</label>
              <select
                value={node.config.operation}
                onChange={(e) => mutate((d) => { if (d.type === 'cache_op') d.config.operation = e.target.value as typeof d.config.operation; })}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
              >
                {['get', 'set', 'del', 'incr', 'expire'].map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
            </div>
            <ParamMappingEditor
              scriptModules={scriptModules}
              jsPackages={jsPackages}
              label="缓存键 (key)"
              value={node.config.key}
              onChange={(v) => mutate((d) => { if (d.type === 'cache_op') d.config.key = v; })}
              variables={variables}
            />
            {node.config.operation === 'set' && (
              <ParamMappingEditor
                scriptModules={scriptModules}
                jsPackages={jsPackages}
                label="写入值 (value)"
                value={node.config.value ?? { sourceType: 'const', value: '' }}
                onChange={(v) => mutate((d) => { if (d.type === 'cache_op') d.config.value = v; })}
                variables={variables}
              />
            )}
          </section>
        )}

        {/* 13. LIST OP & JSON TRANSFORM */}
        {node.type === 'list_op' && (
          <section className="space-y-3">
            <div>
              <label className="mb-1 block font-medium text-slate-700">数组算子</label>
              <select
                value={node.config.operation}
                onChange={(e) => mutate((d) => { if (d.type === 'list_op') d.config.operation = e.target.value as typeof d.config.operation; })}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
              >
                {['filter', 'map', 'distinct', 'concat', 'slice', 'first', 'last', 'count', 'sort'].map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
            </div>
            <ParamMappingEditor
              scriptModules={scriptModules}
              jsPackages={jsPackages}
              label="源数组 (source)"
              value={node.config.source}
              onChange={(v) => mutate((d) => { if (d.type === 'list_op') d.config.source = v; })}
              variables={variables}
            />
            {node.config.operation === 'filter' && (
              <input
                value={node.config.predicateExpr || ''}
                onChange={(e) => mutate((d) => { if (d.type === 'list_op') d.config.predicateExpr = e.target.value; })}
                placeholder="过滤表达式，如 item.amount > 100"
                className="w-full rounded-md border border-slate-200 bg-[#f6f8fb] px-2.5 py-1.5 font-mono text-indigo-700 focus:border-[#3b82f6] focus:bg-white focus:outline-none"
              />
            )}
          </section>
        )}

        {node.type === 'json_transform' && (
          <section className="space-y-3">
            <select
              value={node.config.mode}
              onChange={(e) => mutate((d) => { if (d.type === 'json_transform') d.config.mode = e.target.value as typeof d.config.mode; })}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
            >
              <option value="mapping">结构化映射 (mapping)</option>
              <option value="parse">JSON 反序列化 (parse)</option>
              <option value="stringify">JSON 序列化 (stringify)</option>
            </select>
            {node.config.mode === 'mapping' ? (
              <ParamMappingEditor
                scriptModules={scriptModules}
                jsPackages={jsPackages}
                label="目标映射 (mapping)"
                value={node.config.mapping ?? { sourceType: 'object', properties: {} }}
                onChange={(v) => mutate((d) => { if (d.type === 'json_transform') d.config.mapping = v; })}
                variables={variables}
              />
            ) : (
              <ParamMappingEditor
                scriptModules={scriptModules}
                jsPackages={jsPackages}
                label="输入源 (source)"
                value={node.config.source ?? { sourceType: 'const', value: '' }}
                onChange={(v) => mutate((d) => { if (d.type === 'json_transform') d.config.source = v; })}
                variables={variables}
              />
            )}
          </section>
        )}

        {/* Shared Error Policy */}
        {supportsErrorPolicy && (
          <section className="space-y-2 border-t border-slate-200 pt-4">
            <h4 className="font-semibold text-slate-900">错误策略 (errorPolicy)</h4>
            <div className="flex gap-2">
              {(['fail', 'retry', 'continue'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() =>
                    mutate((d) => {
                      d.errorPolicy = { ...(d.errorPolicy ?? { mode: 'fail' }), mode: m };
                    })
                  }
                  className={`flex-1 rounded-lg border py-1.5 font-mono text-[11px] font-medium ${
                    (node.errorPolicy?.mode ?? 'fail') === m
                      ? 'border-[#2563eb] bg-blue-50 text-[#2563eb]'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            {node.errorPolicy?.mode === 'continue' && (
              <p className="text-[11px] text-amber-700">
                降级放行时下游可读取 <code className="font-mono">steps.{node.id}.error</code>
              </p>
            )}
          </section>
        )}
      </div>

      {/* Sample-to-Schema Modal */}
      {sampleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-lg text-xs">
            <h3 className="text-sm font-semibold text-slate-900">从样例 JSON 自动推断 DataSchemaNode</h3>
            <div className="mt-3">
              <LightCodeEditor
                value={sampleJsonText}
                onChange={setSampleJsonText}
                headerTitle="样例 JSON"
                language="JSON"
                rows={8}
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSampleModalOpen(false)}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={applySampleSchema}
                className="rounded-md bg-[#2563eb] px-3.5 py-1.5 font-medium text-white hover:bg-blue-700"
              >
                推断并写入
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
