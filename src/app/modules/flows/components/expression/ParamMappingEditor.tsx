import { useEffect, useMemo, useRef, useState } from 'react';
import { Code2, Plus, Search } from 'lucide-react';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { SelectField } from '@/app/shared/components/ui/select-field';
import {
  formatConstValueForInput,
  parseConstValueByExpectedType,
} from '@/app/shared/lib/flowUtils';
import { cn } from '@/app/shared/lib/utils';
import type {
  JsPackageDto,
  ParamMappingSpec,
  ScriptModuleDto,
  VariableTreeNode,
} from '@/app/shared/types/apicenter';
import {
  buildStepDisplayMapFromVariables,
  formatStepExpressionPreview,
} from '@/app/shared/editor/core/stepPillDecorations';
import { ExpressionEditorDialog } from './ExpressionEditorDialog';
import {
  filterVariableTree,
  findVariableTrailByPath,
  VariableTreeList,
} from './VariableTreeList';

export interface MappingValueFieldProps {
  value: ParamMappingSpec;
  onChange: (next: ParamMappingSpec) => void;
  variables: VariableTreeNode[];
  scriptModules?: ScriptModuleDto[];
  jsPackages?: JsPackageDto[];
  label?: string;
  compact?: boolean;
  disabled?: boolean;
  expectedType?: string;
}

function isSameConstValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

function getConstPlaceholder(expectedType?: string): string {
  switch (expectedType?.trim().toLowerCase()) {
    case 'array':
      return '请输入 JSON 数组，如 [1, 2, 3]';
    case 'object':
      return '请输入 JSON 对象，如 {"key": "value"}';
    case 'boolean':
      return '请输入 true 或 false';
    case 'integer':
      return '请输入整数';
    case 'number':
      return '请输入数字';
    default:
      return '请输入固定值';
  }
}

type SimpleMappingMode = 'select' | 'const' | 'null' | 'script';

const MODE_OPTIONS: Array<{ value: SimpleMappingMode; label: string }> = [
  { value: 'select', label: '动态' },
  { value: 'const', label: '固定' },
  { value: 'null', label: '置空' },
  { value: 'script', label: '表达式' },
];

export function MappingValueField({
  value,
  onChange,
  variables,
  scriptModules = [],
  jsPackages = [],
  label,
  compact = false,
  disabled = false,
  expectedType,
}: MappingValueFieldProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [exprDialogOpen, setExprDialogOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [constDraft, setConstDraft] = useState<{ text: string; parsed: unknown }>(() => ({
    text: value.sourceType === 'const' ? formatConstValueForInput(value.value) : '',
    parsed: value.sourceType === 'const' ? value.value : undefined,
  }));
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [pickerOpen]);

  const filteredTree = useMemo(() => filterVariableTree(variables, search), [variables, search]);
  const stepDisplayMap = useMemo(() => buildStepDisplayMapFromVariables(variables), [variables]);
  const selectedTrail = useMemo(
    () =>
      value.sourceType === 'select' && value.path
        ? findVariableTrailByPath(variables, value.path)
        : null,
    [variables, value],
  );
  const selectedDisplayLabel = useMemo(() => {
    if (value.sourceType !== 'select' || !value.path) return '';
    if (!selectedTrail) return value.path;
    return selectedTrail.map((n) => n.description || n.key).join('.');
  }, [selectedTrail, value]);

  const switchMode = (nextMode: SimpleMappingMode) => {
    setPickerOpen(false);
    switch (nextMode) {
      case 'const':
        setConstDraft({ text: '', parsed: '' });
        onChange({ sourceType: 'const', value: '' });
        break;
      case 'null':
        onChange({ sourceType: 'const', value: null });
        break;
      case 'select':
        onChange({ sourceType: 'select', path: '' });
        break;
      case 'script':
        onChange({
          sourceType: 'script',
          expression:
            value.sourceType === 'template'
              ? value.template
              : value.sourceType === 'script'
                ? value.expression
                : '',
          imports: value.sourceType === 'script' ? value.imports : undefined,
        });
        break;
    }
  };

  const handlePickVariable = (varPath: string) => {
    if (value.sourceType === 'select') {
      onChange({ sourceType: 'select', path: varPath });
    }
    setPickerOpen(false);
    setSearch('');
  };

  const activeMode: SimpleMappingMode =
    value.sourceType === 'const'
      ? value.value === null
        ? 'null'
        : 'const'
      : value.sourceType === 'select' || value.sourceType === 'script'
        ? value.sourceType
        : 'script';
  const controlSize = compact ? 'sm' : 'default';

  const currentScriptExpression =
    value.sourceType === 'script'
      ? value.expression
      : value.sourceType === 'template'
        ? value.template
        : '';
  const currentScriptImports = value.sourceType === 'script' ? value.imports ?? [] : [];

  return (
    <div ref={containerRef} className="relative flex min-w-0 flex-1 items-center">
      <div className="flex min-w-0 flex-1 items-stretch rounded-md border border-input bg-card transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20">
        <SelectField
          value={activeMode}
          disabled={disabled}
          onValueChange={(next) => switchMode(next as SimpleMappingMode)}
          options={MODE_OPTIONS}
          size={controlSize}
          ariaLabel="映射来源类型"
          className="w-[74px] shrink-0 rounded-none rounded-l-[5px] border-0 border-r border-border bg-muted/50 font-medium text-foreground focus-visible:ring-0"
        />

        {activeMode === 'const' && value.sourceType === 'const' && (
          <Input
            size={controlSize}
            disabled={disabled}
            value={
              isSameConstValue(constDraft.parsed, value.value)
                ? constDraft.text
                : formatConstValueForInput(value.value)
            }
            onChange={(e) => {
              const raw = e.target.value;
              const parsed = parseConstValueByExpectedType(raw, expectedType);
              setConstDraft({ text: raw, parsed });
              onChange({ sourceType: 'const', value: parsed });
            }}
            placeholder={getConstPlaceholder(expectedType)}
            className="min-w-0 flex-1 rounded-none rounded-r-[5px] border-0 bg-transparent font-mono shadow-none focus-visible:ring-0"
          />
        )}

        {activeMode === 'null' && (
          <div
            className={cn(
              'flex min-w-0 flex-1 items-center rounded-none rounded-r-[5px] bg-muted/30 font-mono text-muted-foreground',
              controlSize === 'sm' ? 'h-[26px] px-2 text-[11px]' : 'h-[30px] px-2.5 text-xs',
            )}
          >
            NULL
          </div>
        )}

        {activeMode === 'select' && value.sourceType === 'select' && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setPickerOpen((o) => !o)}
            title={value.path || '选择上游变量'}
            className={cn(
              'flex min-w-0 flex-1 items-center justify-between gap-2 rounded-none rounded-r-[5px] bg-transparent text-left transition-colors focus-visible:outline-none',
              controlSize === 'sm' ? 'h-[26px] px-2 text-[11px]' : 'h-[30px] px-2.5 text-xs',
            )}
          >
            {value.path ? (
              <span className={cn('truncate text-primary', !selectedTrail && 'font-mono')}>
                {selectedDisplayLabel}
              </span>
            ) : (
              <span className="truncate text-muted-foreground">请选择变量或返回值</span>
            )}
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </button>
        )}

        {activeMode === 'script' && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setExprDialogOpen(true)}
            title={currentScriptExpression || '点击编辑 JavaScript 函数体（须 return 返回结果）'}
            className={cn(
              'flex min-w-0 flex-1 items-center justify-between gap-2 rounded-none rounded-r-[5px] bg-transparent text-left transition-colors hover:bg-muted/30 focus-visible:outline-none',
              controlSize === 'sm' ? 'h-[26px] px-2 text-[11px]' : 'h-[30px] px-2.5 text-xs',
            )}
          >
            {currentScriptExpression.trim() ? (
              <span className="truncate font-mono text-indigo-700">
                {formatStepExpressionPreview(currentScriptExpression, stepDisplayMap).replace(/\s+/g, ' ')}
              </span>
            ) : (
              <span className="truncate text-muted-foreground">点击打开表达式编辑器...</span>
            )}
            <Code2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </button>
        )}
      </div>

      {pickerOpen && activeMode === 'select' && !disabled && (
        <div className="absolute top-full right-0 left-0 z-50 mt-1 rounded-lg border border-border bg-popover p-1.5 shadow-xl">
          <div className="relative mb-1">
            <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
            <Input
              size="sm"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && search.trim() && filteredTree.length === 0) {
                  e.preventDefault();
                  handlePickVariable(search.trim());
                }
              }}
              placeholder="搜索变量名或路径..."
              autoFocus
              className="bg-muted/40 pl-6 focus-visible:bg-card"
            />
          </div>
          <ScrollArea className="max-h-60">
            <div className="py-0.5 pr-2">
              {filteredTree.length === 0 ? (
                <div className="space-y-1.5 py-4 text-center text-xs text-muted-foreground">
                  <div>暂无匹配的上游变量</div>
                  {search.trim() && (
                    <button
                      type="button"
                      onClick={() => handlePickVariable(search.trim())}
                      className="inline-flex items-center rounded border border-border bg-muted/40 px-2 py-1 font-mono text-[11px] text-primary hover:bg-primary/5"
                    >
                      使用自定义路径：{search.trim()}
                    </button>
                  )}
                </div>
              ) : (
                <VariableTreeList
                  nodes={filteredTree}
                  onSelect={handlePickVariable}
                  forceExpand={Boolean(search.trim())}
                  selectedPath={value.sourceType === 'select' ? value.path : undefined}
                />
              )}
            </div>
          </ScrollArea>
        </div>
      )}

      {activeMode === 'script' && !disabled && (
        <ExpressionEditorDialog
          open={exprDialogOpen}
          onOpenChange={setExprDialogOpen}
          title={label}
          initialExpression={currentScriptExpression}
          initialImports={currentScriptImports}
          variables={variables}
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          onConfirm={(nextExpr, nextImports) =>
            onChange({
              sourceType: 'script',
              expression: nextExpr,
              imports: nextImports.length > 0 ? nextImports : undefined,
            })
          }
        />
      )}
    </div>
  );
}

interface ParamMappingEditorProps {
  value: ParamMappingSpec;
  onChange: (next: ParamMappingSpec) => void;
  variables: VariableTreeNode[];
  scriptModules?: ScriptModuleDto[];
  jsPackages?: JsPackageDto[];
  label?: string;
  hideLabel?: boolean;
  compact?: boolean;
  depth?: number;
  layout?: 'vertical' | 'horizontal';
  expectedType?: string;
  disabled?: boolean;
}

export function ParamMappingEditor({
  value,
  onChange,
  variables,
  scriptModules = [],
  jsPackages = [],
  label,
  hideLabel = false,
  compact = false,
  depth = 0,
  layout = 'vertical',
  expectedType,
  disabled = false,
}: ParamMappingEditorProps) {
  const [newPropKey, setNewPropKey] = useState('');

  if (value.sourceType === 'object') {
    const entries = Object.entries(value.properties || {});
    return (
      <div className="min-w-0 space-y-2.5">
        {label && !hideLabel && (
          <div className="flex items-center justify-between gap-2">
            <Label className="block text-[11.5px] font-medium text-muted-foreground">{label}</Label>
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
              {entries.length} 个字段
            </span>
          </div>
        )}
        <div className="space-y-2.5 border-l border-border pl-3">
          {entries.map(([k, spec]) =>
            layout === 'horizontal' && spec.sourceType !== 'object' ? (
              <div key={k} className="flex items-center gap-3">
                <span
                  title={k}
                  className="inline-flex w-20 shrink-0 items-center gap-1.5 truncate font-mono text-xs font-medium text-foreground"
                >
                  <span className="h-2 w-2 shrink-0 rounded-full border-2 border-emerald-500" />
                  <span className="truncate">{k}</span>
                </span>
                <div className="min-w-0 flex-1">
                  <ParamMappingEditor
                    value={spec}
                    onChange={(nextChild) =>
                      onChange({
                        sourceType: 'object',
                        properties: { ...value.properties, [k]: nextChild },
                      })
                    }
                    variables={variables}
                    scriptModules={scriptModules}
                    jsPackages={jsPackages}
                    label={k}
                    hideLabel
                    compact
                    depth={depth + 1}
                    layout="horizontal"
                    disabled={disabled}
                  />
                </div>
              </div>
            ) : (
              <div key={k} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-foreground">
                    <span className="h-2 w-2 rounded-full border-2 border-emerald-500" />
                    {k}
                  </span>
                </div>
                <ParamMappingEditor
                  value={spec}
                  onChange={(nextChild) =>
                    onChange({
                      sourceType: 'object',
                      properties: { ...value.properties, [k]: nextChild },
                    })
                  }
                  variables={variables}
                  scriptModules={scriptModules}
                  jsPackages={jsPackages}
                  label={k}
                  hideLabel
                  compact
                  depth={depth + 1}
                  layout={layout}
                  disabled={disabled}
                />
              </div>
            ),
          )}
          {!disabled && (
            <div className="flex items-center gap-1.5 pt-1">
              <Input
                size="sm"
                value={newPropKey}
                onChange={(e) => setNewPropKey(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newPropKey.trim()) {
                    onChange({
                      sourceType: 'object',
                      properties: {
                        ...value.properties,
                        [newPropKey.trim()]: { sourceType: 'select', path: '' },
                      },
                    });
                    setNewPropKey('');
                  }
                }}
                placeholder="新增字段名，回车添加"
                className="min-w-0 flex-1 font-mono"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (!newPropKey.trim()) return;
                  onChange({
                    sourceType: 'object',
                    properties: {
                      ...value.properties,
                      [newPropKey.trim()]: { sourceType: 'select', path: '' },
                    },
                  });
                  setNewPropKey('');
                }}
              >
                <Plus className="h-3 w-3" />
                添加
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (layout === 'horizontal' && label && !hideLabel) {
    return (
      <div className="flex min-w-0 items-center gap-3">
        <Label className="w-20 shrink-0 text-[11.5px] font-medium text-muted-foreground">
          {label}
        </Label>
        <div className="min-w-0 flex-1">
          <MappingValueField
            value={value}
            onChange={onChange}
            variables={variables}
            scriptModules={scriptModules}
            jsPackages={jsPackages}
            label={label}
            compact={compact}
            disabled={disabled}
            expectedType={expectedType}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-2">
      {label && !hideLabel && (
        <Label className="block text-[11.5px] font-medium text-muted-foreground">{label}</Label>
      )}
      <MappingValueField
        value={value}
        onChange={onChange}
        variables={variables}
        scriptModules={scriptModules}
        jsPackages={jsPackages}
        label={label}
        compact={compact}
        disabled={disabled}
        expectedType={expectedType}
      />
    </div>
  );
}
