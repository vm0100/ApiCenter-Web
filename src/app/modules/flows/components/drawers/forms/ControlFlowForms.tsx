import { Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { Tabs, TabsList, TabsTrigger } from '@/app/shared/components/ui/tabs';
import { recoerceConstSpec, resolveConditionRightExpectedType } from '@/app/shared/lib/flowUtils';
import type { FlowNode } from '@/app/shared/types/apicenter';
import { ParamMappingEditor } from '../../expression/ParamMappingEditor';
import { findVariableTrailByPath } from '../../expression/VariableTreeList';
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

export function ConditionForm({
  node,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'condition' }>>) {
  const getLeftDataType = (left: { sourceType: string; path?: string }) =>
    left.sourceType === 'select' && left.path
      ? findVariableTrailByPath(variables, left.path)?.at(-1)?.dataType
      : undefined;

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
                  mode: 'rules',
                  logic: 'and',
                  rules: [{ left: { sourceType: 'const', value: '' }, operator: 'is_not_empty' }],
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
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-muted-foreground">规则条件</span>
                  {!readOnly && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() =>
                        mutate((d) => {
                          if (d.type !== 'condition') return;
                          const target = d.config.branches[idx];
                          target.mode = 'rules';
                          target.rules = [
                            ...(target.rules ?? []),
                            { left: { sourceType: 'const', value: '' }, operator: 'is_not_empty' },
                          ];
                        })
                      }
                      className="h-6 px-1.5 text-[11px] text-primary hover:bg-primary/10 hover:text-primary"
                    >
                      <Plus className="h-3 w-3" />
                      添加规则
                    </Button>
                  )}
                </div>
                {(b.rules ?? []).map((r, rIdx) => (
                  <div key={rIdx} className="flex items-center gap-1.5 rounded-lg bg-muted/60 p-2">
                    <div className="min-w-0 flex-1">
                      <ParamMappingEditor
                        scriptModules={scriptModules}
                        jsPackages={jsPackages}
                        label="判断对象"
                        hideLabel
                        value={r.left}
                        onChange={(v) =>
                          mutate((d) => {
                            if (d.type === 'condition' && d.config.branches[idx].rules) {
                              const rule = d.config.branches[idx].rules![rIdx];
                              rule.left = v;
                              if (
                                rule.operator !== 'is_empty' &&
                                rule.operator !== 'is_not_empty' &&
                                rule.right?.sourceType === 'const'
                              ) {
                                rule.right = recoerceConstSpec(
                                  rule.right,
                                  resolveConditionRightExpectedType(rule.operator, getLeftDataType(v)),
                                );
                              }
                            }
                          })
                        }
                        variables={variables}
                        compact
                      />
                    </div>
                    <div className="w-[96px] shrink-0">
                      <SelectField
                        size="sm"
                        value={r.operator}
                        disabled={readOnly}
                        onValueChange={(next) =>
                          mutate((d) => {
                            if (d.type === 'condition' && d.config.branches[idx].rules) {
                              const rule = d.config.branches[idx].rules![rIdx];
                              rule.operator = next as typeof r.operator;
                              if (next === 'is_empty' || next === 'is_not_empty') {
                                delete rule.right;
                              } else {
                                if (!rule.right) {
                                  rule.right = { sourceType: 'const', value: '' };
                                }
                                if (rule.right.sourceType === 'const') {
                                  rule.right = recoerceConstSpec(
                                    rule.right,
                                    resolveConditionRightExpectedType(next, getLeftDataType(rule.left)),
                                  );
                                }
                              }
                            }
                          })
                        }
                        options={CONDITION_OPERATOR_OPTIONS}
                      />
                    </div>
                    {r.operator !== 'is_empty' && r.operator !== 'is_not_empty' && (() => {
                      const rightExpectedType = resolveConditionRightExpectedType(
                        r.operator,
                        getLeftDataType(r.left),
                      );
                      return (
                        <div className="min-w-0 flex-1">
                          <ParamMappingEditor
                            scriptModules={scriptModules}
                            jsPackages={jsPackages}
                            label="对比值"
                            hideLabel
                            expectedType={rightExpectedType}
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
                        </div>
                      );
                    })()}
                    {!readOnly && (b.rules?.length ?? 0) > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() =>
                          mutate((d) => {
                            if (d.type === 'condition' && d.config.branches[idx].rules) {
                              d.config.branches[idx].rules!.splice(rIdx, 1);
                            }
                          })
                        }
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                        title="删除规则"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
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
        layout="horizontal"
        expectedType="array"
        value={node.config.source}
        onChange={(v) =>
          mutate((d) => {
            if (d.type === 'foreach') d.config.source = v;
          })
        }
        variables={variables}
      />
      <p className="text-[11px] text-muted-foreground">
        循环体内可直接使用 <code className="font-mono">item</code>（当前元素）与{' '}
        <code className="font-mono">index</code>（当前索引）。
      </p>
    </section>
  );
}

export function ParallelForm({
  node,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'parallel' }>>) {
  return (
    <section className="space-y-3.5">
      <div className="flex items-center gap-3">
        <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">最大并发数</Label>
        <div className="min-w-0 flex-1">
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
      </div>
      <div className="space-y-2 border-t border-border/70 pt-3.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-foreground">并行支路</span>
          {!readOnly && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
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
              className="text-primary hover:bg-primary/10 hover:text-primary"
            >
              <Plus className="h-3 w-3" />
              添加支路
            </Button>
          )}
        </div>
        <div className="space-y-2">
          {node.config.branches.map((b, idx) => (
            <div key={b.id} className="flex items-center gap-2">
              <Input
                size="sm"
                value={b.name}
                onChange={(e) =>
                  mutate((d) => {
                    if (d.type === 'parallel') {
                      d.config.branches[idx].name = e.target.value;
                    }
                  })
                }
                placeholder={`并行支路 ${idx + 1}`}
                className="min-w-0 flex-1"
              />
              {!readOnly && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  disabled={node.config.branches.length <= 2}
                  onClick={() =>
                    mutate((d) => {
                      if (d.type === 'parallel' && d.config.branches.length > 2) {
                        d.config.branches.splice(idx, 1);
                      }
                    })
                  }
                  className="text-muted-foreground hover:text-destructive"
                  title={node.config.branches.length <= 2 ? '至少保留 2 条并行支路' : '删除支路'}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function TryCatchForm() {
  return (
    <section className="space-y-2 rounded-lg border border-border/70 bg-muted/40 p-3 text-[11.5px] leading-relaxed text-muted-foreground">
      <p>TRY 区内任一节点发生非系统护栏异常时，将自动进入 CATCH 异常处理分支。</p>
      <p>
        在 CATCH 分支内部可通过顶层上下文 <code className="font-mono text-foreground">error</code> 访问{' '}
        <code className="font-mono">error.code</code>、<code className="font-mono">error.message</code>、
        <code className="font-mono">error.httpStatus</code>、<code className="font-mono">error.nodeName</code> 与{' '}
        <code className="font-mono">error.details</code>。
      </p>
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
    <section className="space-y-3.5">
      <div className="flex items-center gap-3">
        <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">错误码</Label>
        <div className="min-w-0 flex-1">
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
      </div>
      <div className="flex items-center gap-3">
        <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">HTTP 状态码</Label>
        <div className="min-w-0 flex-1">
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
        layout="horizontal"
        expectedType="string"
        value={node.config.message ?? { sourceType: 'const', value: '' }}
        onChange={(v) =>
          mutate((d) => {
            if (d.type === 'throw_error') d.config.message = v;
          })
        }
        variables={variables}
        compact
      />
      <div className="flex items-center gap-3">
        <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">内容类型</Label>
        <div className="min-w-0 flex-1">
          <Input
            value={node.config.contentType ?? 'application/json'}
            onChange={(e) =>
              mutate((d) => {
                if (d.type === 'throw_error') d.config.contentType = e.target.value;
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
          label="异常响应体"
          layout="horizontal"
          value={node.config.body ?? { sourceType: 'object', properties: {} }}
          onChange={(v) =>
            mutate((d) => {
              if (d.type === 'throw_error') d.config.body = v;
            })
          }
          variables={variables}
        />
      </div>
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
    <section className="space-y-3.5">
      {dsl.triggerType === 'api' ? (
        <>
          <ParamMappingEditor
            scriptModules={scriptModules}
            jsPackages={jsPackages}
            label="HTTP 状态码"
            layout="horizontal"
            expectedType="integer"
            value={node.config.statusCode ?? { sourceType: 'const', value: 200 }}
            onChange={(v) =>
              mutate((d) => {
                if (d.type === 'early_return') d.config.statusCode = v;
              })
            }
            variables={variables}
            compact
          />
          <div className="flex items-center gap-3">
            <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">内容类型</Label>
            <div className="min-w-0 flex-1">
              <Input
                value={node.config.contentType ?? 'application/json'}
                onChange={(e) =>
                  mutate((d) => {
                    if (d.type === 'early_return') d.config.contentType = e.target.value;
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
                  if (d.type === 'early_return') d.config.body = v;
                })
              }
              variables={variables}
            />
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">结束状态</Label>
            <div className="min-w-0 flex-1">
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
          </div>
          <ParamMappingEditor
            scriptModules={scriptModules}
            jsPackages={jsPackages}
            label="原因说明"
            layout="horizontal"
            expectedType="string"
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
