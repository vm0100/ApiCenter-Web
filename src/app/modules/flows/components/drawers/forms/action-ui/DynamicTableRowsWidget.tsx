import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { resolveConnectionOptions } from '@/app/modules/connections/api';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Label } from '@/app/shared/components/ui/label';
import { getByDotPath } from '@/app/shared/lib/connectorSchemaUtils';
import { toast } from '@/app/shared/lib/toast';
import type {
  ActionUiField,
  ConnectorSelectOption,
  JsPackageDto,
  ParamMappingSpec,
  ScriptModuleDto,
  VariableTreeNode,
} from '@/app/shared/types/apicenter';
import { MappingValueField, ParamMappingEditor } from '../../../expression/ParamMappingEditor';
import { asRecord, isParamMappingSpec } from './shared';

type RowsInputMode = 'array' | 'fields';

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

function isEffectiveFieldSpec(spec: ParamMappingSpec): boolean {
  switch (spec.sourceType) {
    case 'const':
      return spec.value !== undefined;
    case 'select':
      return spec.path.trim().length > 0;
    case 'script':
      return spec.expression.trim().length > 0;
    case 'template':
      return spec.template.trim().length > 0;
    default:
      return true;
  }
}

function extractCommittedProperties(rawValue: unknown): Record<string, ParamMappingSpec> {
  if (!Array.isArray(rawValue) || rawValue.length === 0) return {};
  const first = rawValue[0];
  if (!isParamMappingSpec(first) || first.sourceType !== 'object') return {};
  return { ...(first.properties ?? {}) };
}

function inferInitialMode(rawValue: unknown): RowsInputMode {
  return Array.isArray(rawValue) ? 'fields' : 'array';
}

export function DynamicTableRowsWidget({
  field,
  value,
  onChange,
  props,
  connectionCode,
  config,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
}: {
  field: ActionUiField;
  value: unknown;
  onChange: (next: unknown) => void;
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
  const actionMode = props.mode === 'update' ? 'update' : 'insert';
  const rawTable = getByDotPath(config, dependsOnBindPath);
  const tableName = typeof rawTable === 'string' ? rawTable.trim() : '';

  const [inputMode, setInputMode] = useState<RowsInputMode>(() => inferInitialMode(value));
  const [columns, setColumns] = useState<ConnectorSelectOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [draftSpecs, setDraftSpecs] = useState<Record<string, ParamMappingSpec>>({});

  useEffect(() => {
    setDraftSpecs({});
  }, [connectionCode, tableName]);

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

  const parsedColumns = useMemo(() => columns.map(parseColumnMeta), [columns]);
  const committedProps = useMemo(() => extractCommittedProperties(value), [value]);

  const displayColumns = useMemo(() => {
    const knownNames = new Set(parsedColumns.map((c) => c.name));
    const extras: ParsedColumnMeta[] = [];
    for (const key of Object.keys(committedProps)) {
      if (!knownNames.has(key)) {
        knownNames.add(key);
        extras.push({ name: key, isPrimaryKey: false, dataType: '', comment: '当前表未匹配' });
      }
    }
    return [...parsedColumns, ...extras];
  }, [parsedColumns, committedProps]);

  const schema = asRecord(props.schema);
  const schemaName = typeof schema.name === 'string' ? schema.name : 'rows';
  const schemaType = typeof schema.type === 'string' ? schema.type : 'array';

  const commitProperties = (nextProps: Record<string, ParamMappingSpec>) => {
    if (Object.keys(nextProps).length === 0) {
      onChange(undefined);
      return;
    }
    onChange([{ sourceType: 'object', properties: nextProps }]);
  };

  const handleModeSwitch = (nextMode: RowsInputMode) => {
    if (nextMode === inputMode) return;
    setInputMode(nextMode);
    setDraftSpecs({});
    if (nextMode === 'array') {
      if (!isParamMappingSpec(value)) {
        onChange({ sourceType: 'select', path: '' });
      }
      return;
    }
    if (!Array.isArray(value)) {
      onChange(undefined);
    }
  };

  const handleStartEditField = (columnName: string) => {
    setDraftSpecs((prev) => ({
      ...prev,
      [columnName]: { sourceType: 'select', path: '' },
    }));
  };

  const handleFieldChange = (columnName: string, nextSpec: ParamMappingSpec) => {
    if (isEffectiveFieldSpec(nextSpec)) {
      setDraftSpecs((prev) => {
        if (!(columnName in prev)) return prev;
        const copy = { ...prev };
        delete copy[columnName];
        return copy;
      });
      commitProperties({
        ...committedProps,
        [columnName]: nextSpec,
      });
      return;
    }

    setDraftSpecs((prev) => ({
      ...prev,
      [columnName]: nextSpec,
    }));
    if (columnName in committedProps) {
      const nextProps = { ...committedProps };
      delete nextProps[columnName];
      commitProperties(nextProps);
    }
  };

  const handleClearField = (columnName: string) => {
    setDraftSpecs((prev) => {
      if (!(columnName in prev)) return prev;
      const copy = { ...prev };
      delete copy[columnName];
      return copy;
    });
    if (columnName in committedProps) {
      const nextProps = { ...committedProps };
      delete nextProps[columnName];
      commitProperties(nextProps);
    }
  };

  const arraySpec: ParamMappingSpec = isParamMappingSpec(value)
    ? value
    : { sourceType: 'select', path: '' };
  const committedCount = Object.keys(committedProps).length;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Label className="text-xs text-muted-foreground">
            {field.label} {field.required && <span className="text-destructive">*</span>}
          </Label>
          <Badge variant="outline" className="font-mono text-[10px]">
            {schemaType}
          </Badge>
        </div>

        <div className="inline-flex items-center rounded-md border border-border bg-muted/40 p-0.5">
          <button
            type="button"
            disabled={readOnly}
            onClick={() => handleModeSwitch('array')}
            className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
              inputMode === 'array'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            绑定数组
          </button>
          <button
            type="button"
            disabled={readOnly}
            onClick={() => handleModeSwitch('fields')}
            className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
              inputMode === 'fields'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            按表字段映射
          </button>
        </div>
      </div>

      {inputMode === 'array' ? (
        <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-foreground">
              <span className="h-2 w-2 rounded-full border-2 border-emerald-500" />
              {schemaName}
            </span>
          </div>
          <ParamMappingEditor
            value={arraySpec}
            onChange={(next) => onChange(next)}
            variables={variables}
            scriptModules={scriptModules}
            jsPackages={jsPackages}
            compact
          />
          {field.hint && <p className="text-[11px] text-muted-foreground">{field.hint}</p>}
        </div>
      ) : !tableName ? (
        <div className="rounded-md border border-dashed border-border bg-muted/20 px-3 py-4 text-center text-xs text-muted-foreground">
          请先选择目标数据表，再按字段映射
        </div>
      ) : (
        <div className="space-y-2 rounded-lg border border-border bg-muted/15 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground">
              已写入 <span className="font-mono font-medium text-foreground">{committedCount}</span> 个字段（未设置的字段不写入 DSL）
            </span>
            {!readOnly && (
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
          </div>

          {actionMode === 'update' && (
            <p className="text-[11px] text-muted-foreground">
              更新模式：每条记录必须设置主键列（[PK]）及至少一个待更新字段；需置空请选择「置空 (NULL)」或在表达式中返回 null。
            </p>
          )}

          {loading && displayColumns.length === 0 ? (
            <div className="py-4 text-center text-xs text-muted-foreground">正在加载表字段...</div>
          ) : displayColumns.length === 0 ? (
            <div className="py-4 text-center text-xs text-muted-foreground">未读取到表字段元数据</div>
          ) : (
            <div className="space-y-1.5">
              {displayColumns.map((col) => {
                const isCommitted = col.name in committedProps;
                const activeSpec = committedProps[col.name] ?? draftSpecs[col.name];
                const isEditing = Boolean(activeSpec);

                return (
                  <div
                    key={col.name}
                    className={`rounded-md border px-2 py-1.5 ${
                      isCommitted ? 'border-border bg-background' : 'border-dashed border-border/70 bg-muted/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-mono text-xs font-medium text-foreground">
                          {col.name}
                        </span>
                        {col.isPrimaryKey && (
                          <Badge variant={actionMode === 'update' ? 'warning' : 'secondary'} className="px-1 py-0 font-mono text-[10px]">
                            PK
                          </Badge>
                        )}
                        {col.dataType && (
                          <span className="truncate font-mono text-[10px] text-muted-foreground">
                            {col.dataType}
                          </span>
                        )}
                        {col.comment && (
                          <span className="truncate text-[10px] text-muted-foreground">
                            {col.comment}
                          </span>
                        )}
                      </div>

                      {!readOnly && (
                        isEditing ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            title="清除字段（不写入 DSL）"
                            onClick={() => handleClearField(col.name)}
                            className="shrink-0 text-muted-foreground hover:text-destructive"
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => handleStartEditField(col.name)}
                            className="shrink-0 text-primary hover:bg-primary/10 hover:text-primary"
                          >
                            设置
                          </Button>
                        )
                      )}
                    </div>

                    {isEditing && activeSpec && (
                      <div className="mt-1.5">
                        <MappingValueField
                          value={activeSpec}
                          onChange={(next) => handleFieldChange(col.name, next)}
                          variables={variables}
                          scriptModules={scriptModules}
                          jsPackages={jsPackages}
                          label={col.name}
                          compact
                          disabled={readOnly}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
