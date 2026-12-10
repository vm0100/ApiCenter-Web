import { useEffect, useMemo, useRef, useState } from 'react';
import { Braces, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { LightCodeEditor } from '@/app/shared/components/editor/LightCodeEditor';
import {
  appendChildSchemaNode,
  dataSchemaToFieldTree,
  fieldTreeToDataSchema,
  inferFieldTreeFromJson,
  SchemaTreeTable,
  type ApiSchemaField,
} from '@/app/shared/components/schema/SchemaTreeTable';
import { Button } from '@/app/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/shared/components/ui/dialog';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { Tabs, TabsList, TabsTrigger } from '@/app/shared/components/ui/tabs';
import {
  buildAssignableVariableTree,
  collectAssignableVariableOptions,
  getVarDeclareSchema,
} from '@/app/shared/lib/flowUtils';
import { cn } from '@/app/shared/lib/utils';
import type { FlowNode, VariableTreeNode } from '@/app/shared/types/apicenter';
import { MappingValueField, ParamMappingEditor } from '../../expression/ParamMappingEditor';
import {
  filterVariableTree,
  findVariableTrailByPath,
  VariableTreeList,
} from '../../expression/VariableTreeList';
import type { NodeFormBaseProps } from '../nodeFormTypes';

const LIST_OP_OPTIONS: Array<{
  value: 'filter' | 'map' | 'distinct' | 'concat' | 'slice' | 'first' | 'last' | 'count' | 'sort';
  label: string;
}> = [
  { value: 'filter', label: '按条件过滤' },
  { value: 'map', label: '逐项转换' },
  { value: 'distinct', label: '去重' },
  { value: 'concat', label: '合并数组' },
  { value: 'slice', label: '截取片段' },
  { value: 'first', label: '取第一项' },
  { value: 'last', label: '取最后一项' },
  { value: 'count', label: '统计数量' },
  { value: 'sort', label: '排序' },
];

export function VarDeclareForm({
  node,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'var_declare' }>>) {
  const [sampleModalOpen, setSampleModalOpen] = useState(false);
  const [sampleJsonText, setSampleJsonText] = useState(
    '{\n  "pageLimit": 20,\n  "userProfile": {\n    "tenantCode": "T001",\n    "userGuid": "u_1001"\n  }\n}',
  );
  const [sampleError, setSampleError] = useState<string | null>(null);

  const [fieldTree, setFieldTree] = useState<ApiSchemaField>(() =>
    dataSchemaToFieldTree(getVarDeclareSchema(node), node.name || '变量对象'),
  );

  useEffect(() => {
    setFieldTree(dataSchemaToFieldTree(getVarDeclareSchema(node), node.name || '变量对象'));
    // Re-initialize tree when switching node or toggling edit mode so unsaved empty-named rows persist during editing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id, readOnly]);

  const handleTreeChange = (nextTree: ApiSchemaField) => {
    setFieldTree(nextTree);
    mutate((d) => {
      if (d.type !== 'var_declare') return;
      d.config = {
        schema: fieldTreeToDataSchema({ ...nextTree, dataType: 'object' }),
      };
    });
  };

  const propCount = fieldTree.children?.length ?? 0;

  const applySampleJson = () => {
    try {
      const parsed = JSON.parse(sampleJsonText);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setSampleError('样例 JSON 必须是一个对象（{ ... }）');
        return;
      }
      const inferredRoot = inferFieldTreeFromJson(parsed, node.name || '变量对象');
      const nextTree: ApiSchemaField = {
        ...inferredRoot,
        dataType: 'object',
        description: fieldTree.description ?? '',
      };
      handleTreeChange(nextTree);
      setSampleModalOpen(false);
      setSampleError(null);
    } catch {
      setSampleError('JSON 格式错误，请检查语法');
    }
  };

  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Braces className="h-3.5 w-3.5 text-primary" />
          变量属性结构 ({propCount})
        </span>
        {!readOnly && (
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="link"
              size="xs"
              onClick={() => {
                setSampleError(null);
                setSampleModalOpen(true);
              }}
              className="h-auto px-0 text-[11px]"
            >
              <Sparkles className="h-3 w-3" />
              从样例 JSON 生成
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => handleTreeChange(appendChildSchemaNode(fieldTree, fieldTree.id))}
              className="text-primary hover:bg-primary/10 hover:text-primary"
            >
              <Plus className="h-3 w-3" />
              新增
            </Button>
          </div>
        )}
      </div>

      <SchemaTreeTable
        root={fieldTree}
        showRequired={false}
        readOnly={readOnly}
        compact
        hideRoot
        onChange={handleTreeChange}
      />

      <Dialog
        open={sampleModalOpen}
        onOpenChange={(open) => {
          setSampleModalOpen(open);
          if (!open) setSampleError(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>从样例 JSON 生成变量属性</DialogTitle>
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
            <Button type="button" onClick={applySampleJson}>
              生成并写入
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function AssignableVarPicker({
  value,
  onChange,
  tree,
  disabled = false,
}: {
  value: string;
  onChange: (targetPath: string) => void;
  tree: VariableTreeNode[];
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const filteredTree = useMemo(() => filterVariableTree(tree, search), [tree, search]);
  const fullPath = value ? `vars.${value}` : '';
  const selectedTrail = useMemo(
    () => (fullPath ? findVariableTrailByPath(tree, fullPath) : null),
    [tree, fullPath],
  );
  const selectedDisplayLabel = useMemo(() => {
    if (!value) return '';
    if (!selectedTrail) return value;
    return selectedTrail.map((n) => n.description || n.key).join('.');
  }, [selectedTrail, value]);

  const isEmpty = tree.length === 0;

  return (
    <div ref={containerRef} className="relative flex min-w-0 flex-1 items-center">
      <button
        type="button"
        disabled={disabled || isEmpty}
        onClick={() => setOpen((o) => !o)}
        title={selectedDisplayLabel || value || (isEmpty ? '无可用变量' : '选择变量')}
        aria-label="选择目标变量"
        className={cn(
          'flex h-[28px] min-w-0 flex-1 items-center justify-between gap-1.5 rounded-md border border-input bg-card px-2 text-left text-[11px] transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
        )}
      >
        {value ? (
          <span className={cn('truncate text-primary', !selectedTrail && 'font-mono')}>
            {selectedDisplayLabel}
          </span>
        ) : (
          <span className="truncate text-muted-foreground">
            {isEmpty ? '无可用变量' : '选择变量'}
          </span>
        )}
        <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      </button>

      {open && !disabled && !isEmpty && (
        <div className="absolute top-full left-0 z-50 mt-1 w-[280px] rounded-lg border border-border bg-popover p-1.5 shadow-xl">
          <div className="relative mb-1">
            <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
            <Input
              size="sm"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索变量名或路径..."
              autoFocus
              className="bg-muted/40 pl-6 focus-visible:bg-card"
            />
          </div>
          <ScrollArea className="max-h-60">
            <div className="py-0.5 pr-2">
              {filteredTree.length === 0 ? (
                <div className="py-4 text-center text-xs text-muted-foreground">
                  暂无匹配的可赋值变量
                </div>
              ) : (
                <VariableTreeList
                  nodes={filteredTree}
                  onSelect={(pickedPath) => {
                    const nextTarget = pickedPath.startsWith('vars.')
                      ? pickedPath.slice('vars.'.length)
                      : pickedPath;
                    onChange(nextTarget);
                    setOpen(false);
                    setSearch('');
                  }}
                  forceExpand={Boolean(search.trim())}
                  selectedPath={fullPath || undefined}
                  isSelectable={(n) => !n.path.startsWith('__group__:')}
                />
              )}
            </div>
          </ScrollArea>
        </div>
      )}
    </div>
  );
}

export function VarAssignForm({
  dsl,
  node,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'var_assign' }>>) {
  const assignableOptions = useMemo(
    () => collectAssignableVariableOptions(variables),
    [variables],
  );
  const assignableTree = useMemo(
    () => buildAssignableVariableTree(variables, dsl),
    [variables, dsl],
  );

  return (
    <section className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor={`var-assign-desc-${node.id}`} className="text-[11.5px] text-muted-foreground">
          描述
        </Label>
        <Input
          id={`var-assign-desc-${node.id}`}
          size="sm"
          value={node.description ?? ''}
          disabled={readOnly}
          onChange={(e) =>
            mutate((d) => {
              if (d.type === 'var_assign') {
                d.description = e.target.value;
              }
            })
          }
          placeholder="输入节点说明（将在画布卡片展示）"
        />
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-foreground">
            变量赋值 ({node.config.assignments.length})
          </span>
          {!readOnly && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() =>
                mutate((d) => {
                  if (d.type === 'var_assign') {
                    d.config.assignments.push({
                      targetPath: '',
                      value: { sourceType: 'select', path: '' },
                    });
                  }
                })
              }
              className="text-primary hover:bg-primary/10 hover:text-primary"
            >
              <Plus className="h-3 w-3" />
              添加赋值
            </Button>
          )}
        </div>

        <div className="space-y-2">
          {node.config.assignments.length === 0 ? (
            <div className="rounded-md border border-dashed border-border py-4 text-center text-[11.5px] text-muted-foreground">
              暂无变量赋值
            </div>
          ) : (
            node.config.assignments.map((a, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <div className="w-[40%] min-w-0 shrink-0">
                  <AssignableVarPicker
                    value={
                      assignableOptions.some((opt) => opt.value === a.targetPath) ? a.targetPath : ''
                    }
                    tree={assignableTree}
                    disabled={readOnly}
                    onChange={(next) => {
                      mutate((d) => {
                        if (d.type === 'var_assign') {
                          d.config.assignments[idx].targetPath = next;
                        }
                      });
                    }}
                  />
                </div>
                <span className="shrink-0 font-mono text-xs font-semibold text-muted-foreground">=</span>
                <div className="min-w-0 flex-1">
                  <MappingValueField
                    scriptModules={scriptModules}
                    jsPackages={jsPackages}
                    label={
                      assignableOptions.find((opt) => opt.value === a.targetPath)?.description?.trim() ||
                      a.targetPath ||
                      '变量值'
                    }
                    value={a.value}
                    onChange={(v) =>
                      mutate((d) => {
                        if (d.type === 'var_assign') d.config.assignments[idx].value = v;
                      })
                    }
                    variables={variables}
                    compact
                    disabled={readOnly}
                  />
                </div>
                {!readOnly && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() =>
                      mutate((d) => {
                        if (d.type === 'var_assign') d.config.assignments.splice(idx, 1);
                      })
                    }
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                    title="删除"
                    aria-label="删除赋值"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}

export function ListOpForm({
  node,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'list_op' }>>) {
  return (
    <section className="space-y-4">
      <div className="space-y-1.5">
        <Label className="text-[11.5px] text-muted-foreground">处理方式</Label>
        <SelectField
          value={node.config.operation}
          disabled={readOnly}
          onValueChange={(next) =>
            mutate((d) => {
              if (d.type === 'list_op') {
                d.config.operation = next as typeof d.config.operation;
              }
            })
          }
          options={LIST_OP_OPTIONS}
        />
      </div>
      <ParamMappingEditor
        scriptModules={scriptModules}
        jsPackages={jsPackages}
        label="源数组"
        value={node.config.source}
        onChange={(v) =>
          mutate((d) => {
            if (d.type === 'list_op') d.config.source = v;
          })
        }
        variables={variables}
      />
      {node.config.operation === 'filter' && (
        <div className="space-y-1.5">
          <Label className="text-[11.5px] text-muted-foreground">过滤条件</Label>
          <Input
            value={node.config.predicateExpr || ''}
            onChange={(e) =>
              mutate((d) => {
                if (d.type === 'list_op') d.config.predicateExpr = e.target.value;
              })
            }
            placeholder="例如：item.amount > 100"
            className="bg-muted/50 font-mono text-indigo-700 focus-visible:bg-card"
          />
        </div>
      )}
    </section>
  );
}

export function JsonTransformForm({
  node,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'json_transform' }>>) {
  return (
    <section className="space-y-4">
      <div className="space-y-1.5">
        <Label className="text-[11.5px] text-muted-foreground">转换方式</Label>
        <Tabs
          value={node.config.mode}
          onValueChange={(mode) => {
            if (readOnly) return;
            mutate((d) => {
              if (d.type === 'json_transform') d.config.mode = mode as typeof d.config.mode;
            });
          }}
        >
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="mapping">结构映射</TabsTrigger>
            <TabsTrigger value="parse">解析 JSON</TabsTrigger>
            <TabsTrigger value="stringify">转为字符串</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      {node.config.mode === 'mapping' ? (
        <ParamMappingEditor
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          label="目标结构映射"
          value={node.config.mapping ?? { sourceType: 'object', properties: {} }}
          onChange={(v) =>
            mutate((d) => {
              if (d.type === 'json_transform') d.config.mapping = v;
            })
          }
          variables={variables}
        />
      ) : (
        <ParamMappingEditor
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          label="输入数据"
          value={node.config.source ?? { sourceType: 'const', value: '' }}
          onChange={(v) =>
            mutate((d) => {
              if (d.type === 'json_transform') d.config.source = v;
            })
          }
          variables={variables}
        />
      )}
    </section>
  );
}
