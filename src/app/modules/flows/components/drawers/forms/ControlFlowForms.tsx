import { Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { Tabs, TabsList, TabsTrigger } from '@/app/shared/components/ui/tabs';
import type { FlowNode } from '@/app/shared/types/apicenter';
import { ParamMappingEditor } from '../../expression/ParamMappingEditor';
import type { NodeFormBaseProps } from '../nodeFormTypes';

const CONDITION_OPERATOR_OPTIONS = [
  { value: 'is_not_empty', label: '不为空' },
  { value: 'is_empty', label: '为空' },
  { value: 'eq', label: '等于' },
  { value: 'ne', label: '不等于' },
  { value: 'gt', label: '大于' },
  { value: 'gte', label: '大于等于' },
  { value: 'lt', label: '小于' },
  { value: 'lte', label: '小于等于' },
  { value: 'contains', label: '包含' },
  { value: 'starts_with', label: '开头是' },
  { value: 'ends_with', label: '结尾是' },
  { value: 'in', label: '属于列表' },
];

const WHILE_OVERFLOW_OPTIONS = [
  { value: 'break', label: '跳出循环' },
  { value: 'fail', label: '终止报错' },
];

export function ConditionForm({
  node,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'condition' }>>) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-foreground">条件分支</span>
        {!readOnly && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() =>
              mutate((d) => {
                if (d.type !== 'condition') return;
                const idx = Math.max(0, d.config.branches.length - 1);
                d.config.branches.splice(idx, 0, {
                  id: `branch_${Date.now().toString().slice(-4)}`,
                  label: `条件 ${d.config.branches.length}`,
                  isDefault: false,
                  mode: 'expr',
                  expr: 'true',
                  steps: [],
                });
              })
            }
            className="text-primary hover:bg-primary/10 hover:text-primary"
          >
            <Plus className="h-3 w-3" />
            添加分支
          </Button>
        )}
      </div>

      <div className="divide-y divide-border/70">
        {node.config.branches.map((b, idx) => (
          <div key={b.id} className="space-y-2.5 py-3 first:pt-0">
            <div className="flex items-center justify-between gap-2">
              <Input
                size="sm"
                value={b.label}
                onChange={(e) =>
                  mutate((d) => {
                    if (d.type === 'condition') d.config.branches[idx].label = e.target.value;
                  })
                }
                className="min-w-0 flex-1 font-medium"
              />
              {b.isDefault ? (
                <Badge variant="secondary">默认分支</Badge>
              ) : (
                !readOnly && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() =>
                      mutate((d) => {
                        if (d.type === 'condition') d.config.branches.splice(idx, 1);
                      })
                    }
                    className="text-muted-foreground hover:text-destructive"
                    title="删除分支"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )
              )}
            </div>

            {!b.isDefault && (
              <div className="space-y-2">
                <Tabs
                  value={b.mode || 'rules'}
                  onValueChange={(mode) => {
                    if (readOnly) return;
                    mutate((d) => {
                      if (d.type === 'condition') {
                        d.config.branches[idx].mode = mode as 'rules' | 'expr';
                      }
                    });
                  }}
                >
                  <TabsList className="h-7">
                    <TabsTrigger value="rules" className="text-[11px]">
                      规则匹配
                    </TabsTrigger>
                    <TabsTrigger value="expr" className="text-[11px]">
                      表达式
                    </TabsTrigger>
                  </TabsList>
                </Tabs>

                {b.mode === 'expr' ? (
                  <Input
                    value={b.expr || ''}
                    onChange={(e) =>
                      mutate((d) => {
                        if (d.type === 'condition') d.config.branches[idx].expr = e.target.value;
                      })
                    }
                    placeholder="例如：Boolean(request.body.userId)"
                    className="bg-muted/50 font-mono text-indigo-700 focus-visible:bg-card"
                  />
                ) : (
                  <div className="space-y-2">
                    {(b.rules ?? []).map((r, rIdx) => (
                      <div key={rIdx} className="space-y-1.5 rounded-lg bg-muted/60 p-2.5">
                        <ParamMappingEditor
                          scriptModules={scriptModules}
                          jsPackages={jsPackages}
                          label="判断对象"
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
                        <SelectField
                          size="sm"
                          value={r.operator}
                          disabled={readOnly}
                          onValueChange={(next) =>
                            mutate((d) => {
                              if (d.type === 'condition' && d.config.branches[idx].rules) {
                                d.config.branches[idx].rules![rIdx].operator = next as typeof r.operator;
                              }
                            })
                          }
                          options={CONDITION_OPERATOR_OPTIONS}
                        />
                        {r.operator !== 'is_empty' && r.operator !== 'is_not_empty' && (
                          <ParamMappingEditor
                            scriptModules={scriptModules}
                            jsPackages={jsPackages}
                            label="对比值"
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
      </div>
    </section>
  );
}

export function ForeachForm({
  node,
  variables,
  scriptModules,
  jsPackages,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'foreach' }>>) {
  return (
    <section className="space-y-4">
      <ParamMappingEditor
        scriptModules={scriptModules}
        jsPackages={jsPackages}
        label="遍历集合"
        value={node.config.source}
        onChange={(v) =>
          mutate((d) => {
            if (d.type === 'foreach') d.config.source = v;
          })
        }
        variables={variables}
      />
      <div className="grid grid-cols-3 gap-2.5 border-t border-border/70 pt-4">
        <div className="space-y-1.5">
          <Label className="text-[11.5px] text-muted-foreground">元素名</Label>
          <Input
            value={node.config.itemAlias}
            onChange={(e) =>
              mutate((d) => {
                if (d.type === 'foreach') d.config.itemAlias = e.target.value;
              })
            }
            className="font-mono"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-[11.5px] text-muted-foreground">索引名</Label>
          <Input
            value={node.config.indexAlias}
            onChange={(e) =>
              mutate((d) => {
                if (d.type === 'foreach') d.config.indexAlias = e.target.value;
              })
            }
            className="font-mono"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-[11.5px] text-muted-foreground">最大轮次</Label>
          <Input
            type="number"
            value={node.config.maxIterations}
            onChange={(e) =>
              mutate((d) => {
                if (d.type === 'foreach') d.config.maxIterations = Number(e.target.value);
              })
            }
            className="font-mono tabular-nums"
          />
        </div>
      </div>
    </section>
  );
}

export function WhileForm({
  node,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'while' }>>) {
  return (
    <section className="space-y-4">
      <div className="space-y-1.5">
        <Label className="text-[11.5px] text-muted-foreground">继续循环条件</Label>
        <Input
          value={node.config.conditionExpr}
          onChange={(e) =>
            mutate((d) => {
              if (d.type === 'while') d.config.conditionExpr = e.target.value;
            })
          }
          className="bg-muted/50 font-mono text-indigo-700 focus-visible:bg-card"
        />
      </div>
      <div className="grid grid-cols-3 gap-2.5 border-t border-border/70 pt-4">
        <div className="space-y-1.5">
          <Label className="text-[11.5px] text-muted-foreground">索引名</Label>
          <Input
            value={node.config.indexAlias}
            onChange={(e) =>
              mutate((d) => {
                if (d.type === 'while') d.config.indexAlias = e.target.value;
              })
            }
            className="font-mono"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-[11.5px] text-muted-foreground">最大次数</Label>
          <Input
            type="number"
            value={node.config.maxIterations}
            onChange={(e) =>
              mutate((d) => {
                if (d.type === 'while') d.config.maxIterations = Number(e.target.value);
              })
            }
            className="font-mono tabular-nums"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-[11.5px] text-muted-foreground">超限处理</Label>
          <SelectField
            value={node.config.onMaxIterations ?? 'break'}
            disabled={readOnly}
            onValueChange={(next) =>
              mutate((d) => {
                if (d.type === 'while') {
                  d.config.onMaxIterations = next as 'fail' | 'break';
                }
              })
            }
            options={WHILE_OVERFLOW_OPTIONS}
          />
        </div>
      </div>
    </section>
  );
}

export function ParallelForm({
  node,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'parallel' }>>) {
  return (
    <section className="space-y-4">
      <div className="space-y-1.5">
        <Label className="text-[11.5px] text-muted-foreground">异常策略</Label>
        <Tabs
          value={node.config.failStrategy}
          onValueChange={(val) => {
            if (readOnly) return;
            mutate((d) => {
              if (d.type === 'parallel') {
                d.config.failStrategy = val as typeof d.config.failStrategy;
              }
            });
          }}
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="fail_fast">任一失败即终止</TabsTrigger>
            <TabsTrigger value="wait_all">等待全部结束</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <div className="space-y-1.5">
        <Label className="text-[11.5px] text-muted-foreground">最大并发数</Label>
        <Input
          type="number"
          value={node.config.maxConcurrency}
          onChange={(e) =>
            mutate((d) => {
              if (d.type === 'parallel') d.config.maxConcurrency = Number(e.target.value);
            })
          }
          className="font-mono tabular-nums"
        />
      </div>
      {!readOnly && (
        <Button
          type="button"
          variant="outline"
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
        >
          <Plus className="h-3.5 w-3.5" />
          添加并行支路
        </Button>
      )}
    </section>
  );
}

export function TryCatchForm({
  node,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'try_catch' }>>) {
  return (
    <section className="space-y-2">
      <Label className="text-[11.5px] text-muted-foreground">
        捕获错误码（逗号分隔，留空捕获全部异常）
      </Label>
      <Input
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
        className="font-mono"
      />
    </section>
  );
}

export function ThrowErrorForm({
  node,
  variables,
  scriptModules,
  jsPackages,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'throw_error' }>>) {
  return (
    <section className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-[11.5px] text-muted-foreground">错误码</Label>
          <Input
            value={node.config.errorCode}
            onChange={(e) =>
              mutate((d) => {
                if (d.type === 'throw_error') d.config.errorCode = e.target.value;
              })
            }
            className="font-mono"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-[11.5px] text-muted-foreground">HTTP 状态码</Label>
          <Input
            type="number"
            value={node.config.httpStatusCode}
            onChange={(e) =>
              mutate((d) => {
                if (d.type === 'throw_error') {
                  d.config.httpStatusCode = Number(e.target.value);
                }
              })
            }
            className="font-mono tabular-nums"
          />
        </div>
      </div>
      <ParamMappingEditor
        scriptModules={scriptModules}
        jsPackages={jsPackages}
        label="错误提示信息"
        value={node.config.message}
        onChange={(v) =>
          mutate((d) => {
            if (d.type === 'throw_error') d.config.message = v;
          })
        }
        variables={variables}
      />
    </section>
  );
}

export function EarlyReturnForm({
  dsl,
  node,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'early_return' }>>) {
  return (
    <section className="space-y-4">
      {dsl.triggerType === 'api' ? (
        <>
          <ParamMappingEditor
            scriptModules={scriptModules}
            jsPackages={jsPackages}
            label="HTTP 状态码"
            value={node.config.statusCode ?? { sourceType: 'const', value: 200 }}
            onChange={(v) =>
              mutate((d) => {
                if (d.type === 'early_return') d.config.statusCode = v;
              })
            }
            variables={variables}
          />
          <ParamMappingEditor
            scriptModules={scriptModules}
            jsPackages={jsPackages}
            label="返回内容"
            value={node.config.body ?? { sourceType: 'object', properties: {} }}
            onChange={(v) =>
              mutate((d) => {
                if (d.type === 'early_return') d.config.body = v;
              })
            }
            variables={variables}
          />
        </>
      ) : (
        <>
          <div className="space-y-1.5">
            <Label className="text-[11.5px] text-muted-foreground">结束状态</Label>
            <Tabs
              value={node.config.status || 'success'}
              onValueChange={(val) => {
                if (readOnly) return;
                mutate((d) => {
                  if (d.type === 'early_return') d.config.status = val as 'success' | 'failed';
                });
              }}
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="success">正常结束</TabsTrigger>
                <TabsTrigger value="failed">标记失败</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          <ParamMappingEditor
            scriptModules={scriptModules}
            jsPackages={jsPackages}
            label="原因说明"
            value={node.config.reason ?? { sourceType: 'const', value: '' }}
            onChange={(v) =>
              mutate((d) => {
                if (d.type === 'early_return') d.config.reason = v;
              })
            }
            variables={variables}
          />
        </>
      )}
    </section>
  );
}
