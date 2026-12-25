import { Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { Tabs, TabsList, TabsTrigger } from '@/app/shared/components/ui/tabs';
import { generateBranchId, recoerceConstSpec, resolveConditionRightExpectedType } from '@/app/shared/lib/flowUtils';
import type {
  ConditionRule,
  FlowNode,
  JsPackageDto,
  ScriptModuleDto,
  VariableTreeNode,
} from '@/app/shared/types/apicenter';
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

const CONDITION_LOGIC_OPTIONS = [
  { value: 'and', label: '满足全部条件 (AND)' },
  { value: 'or', label: '满足任一条件 (OR)' },
];

interface ConditionRuleListEditorProps {
  rules: ConditionRule[];
  variables: VariableTreeNode[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  readOnly?: boolean;
  title?: string;
  onAddRule: () => void;
  onUpdateRule: (ruleIndex: number, updater: (rule: ConditionRule) => void) => void;
  onRemoveRule: (ruleIndex: number) => void;
}

function ConditionRuleListEditor({
  rules,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
  title = '规则条件',
  onAddRule,
  onUpdateRule,
  onRemoveRule,
}: ConditionRuleListEditorProps) {
  const getLeftDataType = (left: { sourceType: string; path?: string }) =>
    left.sourceType === 'select' && left.path
      ? findVariableTrailByPath(variables, left.path)?.at(-1)?.dataType
      : undefined;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-muted-foreground">{title}</span>
        {!readOnly && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onAddRule}
            className="h-6 px-1.5 text-[11px] text-primary hover:bg-primary/10 hover:text-primary"
          >
            <Plus className="h-3 w-3" />
            添加规则
          </Button>
        )}
      </div>
      {rules.map((r, rIdx) => (
        <div key={rIdx} className="flex items-center gap-1.5 rounded-lg bg-muted/60 p-2">
          <div className="min-w-0 flex-1">
            <ParamMappingEditor
              scriptModules={scriptModules}
              jsPackages={jsPackages}
              label="判断对象"
              hideLabel
              value={r.left}
              onChange={(v) =>
                onUpdateRule(rIdx, (rule) => {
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
                onUpdateRule(rIdx, (rule) => {
                  rule.operator = next as ConditionRule['operator'];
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
                    onUpdateRule(rIdx, (rule) => {
                      rule.right = v;
                    })
                  }
                  variables={variables}
                  compact
                />
              </div>
            );
          })()}
          {!readOnly && rules.length > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => onRemoveRule(rIdx)}
              className="shrink-0 text-muted-foreground hover:text-destructive"
              title="删除规则"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}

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
                  id: generateBranchId(new Set(d.config.branches.map((b) => b.id))),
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
              <ConditionRuleListEditor
                rules={b.rules ?? []}
                variables={variables}
                scriptModules={scriptModules}
                jsPackages={jsPackages}
                readOnly={readOnly}
                onAddRule={() =>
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
                onUpdateRule={(rIdx, updater) =>
                  mutate((d) => {
                    if (d.type === 'condition' && d.config.branches[idx].rules) {
                      updater(d.config.branches[idx].rules![rIdx]);
                    }
                  })
                }
                onRemoveRule={(rIdx) =>
                  mutate((d) => {
                    if (d.type === 'condition' && d.config.branches[idx].rules) {
                      d.config.branches[idx].rules!.splice(rIdx, 1);
                    }
                  })
                }
              />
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
      <div className="flex items-center gap-3">
        <Label className="w-24 shrink-0 text-[11.5px] text-muted-foreground">最大迭代次数</Label>
        <div className="min-w-0 flex-1">
          <Input
            type="number"
            min={1}
            max={10000}
            placeholder="默认不限制（1~10000）"
            value={node.config.maxIterations ?? ''}
            onChange={(e) =>
              mutate((d) => {
                if (d.type !== 'foreach') return;
                if (e.target.value === '') delete d.config.maxIterations;
                else d.config.maxIterations = Number(e.target.value);
              })
            }
            className="font-mono tabular-nums"
          />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Label className="w-24 shrink-0 text-[11.5px] text-muted-foreground">最大并发数</Label>
        <div className="min-w-0 flex-1">
          <Input
            type="number"
            min={1}
            max={32}
            placeholder="默认 1（1~32）"
            value={node.config.maxConcurrency ?? ''}
            onChange={(e) =>
              mutate((d) => {
                if (d.type !== 'foreach') return;
                if (e.target.value === '') delete d.config.maxConcurrency;
                else d.config.maxConcurrency = Number(e.target.value);
              })
            }
            className="font-mono tabular-nums"
          />
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">
        循环体内可直接使用 <code className="font-mono">item</code>（当前元素）与{' '}
        <code className="font-mono">index</code>（当前索引）；当{' '}
        <code className="font-mono">maxConcurrency &gt; 1</code> 时并发执行且禁止使用{' '}
        <code className="font-mono">loop_break</code>。
      </p>
    </section>
  );
}

export function WhileForm({
  node,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'while' }>>) {
  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <Label className="w-24 shrink-0 text-[11.5px] text-muted-foreground">逻辑关系</Label>
        <div className="min-w-0 flex-1">
          <SelectField
            size="sm"
            value={node.config.logic ?? 'and'}
            disabled={readOnly}
            onValueChange={(next) =>
              mutate((d) => {
                if (d.type === 'while') d.config.logic = next as 'and' | 'or';
              })
            }
            options={CONDITION_LOGIC_OPTIONS}
          />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Label className="w-24 shrink-0 text-[11.5px] text-muted-foreground">最大循环次数</Label>
        <div className="min-w-0 flex-1">
          <Input
            type="number"
            min={1}
            max={1000}
            value={node.config.maxIterations ?? 100}
            onChange={(e) =>
              mutate((d) => {
                if (d.type !== 'while') return;
                if (e.target.value === '') delete d.config.maxIterations;
                else d.config.maxIterations = Number(e.target.value);
              })
            }
            className="font-mono tabular-nums"
          />
        </div>
      </div>
      <div className="border-t border-border/70 pt-3.5">
        <ConditionRuleListEditor
          title="循环条件"
          rules={node.config.rules}
          variables={variables}
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          readOnly={readOnly}
          onAddRule={() =>
            mutate((d) => {
              if (d.type !== 'while') return;
              d.config.rules.push({
                left: { sourceType: 'const', value: '' },
                operator: 'is_not_empty',
              });
            })
          }
          onUpdateRule={(rIdx, updater) =>
            mutate((d) => {
              if (d.type === 'while') updater(d.config.rules[rIdx]);
            })
          }
          onRemoveRule={(rIdx) =>
            mutate((d) => {
              if (d.type === 'while') d.config.rules.splice(rIdx, 1);
            })
          }
        />
      </div>
      <p className="text-[11px] text-muted-foreground">
        每轮开始前校验条件（受 <code className="font-mono">maxIterations</code> 1~1000 上限保护），执行完成后输出{' '}
        <code className="font-mono">iterations</code>；循环体内可通过{' '}
        <code className="font-mono">loop_break</code> 提前跳出。
      </p>
    </section>
  );
}

export function LoopBreakForm() {
  return (
    <section className="space-y-2 rounded-lg border border-border/70 bg-muted/40 p-3 text-[11.5px] leading-relaxed text-muted-foreground">
      <p>
        立即中断当前最内层串行 <code className="font-mono text-foreground">foreach</code> 或{' '}
        <code className="font-mono text-foreground">while</code> 循环，继续执行循环后续步骤。
      </p>
      <p>
        仅允许放置在串行循环容器内部，禁止在 <code className="font-mono text-foreground">parallel</code> 或并发{' '}
        <code className="font-mono text-foreground">foreach</code>（<code className="font-mono">maxConcurrency &gt; 1</code>）内使用。节点输出{' '}
        <code className="font-mono text-foreground">{'{ broken: true }'}</code>。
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
                      id: generateBranchId(new Set(d.config.branches.map((b) => b.id))),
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
        <div className="mb-2 flex items-center justify-between gap-2">
          <Label className="text-[11.5px] text-muted-foreground">
            自定义异常响应体（留空则由路由/全局错误模板接管）
          </Label>
          {node.config.body != null ? (
            <button
              type="button"
              onClick={() =>
                mutate((d) => {
                  if (d.type === 'throw_error') {
                    delete d.config.body;
                    delete d.config.bodyMode;
                    delete d.config.contentType;
                  }
                })
              }
              className="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              恢复模板接管
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                mutate((d) => {
                  if (d.type === 'throw_error') {
                    d.config.bodyMode = 'json';
                    d.config.body = { sourceType: 'object', properties: {} };
                  }
                })
              }
              className="text-[11px] text-primary underline-offset-2 hover:underline"
            >
              覆盖响应体
            </button>
          )}
        </div>
        {node.config.body != null && (
          <ParamMappingEditor
            scriptModules={scriptModules}
            jsPackages={jsPackages}
            label="异常响应体"
            layout="horizontal"
            value={node.config.body}
            onChange={(v) =>
              mutate((d) => {
                if (d.type === 'throw_error') d.config.body = v;
              })
            }
            variables={variables}
          />
        )}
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
