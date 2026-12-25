import { useState } from 'react';
import { Plus, Sparkles, Trash2 } from 'lucide-react';
import { LightCodeEditor } from '@/app/shared/editor';
import {
  BODY_CONTENT_TYPES,
  SchemaTreeTable,
  dataSchemaToFieldTree,
  fieldTreeToDataSchema,
  inferFieldTreeFromJson,
  type ApiSchemaField,
} from '@/app/shared/components/schema/SchemaTreeTable';
import { Button } from '@/app/shared/components/ui/button';
import { Checkbox } from '@/app/shared/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/shared/components/ui/dialog';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { SelectField } from '@/app/shared/components/ui/select-field';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/app/shared/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/app/shared/components/ui/tabs';
import type { ApiParamDef, ApiTriggerConfig, FlowNode } from '@/app/shared/types/apicenter';
import { ParamMappingEditor } from '../../expression/ParamMappingEditor';
import type { NodeFormBaseProps } from '../nodeFormTypes';

const HTTP_METHOD_OPTIONS = (['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const).map((m) => ({
  value: m,
  label: m,
}));

const API_PARAM_IN_OPTIONS = [
  { value: 'path', label: 'path' },
  { value: 'query', label: 'query' },
  { value: 'header', label: 'header' },
];

const API_PARAM_TYPE_OPTIONS = [
  { value: 'string', label: 'string' },
  { value: 'integer', label: 'integer' },
  { value: 'number', label: 'number' },
  { value: 'boolean', label: 'boolean' },
];

const CRON_CONCURRENCY_OPTIONS = [
  { value: 'skip', label: '跳过本次' },
  { value: 'queue', label: '排队等待' },
  { value: 'parallel', label: '允许并行' },
];

const API_BODY_MODE_OPTIONS: Array<{ value: ApiTriggerConfig['body']['mode']; label: string }> = [
  { value: 'none', label: '无' },
  { value: 'form-data', label: 'form-data' },
  { value: 'x-www-form-urlencoded', label: 'x-www-form-urlencoded' },
  { value: 'raw', label: 'raw' },
  { value: 'binary', label: 'binary' },
];

export function ApiTriggerForm({
  node,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'api_trigger' }>>) {
  const [sampleModalOpen, setSampleModalOpen] = useState(false);
  const [sampleJsonText, setSampleJsonText] = useState(
    '{\n  "userId": "U10086",\n  "role": "analyst"\n}',
  );
  const [sampleError, setSampleError] = useState<string | null>(null);
  const [bodyFieldTree, setBodyFieldTree] = useState<ApiSchemaField>(() =>
    dataSchemaToFieldTree(node.config.body.schema, 'RequestBody'),
  );

  const handleBodySchemaChange = (nextTree: ApiSchemaField) => {
    setBodyFieldTree(nextTree);
    mutate((draft) => {
      if (draft.type === 'api_trigger') {
        draft.config.body.schema = fieldTreeToDataSchema(nextTree);
      }
    });
  };

  const handleBodyModeChange = (nextMode: ApiTriggerConfig['body']['mode']) => {
    mutate((draft) => {
      if (draft.type !== 'api_trigger') return;
      draft.config.body.mode = nextMode;
      if (nextMode === 'raw' && !draft.config.body.contentType) {
        draft.config.body.contentType = 'application/json';
      } else if (nextMode === 'form-data') {
        draft.config.body.contentType = 'multipart/form-data';
      } else if (nextMode === 'x-www-form-urlencoded') {
        draft.config.body.contentType = 'application/x-www-form-urlencoded';
      } else if (nextMode === 'binary') {
        draft.config.body.contentType = 'application/octet-stream';
      }
      if (
        (nextMode === 'raw' || nextMode === 'form-data' || nextMode === 'x-www-form-urlencoded') &&
        !draft.config.body.schema
      ) {
        draft.config.body.schema = fieldTreeToDataSchema(bodyFieldTree);
      }
    });
  };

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

  const applySampleSchema = () => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(sampleJsonText);
    } catch {
      setSampleError('JSON 格式无效，请检查后重试');
      return;
    }
    if (!parsed || typeof parsed !== 'object') {
      setSampleError('JSON 样例根节点须为对象或数组');
      return;
    }
    const nextTree = inferFieldTreeFromJson(parsed, 'RequestBody');
    setBodyFieldTree(nextTree);
    mutate((draft) => {
      if (draft.type !== 'api_trigger') return;
      if (draft.config.body.mode === 'none' || draft.config.body.mode === 'binary') {
        draft.config.body.mode = 'raw';
        draft.config.body.contentType = 'application/json';
      }
      draft.config.body.schema = fieldTreeToDataSchema(nextTree);
    });
    setSampleError(null);
    setSampleModalOpen(false);
  };

  return (
    <>
      <section className="space-y-3">
        <div className="flex items-center gap-3">
          <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">接口地址</Label>
          <div className="flex min-w-0 flex-1 overflow-hidden rounded-md border border-border bg-card focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20">
            <SelectField
              value={node.config.method}
              disabled={readOnly}
              onValueChange={(next) =>
                mutate((d) => {
                  if (d.type === 'api_trigger') {
                    d.config.method = next as typeof d.config.method;
                  }
                })
              }
              options={HTTP_METHOD_OPTIONS}
              ariaLabel="HTTP 方法"
              className="w-[86px] shrink-0 rounded-none border-0 border-r border-border bg-muted/60 font-mono font-semibold text-primary focus-visible:ring-0"
            />
            <Input
              value={node.config.path}
              onChange={(e) => syncApiPathParams(e.target.value)}
              placeholder="/v1/orders/{orderId}"
              className="min-w-0 flex-1 rounded-none border-0 bg-transparent font-mono shadow-none focus-visible:ring-0"
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">响应模式</Label>
          <div className="min-w-0 flex-1">
            <Tabs
              value={node.config.responseMode ?? 'standard'}
              onValueChange={(val) => {
                if (readOnly) return;
                mutate((d) => {
                  if (d.type !== 'api_trigger') return;
                  d.config.responseMode = val as 'standard' | 'sse';
                  if (val === 'sse' && !d.config.sse) {
                    d.config.sse = {
                      heartbeatIntervalMs: 15000,
                      maxDurationMs: 300000,
                      idleTimeoutMs: 60000,
                      maxEvents: 5000,
                    };
                  }
                  if (val === 'standard') {
                    delete d.config.sse;
                  }
                });
              }}
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="standard">标准响应</TabsTrigger>
                <TabsTrigger value="sse">SSE 流式响应</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </div>

        {(node.config.responseMode ?? 'standard') === 'sse' && (
          <div className="grid grid-cols-2 gap-2.5 rounded-md border border-border/70 bg-muted/30 p-3">
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">心跳间隔 (ms)</Label>
              <Input
                type="number"
                value={node.config.sse?.heartbeatIntervalMs ?? 15000}
                disabled={readOnly}
                onChange={(e) =>
                  mutate((d) => {
                    if (d.type === 'api_trigger') {
                      d.config.sse = { ...d.config.sse, heartbeatIntervalMs: Number(e.target.value) };
                    }
                  })
                }
                className="font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">最大时长 (ms)</Label>
              <Input
                type="number"
                value={node.config.sse?.maxDurationMs ?? 300000}
                disabled={readOnly}
                onChange={(e) =>
                  mutate((d) => {
                    if (d.type === 'api_trigger') {
                      d.config.sse = { ...d.config.sse, maxDurationMs: Number(e.target.value) };
                    }
                  })
                }
                className="font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">空闲超时 (ms)</Label>
              <Input
                type="number"
                value={node.config.sse?.idleTimeoutMs ?? 60000}
                disabled={readOnly}
                onChange={(e) =>
                  mutate((d) => {
                    if (d.type === 'api_trigger') {
                      d.config.sse = { ...d.config.sse, idleTimeoutMs: Number(e.target.value) };
                    }
                  })
                }
                className="font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">最大事件数</Label>
              <Input
                type="number"
                value={node.config.sse?.maxEvents ?? 5000}
                disabled={readOnly}
                onChange={(e) =>
                  mutate((d) => {
                    if (d.type === 'api_trigger') {
                      d.config.sse = { ...d.config.sse, maxEvents: Number(e.target.value) };
                    }
                  })
                }
                className="font-mono"
              />
            </div>
          </div>
        )}

        <div className="flex items-center gap-3">
          <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">访问鉴权</Label>
          <div className="min-w-0 flex-1">
            <Tabs
              value={node.config.auth.type}
              onValueChange={(val) => {
                if (readOnly) return;
                mutate((d) => {
                  if (d.type === 'api_trigger') {
                    d.config.auth.type = val as typeof d.config.auth.type;
                  }
                });
              }}
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="oauth2">OAuth 2.0 鉴权</TabsTrigger>
                <TabsTrigger value="none">公开访问</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </div>
      </section>

      <section className="space-y-2.5 border-t border-border/70 pt-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-foreground">
            请求参数 ({node.config.parameters.length})
          </span>
          {!readOnly && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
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
              className="text-primary hover:bg-primary/10 hover:text-primary"
            >
              <Plus className="h-3 w-3" />
              添加参数
            </Button>
          )}
        </div>

        {node.config.parameters.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-4 text-center text-[11.5px] text-muted-foreground">
            暂无请求参数
          </div>
        ) : (
          <div className="overflow-hidden rounded-md border border-border bg-card">
            <Table>
              <TableHeader className="bg-muted/60">
                <TableRow>
                  <TableHead className="h-7 px-2 text-[11px] text-muted-foreground">参数名称</TableHead>
                  <TableHead className="h-7 w-20 px-1.5 text-[11px] text-muted-foreground">位置</TableHead>
                  <TableHead className="h-7 w-22 px-1.5 text-[11px] text-muted-foreground">类型</TableHead>
                  <TableHead className="h-7 w-11 px-1.5 text-center text-[11px] text-muted-foreground">必填</TableHead>
                  {!readOnly && (
                    <TableHead className="h-7 w-11 px-1.5 text-center text-[11px] text-muted-foreground">
                      操作
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {node.config.parameters.map((p, idx) => (
                  <TableRow key={idx}>
                    <TableCell className="px-2 py-1.5">
                      <Input
                        size="sm"
                        value={p.name}
                        disabled={readOnly || p.in === 'path'}
                        onChange={(e) =>
                          mutate((d) => {
                            if (d.type === 'api_trigger') {
                              d.config.parameters[idx].name = e.target.value;
                            }
                          })
                        }
                        placeholder="参数名"
                        className="font-mono"
                      />
                    </TableCell>
                    <TableCell className="px-1.5 py-1.5">
                      <SelectField
                        size="sm"
                        value={p.in}
                        disabled={readOnly || p.in === 'path'}
                        onValueChange={(next) =>
                          mutate((d) => {
                            if (d.type === 'api_trigger') {
                              d.config.parameters[idx].in = next as ApiParamDef['in'];
                            }
                          })
                        }
                        options={API_PARAM_IN_OPTIONS}
                        ariaLabel="参数位置"
                      />
                    </TableCell>
                    <TableCell className="px-1.5 py-1.5">
                      <SelectField
                        size="sm"
                        value={p.dataType}
                        disabled={readOnly}
                        onValueChange={(next) =>
                          mutate((d) => {
                            if (d.type === 'api_trigger') {
                              d.config.parameters[idx].dataType = next as ApiParamDef['dataType'];
                            }
                          })
                        }
                        options={API_PARAM_TYPE_OPTIONS}
                        ariaLabel="参数类型"
                      />
                    </TableCell>
                    <TableCell className="px-1.5 py-1.5 text-center">
                      <div className="flex justify-center">
                        <Checkbox
                          checked={p.required}
                          disabled={readOnly}
                          aria-label="是否必填"
                          onCheckedChange={(checked) =>
                            mutate((d) => {
                              if (d.type === 'api_trigger') {
                                d.config.parameters[idx].required = Boolean(checked);
                              }
                            })
                          }
                        />
                      </div>
                    </TableCell>
                    {!readOnly && (
                      <TableCell className="px-1.5 py-1.5 text-center">
                        {p.in !== 'path' ? (
                          <div className="flex justify-center">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              onClick={() =>
                                mutate((d) => {
                                  if (d.type === 'api_trigger') d.config.parameters.splice(idx, 1);
                                })
                              }
                              className="text-muted-foreground hover:text-destructive"
                              title="删除"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-muted-foreground/50">-</span>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section className="space-y-2.5 border-t border-border/70 pt-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-foreground">请求体（body）</span>
          {!readOnly && node.config.body.mode !== 'binary' && (
            <Button
              type="button"
              variant="link"
              size="xs"
              onClick={() => setSampleModalOpen(true)}
              className="h-auto px-0 text-[11px]"
            >
              <Sparkles className="h-3 w-3" />
              根据样例生成模型
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
          {API_BODY_MODE_OPTIONS.map((opt) => (
            <label
              key={opt.value}
              className={`inline-flex items-center gap-1.5 text-xs text-foreground ${readOnly ? 'cursor-default opacity-80' : 'cursor-pointer'}`}
            >
              <input
                type="radio"
                name="api-trigger-body-mode"
                checked={node.config.body.mode === opt.value}
                disabled={readOnly}
                onChange={() => handleBodyModeChange(opt.value)}
                className="h-3.5 w-3.5 accent-primary"
              />
              <span>{opt.label}</span>
            </label>
          ))}
          {node.config.body.mode === 'raw' && (
            <SelectField
              size="sm"
              value={node.config.body.contentType ?? 'application/json'}
              disabled={readOnly}
              onValueChange={(next) =>
                mutate((d) => {
                  if (d.type === 'api_trigger') d.config.body.contentType = next;
                })
              }
              options={BODY_CONTENT_TYPES}
              ariaLabel="Body 内容类型"
              className="w-[172px]"
            />
          )}
        </div>

        {node.config.body.mode === 'none' ? (
          <div className="rounded-lg border border-dashed border-border py-4 text-center text-[11.5px] text-muted-foreground">
            未启用请求体，切换为 raw / form-data 等类型后可配置结构并供下游节点引用
          </div>
        ) : node.config.body.mode === 'binary' ? (
          <div className="rounded-lg border border-dashed border-border py-4 text-center text-[11.5px] text-muted-foreground">
            二进制流请求体（application/octet-stream），无需定义结构化字段
          </div>
        ) : (
          <SchemaTreeTable
            root={bodyFieldTree}
            showRequired
            readOnly={readOnly}
            compact
            onChange={handleBodySchemaChange}
          />
        )}
      </section>

      <Dialog
        open={sampleModalOpen}
        onOpenChange={(open) => {
          setSampleModalOpen(open);
          if (!open) setSampleError(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>从样例 JSON 生成结构</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5 px-5 py-4">
            <LightCodeEditor
              value={sampleJsonText}
              onChange={(v) => {
                setSampleJsonText(v);
                if (sampleError) setSampleError(null);
              }}
              headerTitle="样例 JSON"
              language="JSON"
              rows={8}
            />
            {sampleError && <p className="text-[11px] text-destructive">{sampleError}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSampleModalOpen(false)}>
              取消
            </Button>
            <Button type="button" onClick={applySampleSchema}>
              生成并写入
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function CronTriggerForm({
  node,
  readOnly,
  mutate,
  cronPreview,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'cron_trigger' }>> & {
  cronPreview: string[];
}) {
  return (
    <section className="space-y-3.5">
      <div className="space-y-2">
        <div className="flex items-center gap-3">
          <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">执行周期</Label>
          <div className="min-w-0 flex-1">
            <Input
              value={node.config.cronExpression}
              onChange={(e) =>
                mutate((d) => {
                  if (d.type === 'cron_trigger') d.config.cronExpression = e.target.value;
                })
              }
              placeholder="*/15 * * * *"
              className="font-mono"
            />
          </div>
        </div>
        {cronPreview.length > 0 && (
          <div className="space-y-1 rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-[11px] text-muted-foreground tabular-nums">
            <div className="text-[10.5px] font-sans font-medium text-muted-foreground">
              最近触发时间预览
            </div>
            {cronPreview.map((t) => (
              <div key={t} className="text-foreground">
                {new Date(t).toLocaleString('zh-CN', { hour12: false })}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3">
        <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">时区</Label>
        <div className="min-w-0 flex-1">
          <Input
            value={node.config.timeZone}
            onChange={(e) =>
              mutate((d) => {
                if (d.type === 'cron_trigger') d.config.timeZone = e.target.value;
              })
            }
            className="font-mono"
          />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">重叠触发策略</Label>
        <div className="min-w-0 flex-1">
          <SelectField
            value={node.config.concurrencyPolicy}
            disabled={readOnly}
            onValueChange={(next) =>
              mutate((d) => {
                if (d.type === 'cron_trigger') {
                  d.config.concurrencyPolicy = next as typeof d.config.concurrencyPolicy;
                }
              })
            }
            options={CRON_CONCURRENCY_OPTIONS}
          />
        </div>
      </div>
    </section>
  );
}

export function ApiResponseForm({
  node,
  variables,
  scriptModules,
  jsPackages,
  mutate,
  isSseMode = false,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'api_response' }>> & { isSseMode?: boolean }) {
  return (
    <section className="space-y-3.5">
      {isSseMode && (
        <div className="rounded-md border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-[11.5px] text-indigo-700">
          当前编排为 SSE 流式模式：已开流后，此节点配置将作为可选的结束帧（<code className="font-mono">event: done</code>）发出，不支持 binary。
        </div>
      )}
      <ParamMappingEditor
        scriptModules={scriptModules}
        jsPackages={jsPackages}
        label="HTTP 状态码"
        layout="horizontal"
        expectedType="integer"
        value={node.config.statusCode}
        onChange={(v) =>
          mutate((d) => {
            if (d.type === 'api_response') d.config.statusCode = v;
          })
        }
        variables={variables}
        compact
      />
      <div className="flex items-center gap-3">
        <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">内容类型</Label>
        <div className="min-w-0 flex-1">
          <Input
            value={node.config.contentType}
            onChange={(e) =>
              mutate((d) => {
                if (d.type === 'api_response') d.config.contentType = e.target.value;
              })
            }
            className="font-mono"
          />
        </div>
      </div>
      <div className="border-t border-border/70 pt-3.5">
        <ParamMappingEditor
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          label="返回内容"
          layout="horizontal"
          value={node.config.body ?? { sourceType: 'object', properties: {} }}
          onChange={(v) =>
            mutate((d) => {
              if (d.type === 'api_response') d.config.body = v;
            })
          }
          variables={variables}
        />
      </div>
    </section>
  );
}
