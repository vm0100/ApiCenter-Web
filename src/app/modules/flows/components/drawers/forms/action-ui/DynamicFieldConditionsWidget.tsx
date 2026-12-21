import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { resolveConnectionOptions } from '@/app/modules/connections/api';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/app/shared/components/ui/popover';
import { SelectField } from '@/app/shared/components/ui/select-field';
import {
  DELETE_CONDITION_OPERATORS,
  getByDotPath,
  isFilledParamMappingSpec,
  requiresDeleteConditionValue,
} from '@/app/shared/lib/connectorSchemaUtils';
import { toast } from '@/app/shared/lib/toast';
import type {
  ActionUiField,
  ConnectorSelectOption,
  JsPackageDto,
  ParamMappingSpec,
  ScriptModuleDto,
  VariableTreeNode,
} from '@/app/shared/types/apicenter';
import { MappingValueField } from '../../../expression/ParamMappingEditor';
import { asRecord, isParamMappingSpec } from './shared';

interface DeleteConditionRow {
  field: string;
  operator: string;
  value?: ParamMappingSpec;
}

function normalizeConditionRow(raw: unknown): DeleteConditionRow {
  const rec = asRecord(raw);
  const field = typeof rec.field === 'string' ? rec.field.trim() : '';
  const operator =
    typeof rec.operator === 'string' && rec.operator.trim()
      ? rec.operator.trim().toUpperCase()
      : '=';
  if (!requiresDeleteConditionValue(operator)) {
    return { field, operator };
  }

  const normalizedValue: ParamMappingSpec = isParamMappingSpec(rec.value)
    ? rec.value
    : rec.value !== undefined
      ? { sourceType: 'const', value: rec.value }
      : { sourceType: 'select', path: '' };

  return { field, operator, value: normalizedValue };
}

interface ParsedColumnMeta {
  name: string;
  isPrimaryKey: boolean;
  dataType: string;
  comment: string;
}

function parseColumnMeta(col: ConnectorSelectOption): ParsedColumnMeta {
  const isPrimaryKey = col.label.includes('[PK]');
  const rawDesc = (col.description ?? '').trim();
  const sepIdx = rawDesc.indexOf(' · ');
  const dataType = sepIdx >= 0 ? rawDesc.slice(0, sepIdx).trim() : rawDesc;
  const comment = sepIdx >= 0 ? rawDesc.slice(sepIdx + 3).trim() : '';
  return {
    name: col.value,
    isPrimaryKey,
    dataType,
    comment,
  };
}

function ConditionColumnPicker({
  value,
  columns,
  loading,
  disabled,
  ariaLabel,
  onChange,
}: {
  value: string;
  columns: ParsedColumnMeta[];
  loading: boolean;
  disabled: boolean;
  ariaLabel: string;
  onChange: (nextField: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [filterText, setFilterText] = useState('');

  const selectedMeta = useMemo(
    () => columns.find((c) => c.name === value) ?? null,
    [columns, value],
  );

  const filteredColumns = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return columns;
    return columns.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.dataType.toLowerCase().includes(q) ||
        c.comment.toLowerCase().includes(q),
    );
  }, [columns, filterText]);

  const titleText = selectedMeta
    ? [
        selectedMeta.name,
        selectedMeta.isPrimaryKey ? '[PK]' : '',
        selectedMeta.dataType ? `(${selectedMeta.dataType})` : '',
        selectedMeta.comment,
      ]
        .filter(Boolean)
        .join(' ')
    : value || '选择列';

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (disabled) return;
        setOpen(nextOpen);
        if (!nextOpen && filterText) {
          setFilterText('');
        }
      }}
    >
      <PopoverTrigger
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        title={titleText}
        className="flex h-[26px] w-full items-center justify-between gap-1 rounded-md border border-border bg-card px-2 text-left text-[11px] text-foreground transition-colors outline-none select-none hover:border-input focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
      >
        {value ? (
          <span className="flex min-w-0 flex-1 items-center gap-1 truncate">
            <span className="truncate font-mono text-[11px]">{value}</span>
            {selectedMeta?.isPrimaryKey && (
              <span className="shrink-0 rounded bg-amber-500/15 px-1 text-[9px] font-semibold text-amber-600 dark:text-amber-400">
                PK
              </span>
            )}
          </span>
        ) : (
          <span className="truncate text-muted-foreground">
            {loading ? '加载中...' : '选择列'}
          </span>
        )}
        <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
      </PopoverTrigger>

      <PopoverContent align="start" className="w-[300px] gap-1.5 p-1.5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
          <Input
            size="sm"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="搜索字段名、类型或注释..."
            className="pl-6 text-[11px]"
          />
        </div>

        <div className="max-h-60 overflow-y-auto overscroll-contain">
          {loading && columns.length === 0 ? (
            <div className="flex items-center justify-center gap-1.5 py-5 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>加载字段中...</span>
            </div>
          ) : filteredColumns.length === 0 ? (
            <div className="py-5 text-center text-xs text-muted-foreground">
              {filterText.trim() ? '无匹配字段' : '暂无字段'}
            </div>
          ) : (
            <div className="space-y-0.5">
              {filteredColumns.map((col) => {
                const selected = col.name === value;
                return (
                  <button
                    key={col.name}
                    type="button"
                    onClick={() => {
                      onChange(col.name);
                      setOpen(false);
                    }}
                    className={`flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left transition-colors ${
                      selected
                        ? 'bg-accent text-accent-foreground'
                        : 'hover:bg-accent/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-1">
                        <span className="truncate font-mono text-xs font-medium">{col.name}</span>
                        {col.isPrimaryKey && (
                          <span className="shrink-0 rounded bg-amber-500/15 px-1 text-[9px] font-semibold text-amber-600 dark:text-amber-400">
                            PK
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {col.dataType && (
                          <span className="rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-muted-foreground">
                            {col.dataType}
                          </span>
                        )}
                        {selected && <Check className="h-3 w-3 text-primary" />}
                      </div>
                    </div>
                    {col.comment && (
                      <div className="truncate text-[11px] text-muted-foreground">{col.comment}</div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function DynamicFieldConditionsWidget({
  field,
  conditionsValue,
  onChangeConditions,
  props,
  connectionCode,
  config,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
}: {
  field: ActionUiField;
  conditionsValue: unknown;
  onChangeConditions: (next: DeleteConditionRow[] | undefined) => void;
  props: Record<string, unknown>;
  connectionCode: string;
  config: Record<string, unknown>;
  variables: VariableTreeNode[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  readOnly: boolean;
}) {
  const optionKey = typeof props.optionKey === 'string' && props.optionKey ? props.optionKey : 'table_columns';
  const dependsOnBindPath =
    typeof props.dependsOnBindPath === 'string' && props.dependsOnBindPath
      ? props.dependsOnBindPath
      : 'settings.table';
  const rawTable = getByDotPath(config, dependsOnBindPath);
  const tableName = typeof rawTable === 'string' ? rawTable.trim() : '';

  const operatorOptions = useMemo(() => {
    const rawOps = Array.isArray(props.operators)
      ? props.operators.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [];
    const list = rawOps.length > 0 ? rawOps : [...DELETE_CONDITION_OPERATORS];
    return list.map((op) => ({ value: op, label: op }));
  }, [props.operators]);

  const [columns, setColumns] = useState<ConnectorSelectOption[]>([]);
  const [loading, setLoading] = useState(false);

  const loadColumns = useCallback(
    async (forceRefresh: boolean) => {
      if (!connectionCode || !tableName) {
        setColumns([]);
        return;
      }

      setLoading(true);
      try {
        const list = await resolveConnectionOptions(
          connectionCode,
          optionKey,
          { table: tableName },
          forceRefresh,
        );
        setColumns(list);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    },
    [connectionCode, optionKey, tableName],
  );

  useEffect(() => {
    void loadColumns(false);
  }, [loadColumns]);

  const rows: DeleteConditionRow[] = useMemo(() => {
    if (!Array.isArray(conditionsValue)) return [];
    return conditionsValue.map(normalizeConditionRow);
  }, [conditionsValue]);

  const parsedColumns = useMemo(() => columns.map(parseColumnMeta), [columns]);
  const knownColumnValues = useMemo(() => new Set(columns.map((c) => c.value)), [columns]);

  const commitRows = (next: DeleteConditionRow[]) => {
    onChangeConditions(next);
  };

  const handleAddCondition = () => {
    commitRows([
      ...rows,
      {
        field: '',
        operator: '=',
        value: { sourceType: 'select', path: '' },
      },
    ]);
  };

  const handleRemoveCondition = (idx: number) => {
    commitRows(rows.filter((_, i) => i !== idx));
  };

  const handleFieldChange = (idx: number, nextField: string) => {
    commitRows(rows.map((row, i) => (i === idx ? { ...row, field: nextField } : row)));
  };

  const handleOperatorChange = (idx: number, nextOperator: string) => {
    commitRows(
      rows.map((row, i) => {
        if (i !== idx) return row;
        if (!requiresDeleteConditionValue(nextOperator)) {
          return { field: row.field, operator: nextOperator };
        }
        return {
          field: row.field,
          operator: nextOperator,
          value: row.value ?? { sourceType: 'select', path: '' },
        };
      }),
    );
  };

  const handleValueChange = (idx: number, nextValue: ParamMappingSpec) => {
    commitRows(rows.map((row, i) => (i === idx ? { ...row, value: nextValue } : row)));
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="text-xs text-muted-foreground">
          {field.label} {field.required && <span className="text-destructive">*</span>}
        </Label>

        <div className="flex items-center gap-1">
          {!readOnly && tableName && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={loading}
              onClick={() => void loadColumns(true)}
              className="text-muted-foreground hover:text-foreground"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              刷新字段
            </Button>
          )}
          {!readOnly && tableName && (
            <Button type="button" variant="outline" size="xs" onClick={handleAddCondition}>
              <Plus className="h-3 w-3" />
              添加条件
            </Button>
          )}
        </div>
      </div>

      {!tableName ? (
        <div className="rounded-md border border-dashed border-border bg-muted/20 px-3 py-4 text-center text-xs text-muted-foreground">
          请先选择目标数据表，再按需添加删除条件
        </div>
      ) : rows.length === 0 ? (
        <div className="flex items-center justify-center gap-1.5 rounded-md border border-dashed border-destructive/50 bg-destructive/5 px-3 py-4 text-center text-xs font-medium text-destructive">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>暂无删除条件；为防止误删全表，未添加条件时不允许保存</span>
        </div>
      ) : (
        <div className="space-y-1.5 rounded-lg border border-border bg-muted/15 p-2">
          {rows.map((row, idx) => {
            const needsValue = requiresDeleteConditionValue(row.operator);
            const valueSpec = row.value ?? { sourceType: 'select', path: '' };
            const isMissingField = !row.field;
            const isMissingValue = needsValue && !isFilledParamMappingSpec(valueSpec);
            const isUnknownColumn = Boolean(row.field) && columns.length > 0 && !knownColumnValues.has(row.field);
            const rowColumnMetas =
              row.field && !knownColumnValues.has(row.field)
                ? [
                    ...parsedColumns,
                    { name: row.field, isPrimaryKey: false, dataType: '', comment: '当前表未匹配' },
                  ]
                : parsedColumns;
            const isListOperator = row.operator === 'IN' || row.operator === 'NOT IN';

            return (
              <div key={idx} className="space-y-1.5">
                {idx > 0 && (
                  <div className="flex items-center gap-2 px-1">
                    <div className="h-px flex-1 bg-border" />
                    <span className="font-mono text-[10px] font-semibold text-muted-foreground">AND</span>
                    <div className="h-px flex-1 bg-border" />
                  </div>
                )}

                <div
                  className={`space-y-1 rounded-md border bg-card px-2 py-1.5 ${
                    isMissingField || isMissingValue || isUnknownColumn
                      ? 'border-destructive/50'
                      : 'border-border/70'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <div className="w-[28%] max-w-[160px] min-w-[96px] shrink-0">
                      <ConditionColumnPicker
                        value={row.field}
                        columns={rowColumnMetas}
                        loading={loading}
                        disabled={readOnly}
                        ariaLabel={`条件 ${idx + 1} 字段`}
                        onChange={(nextField) => handleFieldChange(idx, nextField)}
                      />
                    </div>

                    <div className="w-[88px] shrink-0">
                      <SelectField
                        value={row.operator}
                        disabled={readOnly}
                        size="sm"
                        contentClassName="min-w-[116px]"
                        onValueChange={(nextOp) => handleOperatorChange(idx, nextOp)}
                        options={operatorOptions}
                        placeholder="操作符"
                        ariaLabel={`条件 ${idx + 1} 操作符`}
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      {needsValue ? (
                        <MappingValueField
                          value={valueSpec}
                          onChange={(next) => handleValueChange(idx, next)}
                          variables={variables}
                          scriptModules={scriptModules}
                          jsPackages={jsPackages}
                          compact
                          disabled={readOnly}
                        />
                      ) : (
                        <span className="block truncate px-2 text-[11px] text-muted-foreground">
                          无需填值
                        </span>
                      )}
                    </div>

                    {!readOnly && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        title="删除该条件"
                        onClick={() => handleRemoveCondition(idx)}
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>

                  {needsValue && isListOperator && (
                    <p className="text-[11px] text-muted-foreground">
                      {row.operator} 需绑定数组变量或通过「表达式」返回数组（如 [1, 2]）
                    </p>
                  )}

                  {isUnknownColumn && (
                    <p className="text-[11px] text-destructive">字段「{row.field}」不在当前数据表列清单中</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {field.hint && <p className="text-[11px] text-muted-foreground">{field.hint}</p>}
    </div>
  );
}
