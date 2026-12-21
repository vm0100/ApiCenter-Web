import { type UIEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  analyzeConnectionAction,
  resolveConnectionOptions,
} from '@/app/modules/connections/api';
import { LightCodeEditor } from '@/app/shared/editor';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Checkbox } from '@/app/shared/components/ui/checkbox';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/app/shared/components/ui/popover';
import { SelectField } from '@/app/shared/components/ui/select-field';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/app/shared/components/ui/table';
import { Textarea } from '@/app/shared/components/ui/textarea';
import {
  DELETE_CONDITION_OPERATORS,
  evaluateVisibleWhen,
  getByDotPath,
  isFilledParamMappingSpec,
  requiresDeleteConditionValue,
  setByDotPath,
} from '@/app/shared/lib/connectorSchemaUtils';
import { toast } from '@/app/shared/lib/toast';
import type {
  ActionUiField,
  ActionUiSchema,
  ActionUiSection,
  ConnectorActionDiagnostic,
  ConnectorSelectOption,
  JsPackageDto,
  ParamMappingSpec,
  ScriptModuleDto,
  VariableTreeNode,
} from '@/app/shared/types/apicenter';
import { MappingValueField, ParamMappingEditor } from '../../expression/ParamMappingEditor';

interface ActionUiSchemaRendererProps {
  connectionCode: string;
  actionCode: string;
  uiSchema: ActionUiSchema;
  config: Record<string, unknown>;
  onUpdateConfig: (updater: (draft: Record<string, unknown>) => Record<string, unknown>) => void;
  variables: VariableTreeNode[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  readOnly?: boolean;
}

interface PredefinedParamRow {
  name: string;
  in: 'path' | 'query' | 'header';
  type: string;
  required?: boolean;
  lockedMeta?: boolean;
}

const LOCATION_OPTIONS = [
  { value: 'header', label: 'header' },
  { value: 'query', label: 'query' },
  { value: 'path', label: 'path' },
];

function isParamMappingSpec(val: unknown): val is ParamMappingSpec {
  return Boolean(
    val &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      typeof (val as { sourceType?: unknown }).sourceType === 'string',
  );
}

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

export function ActionUiSchemaRenderer({
  connectionCode,
  actionCode,
  uiSchema,
  config,
  onUpdateConfig,
  variables,
  scriptModules,
  jsPackages,
  readOnly = false,
}: ActionUiSchemaRendererProps) {
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const initial: Record<string, boolean> = {};
    for (const sec of uiSchema.sections) {
      if (sec.collapsible && sec.defaultCollapsed) {
        initial[sec.key] = true;
      }
    }
    setCollapsedSections(initial);
  }, [connectionCode, actionCode, uiSchema]);

  return (
    <div className="space-y-4">
      {uiSchema.sections.map((section) => (
        <UiSectionBlock
          key={section.key}
          section={section}
          collapsed={Boolean(collapsedSections[section.key])}
          onToggleCollapse={() =>
            setCollapsedSections((prev) => ({ ...prev, [section.key]: !prev[section.key] }))
          }
          connectionCode={connectionCode}
          actionCode={actionCode}
          config={config}
          onUpdateConfig={onUpdateConfig}
          variables={variables}
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          readOnly={readOnly}
        />
      ))}
    </div>
  );
}

function UiSectionBlock({
  section,
  collapsed,
  onToggleCollapse,
  connectionCode,
  actionCode,
  config,
  onUpdateConfig,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
}: {
  section: ActionUiSection;
  collapsed: boolean;
  onToggleCollapse: () => void;
  connectionCode: string;
  actionCode: string;
  config: Record<string, unknown>;
  onUpdateConfig: (updater: (draft: Record<string, unknown>) => Record<string, unknown>) => void;
  variables: VariableTreeNode[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  readOnly: boolean;
}) {
  const visibleFields = section.fields.filter((f) => evaluateVisibleWhen(f.visibleWhen, config));
  if (visibleFields.length === 0) return null;

  return (
    <section className="space-y-3 border-t border-border/70 pt-3.5 first:border-t-0 first:pt-0">
      {section.title && (
        section.collapsible ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="flex w-full items-center gap-1.5 text-left text-xs font-semibold text-foreground hover:text-primary"
          >
            {collapsed ? (
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
            )}
            <span>{section.title}</span>
          </button>
        ) : (
          <div className="text-xs font-semibold text-foreground">{section.title}</div>
        )
      )}

      {!collapsed && (
        <div className="space-y-3.5">
          {visibleFields.map((field) => (
            <UiFieldWidget
              key={field.bindPath}
              field={field}
              connectionCode={connectionCode}
              actionCode={actionCode}
              config={config}
              onUpdateConfig={onUpdateConfig}
              variables={variables}
              scriptModules={scriptModules}
              jsPackages={jsPackages}
              readOnly={readOnly}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function UiFieldWidget({
  field,
  connectionCode,
  actionCode,
  config,
  onUpdateConfig,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
}: {
  field: ActionUiField;
  connectionCode: string;
  actionCode: string;
  config: Record<string, unknown>;
  onUpdateConfig: (updater: (draft: Record<string, unknown>) => Record<string, unknown>) => void;
  variables: VariableTreeNode[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  readOnly: boolean;
}) {
  const value = getByDotPath(config, field.bindPath) ?? field.defaultValue;
  const props = asRecord(field.props);

  const setFieldValue = useCallback(
    (nextVal: unknown) => {
      onUpdateConfig((prev) => setByDotPath(prev, field.bindPath, nextVal));
    },
    [field.bindPath, onUpdateConfig],
  );

  switch (field.controlType) {
    case 'code_editor':
      return (
        <CodeEditorWidget
          field={field}
          value={typeof value === 'string' ? value : ''}
          onChange={setFieldValue}
          props={props}
          connectionCode={connectionCode}
          actionCode={actionCode}
          config={config}
          onUpdateConfig={onUpdateConfig}
          readOnly={readOnly}
        />
      );

    case 'param_mapping_list':
      return (
        <ParamMappingListWidget
          field={field}
          mapValue={asRecord(value)}
          onChangeMap={setFieldValue}
          props={props}
          variables={variables}
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          readOnly={readOnly}
        />
      );

    case 'param_mapping_table':
      return (
        <ParamMappingTableWidget
          field={field}
          apiParamsValue={asRecord(value)}
          onChangeApiParams={setFieldValue}
          props={props}
          variables={variables}
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          readOnly={readOnly}
        />
      );

    case 'body_mapper':
      return (
        <BodyMapperWidget
          field={field}
          value={isParamMappingSpec(value) ? value : { sourceType: 'select', path: '' }}
          onChange={setFieldValue}
          props={props}
          variables={variables}
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          readOnly={readOnly}
        />
      );

    case 'key_value':
      return (
        <KeyValueWidget
          field={field}
          mapValue={asRecord(value)}
          onChangeMap={setFieldValue}
          variables={variables}
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          readOnly={readOnly}
        />
      );

    case 'dynamic_select':
      return (
        <DynamicSelectWidget
          field={field}
          value={value !== undefined && value !== null ? String(value) : ''}
          onChange={setFieldValue}
          onUpdateConfig={onUpdateConfig}
          props={props}
          connectionCode={connectionCode}
          settingsContext={asRecord(config.settings)}
          readOnly={readOnly}
        />
      );

    case 'dynamic_field_conditions':
      return (
        <DynamicFieldConditionsWidget
          field={field}
          conditionsValue={value}
          onChangeConditions={setFieldValue}
          props={props}
          connectionCode={connectionCode}
          config={config}
          variables={variables}
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          readOnly={readOnly}
        />
      );

    case 'select': {
      const rawOptions = Array.isArray(props.options) ? props.options : [];
      const selectOptions = rawOptions.map((opt) =>
        typeof opt === 'string'
          ? { value: opt, label: opt }
          : {
              value: String(asRecord(opt).value ?? ''),
              label: String(asRecord(opt).label ?? asRecord(opt).value ?? ''),
            },
      );
      return (
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <Label className="w-20 shrink-0 text-xs text-muted-foreground">
              {field.label} {field.required && <span className="text-destructive">*</span>}
            </Label>
            <div className="min-w-0 flex-1">
              <SelectField
                value={value !== undefined && value !== null ? String(value) : ''}
                disabled={readOnly}
                onValueChange={(next) => setFieldValue(next)}
                options={selectOptions}
              />
            </div>
          </div>
          {field.hint && <p className="pl-[92px] text-[11px] text-muted-foreground">{field.hint}</p>}
        </div>
      );
    }

    case 'boolean':
      return (
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <Label
              htmlFor={`ui-${field.bindPath}`}
              className="w-20 shrink-0 cursor-pointer text-xs text-muted-foreground"
            >
              {field.label}
            </Label>
            <div className="flex min-w-0 flex-1 items-center">
              <Checkbox
                id={`ui-${field.bindPath}`}
                checked={Boolean(value)}
                disabled={readOnly}
                onCheckedChange={(checked) => setFieldValue(Boolean(checked))}
              />
            </div>
          </div>
          {field.hint && <p className="pl-[92px] text-[11px] text-muted-foreground">{field.hint}</p>}
        </div>
      );

    case 'number':
      return (
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <Label className="w-20 shrink-0 text-xs text-muted-foreground">
              {field.label} {field.required && <span className="text-destructive">*</span>}
            </Label>
            <div className="min-w-0 flex-1">
              <Input
                type="number"
                disabled={readOnly}
                value={value !== undefined && value !== null ? String(value) : ''}
                onChange={(e) => setFieldValue(e.target.value === '' ? undefined : Number(e.target.value))}
                className="font-mono"
              />
            </div>
          </div>
          {field.hint && <p className="pl-[92px] text-[11px] text-muted-foreground">{field.hint}</p>}
        </div>
      );

    case 'textarea':
      return (
        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">
            {field.label} {field.required && <span className="text-destructive">*</span>}
          </Label>
          <Textarea
            rows={Number(props.rows ?? 3)}
            disabled={readOnly}
            value={value !== undefined && value !== null ? String(value) : ''}
            onChange={(e) => setFieldValue(e.target.value)}
            placeholder={typeof props.placeholder === 'string' ? props.placeholder : undefined}
          />
          {field.hint && <p className="text-[11px] text-muted-foreground">{field.hint}</p>}
        </div>
      );

    default:
      return (
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <Label className="w-20 shrink-0 text-xs text-muted-foreground">
              {field.label} {field.required && <span className="text-destructive">*</span>}
            </Label>
            <div className="min-w-0 flex-1">
              <Input
                disabled={readOnly}
                value={value !== undefined && value !== null ? String(value) : ''}
                onChange={(e) => setFieldValue(e.target.value)}
                placeholder={typeof props.placeholder === 'string' ? props.placeholder : undefined}
                className="font-mono"
              />
            </div>
          </div>
          {field.hint && <p className="pl-[92px] text-[11px] text-muted-foreground">{field.hint}</p>}
        </div>
      );
  }
}

function CodeEditorWidget({
  field,
  value,
  onChange,
  props,
  connectionCode,
  actionCode,
  config,
  onUpdateConfig,
  readOnly,
}: {
  field: ActionUiField;
  value: string;
  onChange: (next: string) => void;
  props: Record<string, unknown>;
  connectionCode: string;
  actionCode: string;
  config: Record<string, unknown>;
  onUpdateConfig: (updater: (draft: Record<string, unknown>) => Record<string, unknown>) => void;
  readOnly: boolean;
}) {
  const [analyzing, setAnalyzing] = useState(false);
  const [diagnostics, setDiagnostics] = useState<ConnectorActionDiagnostic[]>([]);

  const completionCfg = asRecord(props.completion);
  const sourceBindPath =
    typeof completionCfg.sourceBindPath === 'string' ? completionCfg.sourceBindPath : 'inputs.params';
  const declaredParamNamesKey = JSON.stringify(
    Object.keys(asRecord(getByDotPath(config, sourceBindPath))),
  );
  const sqlCompletionContext = useMemo(
    () => ({ sqlParams: JSON.parse(declaredParamNamesKey) as string[] }),
    [declaredParamNamesKey],
  );

  const serverAnalyzeCfg = asRecord(props.serverAnalyze);
  const analyzeEnabled = Boolean(serverAnalyzeCfg.enabled);
  const analyzeLabel =
    typeof serverAnalyzeCfg.actionLabel === 'string' ? serverAnalyzeCfg.actionLabel : '识别 SQL 参数';
  const targetBindPath =
    typeof serverAnalyzeCfg.targetBindPath === 'string'
      ? serverAnalyzeCfg.targetBindPath
      : 'inputs.params';

  const handleAnalyze = async () => {
    setAnalyzing(true);
    try {
      const settingsPayload = {
        ...asRecord(config.settings),
        [field.bindPath.startsWith('settings.') ? field.bindPath.slice('settings.'.length) : 'sql']: value,
      };
      const result = await analyzeConnectionAction(connectionCode, actionCode, settingsPayload);
      setDiagnostics(result.diagnostics ?? []);

      const detected = result.detectedParameters ?? [];
      if (detected.length > 0) {
        onUpdateConfig((prev) => {
          const existingMap = { ...asRecord(getByDotPath(prev, targetBindPath)) };
          let addedCount = 0;
          for (const paramName of detected) {
            if (!existingMap[paramName]) {
              existingMap[paramName] = { sourceType: 'select', path: '' } satisfies ParamMappingSpec;
              addedCount++;
            }
          }
          if (addedCount > 0) {
            toast.success(`已补充 ${addedCount} 个 SQL 参数映射`);
          } else {
            toast.info('SQL 参数已全部存在映射');
          }
          return setByDotPath(prev, targetBindPath, existingMap);
        });
      } else if ((result.diagnostics ?? []).length === 0) {
        toast.info('未检测到 @param 参数');
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-2">
      <LightCodeEditor
        value={value}
        readOnly={readOnly}
        onChange={(next) => {
          onChange(next);
          if (diagnostics.length > 0) setDiagnostics([]);
        }}
        headerTitle={field.label}
        language={typeof props.language === 'string' ? props.language.toUpperCase() : 'SQL'}
        rows={Number(props.minLines ?? 5)}
        placeholder={typeof props.placeholder === 'string' ? props.placeholder : undefined}
        completionContext={sqlCompletionContext}
        headerAfterCopy={
          analyzeEnabled && !readOnly ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={analyzing}
              onClick={handleAnalyze}
              className="text-primary hover:bg-primary/10 hover:text-primary"
            >
              <Sparkles className="h-3 w-3" />
              {analyzing ? '识别中...' : analyzeLabel}
            </Button>
          ) : undefined
        }
      />

      {diagnostics.length > 0 && (
        <div className="space-y-1.5 rounded-md border border-border bg-muted/30 p-2.5 text-xs">
          {diagnostics.map((d, idx) => (
            <div
              key={`${d.code}-${idx}`}
              className={`flex items-start gap-2 ${
                d.severity === 'error' ? 'text-destructive' : 'text-amber-600'
              }`}
            >
              {d.severity === 'error' ? (
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              )}
              <span>
                <span className="font-mono font-semibold">[{d.code}]</span> {d.message}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ParamMappingListWidget({
  field,
  mapValue,
  onChangeMap,
  props,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
}: {
  field: ActionUiField;
  mapValue: Record<string, unknown>;
  onChangeMap: (next: Record<string, ParamMappingSpec>) => void;
  props: Record<string, unknown>;
  variables: VariableTreeNode[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  readOnly: boolean;
}) {
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draftKeyName, setDraftKeyName] = useState('');
  const allowManualAdd = props.allowManualAdd !== false;

  const entries: Array<[string, ParamMappingSpec]> = Object.entries(mapValue).map(([k, v]) => [
    k,
    isParamMappingSpec(v) ? v : { sourceType: 'const', value: v ?? '' },
  ]);

  const commitRename = (oldKey: string) => {
    const trimmed = draftKeyName.trim();
    setEditingKey(null);
    if (!trimmed || trimmed === oldKey) return;
    if (trimmed in mapValue) {
      toast.warning(`参数 '${trimmed}' 已存在`);
      return;
    }
    const next: Record<string, ParamMappingSpec> = {};
    for (const [k, spec] of entries) {
      next[k === oldKey ? trimmed : k] = spec;
    }
    onChangeMap(next);
  };

  const handleAddParam = () => {
    let idx = entries.length + 1;
    let nextKey = `param${idx}`;
    while (nextKey in mapValue) {
      idx++;
      nextKey = `param${idx}`;
    }
    const next: Record<string, ParamMappingSpec> = {};
    for (const [k, spec] of entries) next[k] = spec;
    next[nextKey] = { sourceType: 'select', path: '' };
    onChangeMap(next);
  };

  const handleRemove = (targetKey: string) => {
    const next: Record<string, ParamMappingSpec> = {};
    for (const [k, spec] of entries) {
      if (k !== targetKey) next[k] = spec;
    }
    onChangeMap(next);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{field.label}</span>
        {!readOnly && allowManualAdd && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={handleAddParam}
            className="text-primary hover:bg-primary/10 hover:text-primary"
          >
            <Plus className="h-3 w-3" />
            添加参数
          </Button>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="rounded-md border border-dashed border-border py-3.5 text-center text-[11.5px] text-muted-foreground">
          暂无参数映射，点击右上角「添加参数」声明运行参数
        </div>
      ) : (
        <div className="space-y-2.5">
          {entries.map(([paramKey, paramSpec]) => (
            <div key={paramKey} className="space-y-1.5 rounded-md border border-border/70 bg-muted/20 p-2.5">
              <div className="flex items-center justify-between gap-2">
                {editingKey === paramKey && !readOnly ? (
                  <Input
                    size="sm"
                    autoFocus
                    value={draftKeyName}
                    onChange={(e) => setDraftKeyName(e.target.value)}
                    onBlur={() => commitRename(paramKey)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename(paramKey);
                      if (e.key === 'Escape') setEditingKey(null);
                    }}
                    className="h-6 w-48 font-mono text-xs"
                  />
                ) : (
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => {
                      if (readOnly) return;
                      setEditingKey(paramKey);
                      setDraftKeyName(paramKey);
                    }}
                    className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-foreground hover:text-primary"
                    title={readOnly ? paramKey : '点击重命名参数'}
                  >
                    <span className="h-2 w-2 rounded-full border-2 border-emerald-500" />
                    {paramKey}
                  </button>
                )}

                {!readOnly && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => handleRemove(paramKey)}
                    className="text-muted-foreground hover:text-destructive"
                    title="移除参数"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>

              <ParamMappingEditor
                scriptModules={scriptModules}
                jsPackages={jsPackages}
                value={paramSpec}
                onChange={(nextVal) => {
                  const next: Record<string, ParamMappingSpec> = {};
                  for (const [k, spec] of entries) {
                    next[k] = k === paramKey ? nextVal : spec;
                  }
                  onChangeMap(next);
                }}
                variables={variables}
                compact
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ParamMappingTableWidget({
  field,
  apiParamsValue,
  onChangeApiParams,
  props,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
}: {
  field: ActionUiField;
  apiParamsValue: Record<string, unknown>;
  onChangeApiParams: (next: Record<string, Record<string, ParamMappingSpec>>) => void;
  props: Record<string, unknown>;
  variables: VariableTreeNode[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  readOnly: boolean;
}) {
  const predefined = useMemo<PredefinedParamRow[]>(() => {
    if (!Array.isArray(props.predefinedRows)) return [];
    return props.predefinedRows
      .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
      .map((r) => ({
        name: String(r.name ?? ''),
        in: (r.in === 'path' || r.in === 'header' || r.in === 'query' ? r.in : 'query') as
          | 'path'
          | 'query'
          | 'header',
        type: String(r.type ?? 'string'),
        required: Boolean(r.required),
        lockedMeta: Boolean(r.lockedMeta),
      }))
      .filter((r) => Boolean(r.name));
  }, [props.predefinedRows]);

  const rows = useMemo(() => {
    const result: Array<PredefinedParamRow & { value: ParamMappingSpec; isCustom: boolean }> = [];
    const seen = new Set<string>();

    const readSpec = (loc: 'path' | 'query' | 'header', name: string): ParamMappingSpec => {
      const bucket = asRecord(apiParamsValue[loc]);
      const raw = bucket[name];
      return isParamMappingSpec(raw) ? raw : { sourceType: 'select', path: '' };
    };

    for (const row of predefined) {
      seen.add(`${row.in}:${row.name}`);
      result.push({
        ...row,
        value: readSpec(row.in, row.name),
        isCustom: false,
      });
    }

    for (const loc of ['header', 'query', 'path'] as const) {
      const bucket = asRecord(apiParamsValue[loc]);
      for (const [name, raw] of Object.entries(bucket)) {
        if (seen.has(`${loc}:${name}`)) continue;
        result.push({
          name,
          in: loc,
          type: 'string',
          required: false,
          lockedMeta: false,
          value: isParamMappingSpec(raw) ? raw : { sourceType: 'select', path: '' },
          isCustom: true,
        });
      }
    }

    return result;
  }, [predefined, apiParamsValue]);

  const allowAddCustomRow = props.allowAddCustomRow !== false;

  const updateRowValue = (loc: 'path' | 'query' | 'header', name: string, spec: ParamMappingSpec) => {
    const next = {
      path: { ...(asRecord(apiParamsValue.path) as Record<string, ParamMappingSpec>) },
      query: { ...(asRecord(apiParamsValue.query) as Record<string, ParamMappingSpec>) },
      header: { ...(asRecord(apiParamsValue.header) as Record<string, ParamMappingSpec>) },
    };
    next[loc][name] = spec;
    onChangeApiParams(next);
  };

  const addCustomRow = () => {
    const next = {
      path: { ...(asRecord(apiParamsValue.path) as Record<string, ParamMappingSpec>) },
      query: { ...(asRecord(apiParamsValue.query) as Record<string, ParamMappingSpec>) },
      header: { ...(asRecord(apiParamsValue.header) as Record<string, ParamMappingSpec>) },
    };
    let idx = Object.keys(next.query).length + 1;
    let name = `param${idx}`;
    while (name in next.query) {
      idx++;
      name = `param${idx}`;
    }
    next.query[name] = { sourceType: 'select', path: '' };
    onChangeApiParams(next);
  };

  const removeCustomRow = (loc: 'path' | 'query' | 'header', name: string) => {
    const next = {
      path: { ...(asRecord(apiParamsValue.path) as Record<string, ParamMappingSpec>) },
      query: { ...(asRecord(apiParamsValue.query) as Record<string, ParamMappingSpec>) },
      header: { ...(asRecord(apiParamsValue.header) as Record<string, ParamMappingSpec>) },
    };
    delete next[loc][name];
    onChangeApiParams(next);
  };

  const changeCustomRowMeta = (
    oldLoc: 'path' | 'query' | 'header',
    oldName: string,
    newLoc: 'path' | 'query' | 'header',
    newName: string,
    spec: ParamMappingSpec,
  ) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const next = {
      path: { ...(asRecord(apiParamsValue.path) as Record<string, ParamMappingSpec>) },
      query: { ...(asRecord(apiParamsValue.query) as Record<string, ParamMappingSpec>) },
      header: { ...(asRecord(apiParamsValue.header) as Record<string, ParamMappingSpec>) },
    };
    delete next[oldLoc][oldName];
    next[newLoc][trimmed] = spec;
    onChangeApiParams(next);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{field.label}</span>
        {!readOnly && allowAddCustomRow && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={addCustomRow}
            className="text-primary hover:bg-primary/10 hover:text-primary"
          >
            <Plus className="h-3 w-3" />
            添加参数
          </Button>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-md border border-dashed border-border py-3.5 text-center text-[11.5px] text-muted-foreground">
          当前接口未定义请求参数
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="w-[120px]">参数名称</TableHead>
                <TableHead className="w-[90px]">位置</TableHead>
                <TableHead className="w-[70px]">类型</TableHead>
                <TableHead>字段来源</TableHead>
                <TableHead className="w-[44px] text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={`${row.in}:${row.name}`}>
                  <TableCell className="font-mono text-xs">
                    {row.isCustom && !readOnly ? (
                      <Input
                        size="sm"
                        defaultValue={row.name}
                        onBlur={(e) => {
                          if (e.target.value.trim() !== row.name) {
                            changeCustomRowMeta(row.in, row.name, row.in, e.target.value, row.value);
                          }
                        }}
                        className="h-7 font-mono text-xs"
                      />
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        {row.name}
                        {row.required && <span className="text-destructive">*</span>}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {row.isCustom && !readOnly ? (
                      <SelectField
                        size="sm"
                        value={row.in}
                        onValueChange={(nextLoc) =>
                          changeCustomRowMeta(
                            row.in,
                            row.name,
                            nextLoc as 'path' | 'query' | 'header',
                            row.name,
                            row.value,
                          )
                        }
                        options={LOCATION_OPTIONS}
                      />
                    ) : (
                      <Badge variant="secondary" className="font-mono">
                        {row.in}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-[11px] text-muted-foreground">{row.type}</TableCell>
                  <TableCell>
                    <MappingValueField
                      value={row.value}
                      disabled={readOnly}
                      expectedType={row.type}
                      onChange={(nextSpec) => updateRowValue(row.in, row.name, nextSpec)}
                      variables={variables}
                      scriptModules={scriptModules}
                      jsPackages={jsPackages}
                      compact
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    {row.isCustom && !readOnly ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => removeCustomRow(row.in, row.name)}
                        className="text-muted-foreground hover:text-destructive"
                        title="删除参数"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    ) : (
                      <span className="text-[11px] text-muted-foreground">--</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function BodyMapperWidget({
  field,
  value,
  onChange,
  props,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
}: {
  field: ActionUiField;
  value: ParamMappingSpec;
  onChange: (next: ParamMappingSpec) => void;
  props: Record<string, unknown>;
  variables: VariableTreeNode[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  readOnly: boolean;
}) {
  const schema = asRecord(props.schema);
  const schemaType = typeof schema.type === 'string' ? schema.type : 'object';
  const schemaProps = asRecord(schema.properties);
  const schemaFieldNames = Object.keys(schemaProps);

  const expandObjectMapping = () => {
    const nextProps: Record<string, ParamMappingSpec> = {};
    for (const k of schemaFieldNames) {
      nextProps[k] = { sourceType: 'select', path: '' };
    }
    onChange({ sourceType: 'object', properties: nextProps });
  };

  return (
    <div className="space-y-2.5 rounded-lg border border-border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-foreground">
            <span className="h-2 w-2 rounded-full border-2 border-emerald-500" />
            {typeof schema.name === 'string' ? schema.name : field.label}
          </span>
          <Badge variant="outline" className="font-mono text-[10px]">
            {schemaType}
          </Badge>
        </div>

        {!readOnly && schemaFieldNames.length > 0 && value.sourceType !== 'object' && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={expandObjectMapping}
            className="text-primary hover:bg-primary/10 hover:text-primary"
          >
            按 Schema 展开字段 ({schemaFieldNames.length})
          </Button>
        )}
      </div>

      {schemaFieldNames.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {schemaFieldNames.map((k) => {
            const propType = String(asRecord(schemaProps[k]).type ?? 'any');
            return (
              <Badge key={k} variant="secondary" className="font-mono text-[10px]">
                {k}: {propType}
              </Badge>
            );
          })}
        </div>
      )}

      <ParamMappingEditor
        value={value}
        onChange={onChange}
        variables={variables}
        scriptModules={scriptModules}
        jsPackages={jsPackages}
        compact
      />
      {field.hint && <p className="text-[11px] text-muted-foreground">{field.hint}</p>}
    </div>
  );
}

function KeyValueWidget({
  field,
  mapValue,
  onChangeMap,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
}: {
  field: ActionUiField;
  mapValue: Record<string, unknown>;
  onChangeMap: (next: Record<string, ParamMappingSpec>) => void;
  variables: VariableTreeNode[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  readOnly: boolean;
}) {
  return (
    <ParamMappingListWidget
      field={field}
      mapValue={mapValue}
      onChangeMap={onChangeMap}
      props={{ allowManualAdd: true }}
      variables={variables}
      scriptModules={scriptModules}
      jsPackages={jsPackages}
      readOnly={readOnly}
    />
  );
}

const DYNAMIC_SELECT_PAGE_SIZE = 20;

function stripSchemaPrefix(raw: string): string {
  const idx = raw.lastIndexOf('.');
  return idx >= 0 && idx < raw.length - 1 ? raw.slice(idx + 1) : raw;
}

function DynamicSelectWidget({
  field,
  value,
  onChange,
  onUpdateConfig,
  props,
  connectionCode,
  settingsContext,
  readOnly,
}: {
  field: ActionUiField;
  value: string;
  onChange: (next: string) => void;
  onUpdateConfig: (updater: (draft: Record<string, unknown>) => Record<string, unknown>) => void;
  props: Record<string, unknown>;
  connectionCode: string;
  settingsContext: Record<string, unknown>;
  readOnly: boolean;
}) {
  const optionKey = typeof props.optionKey === 'string' ? props.optionKey : '';
  const clearPathsOnChange = Array.isArray(props.clearPathsOnChange)
    ? props.clearPathsOnChange.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    : [];
  const [open, setOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [options, setOptions] = useState<ConnectorSelectOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const requestIdRef = useRef(0);

  const selfSettingKey = field.bindPath.startsWith('settings.')
    ? field.bindPath.slice('settings.'.length)
    : null;
  const filteredSettingsContextJson = useMemo(() => {
    if (!selfSettingKey) return JSON.stringify(settingsContext);
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(settingsContext)) {
      if (k !== selfSettingKey) next[k] = v;
    }
    return JSON.stringify(next);
  }, [selfSettingKey, settingsContext]);

  const stableSettingsContext = useMemo(
    () => JSON.parse(filteredSettingsContextJson) as Record<string, unknown>,
    [filteredSettingsContextJson],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchPage = useCallback(
    async (offset: number, keyword: string, append: boolean) => {
      if (!connectionCode || !optionKey) {
        setOptions([]);
        setHasMore(false);
        return;
      }

      const requestId = ++requestIdRef.current;
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }

      try {
        const queryContext: Record<string, unknown> = {
          ...stableSettingsContext,
          offset,
          limit: DYNAMIC_SELECT_PAGE_SIZE + 1,
        };
        if (keyword) {
          queryContext.keyword = keyword;
        }
        const list = await resolveConnectionOptions(connectionCode, optionKey, queryContext, false);
        if (requestId !== requestIdRef.current) return;

        const nextHasMore = list.length > DYNAMIC_SELECT_PAGE_SIZE;
        const pageItems = nextHasMore ? list.slice(0, DYNAMIC_SELECT_PAGE_SIZE) : list;
        setHasMore(nextHasMore);
        setOptions((prev) => {
          if (!append) return pageItems;
          const seen = new Set(prev.map((item) => item.value));
          const merged = [...prev];
          for (const item of pageItems) {
            if (!seen.has(item.value)) {
              seen.add(item.value);
              merged.push(item);
            }
          }
          return merged;
        });
      } catch (e) {
        if (requestId === requestIdRef.current) {
          toast.error(e instanceof Error ? e.message : String(e));
        }
      } finally {
        if (requestId === requestIdRef.current) {
          if (append) {
            setLoadingMore(false);
          } else {
            setLoading(false);
          }
        }
      }
    },
    [connectionCode, optionKey, stableSettingsContext],
  );

  useEffect(() => {
    void fetchPage(0, debouncedKeyword, false);
  }, [fetchPage, debouncedKeyword]);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );
  const selectedLabel = selectedOption ? selectedOption.label : value ? stripSchemaPrefix(value) : '';
  const selectedDescription = selectedOption?.description ?? null;

  const handleSelectOption = (next: string) => {
    setOpen(false);
    if (clearPathsOnChange.length === 0 || next === value) {
      onChange(next);
      return;
    }

    onUpdateConfig((prev) => {
      let updated = setByDotPath(prev, field.bindPath, next);
      for (const path of clearPathsOnChange) {
        updated = setByDotPath(updated, path, undefined);
      }
      return updated;
    });
  };

  const handleListScroll = (e: UIEvent<HTMLDivElement>) => {
    if (!hasMore || loading || loadingMore) return;
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 32) {
      void fetchPage(options.length, debouncedKeyword, true);
    }
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-3">
        <Label className="w-20 shrink-0 text-xs text-muted-foreground whitespace-nowrap">
          {field.label} {field.required && <span className="text-destructive">*</span>}
        </Label>
        <div className="min-w-0 flex-1">
          <Popover
            open={open}
            onOpenChange={(nextOpen) => {
              if (readOnly) return;
              setOpen(nextOpen);
              if (!nextOpen && searchInput) {
                setSearchInput('');
              }
            }}
          >
            <PopoverTrigger
              type="button"
              disabled={readOnly}
              aria-label={field.label}
              title={
                value
                  ? selectedDescription
                    ? `${selectedLabel} (${selectedDescription})`
                    : selectedLabel
                  : `请选择${field.label}`
              }
              className="flex h-[30px] w-full items-center justify-between gap-1.5 rounded-md border border-border bg-card pr-2 pl-2.5 text-left text-xs text-foreground transition-colors outline-none select-none hover:border-input focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
            >
              {value ? (
                <span className="flex min-w-0 flex-1 items-baseline gap-1.5 truncate">
                  <span className="truncate font-mono text-xs">{selectedLabel}</span>
                  {selectedDescription && (
                    <span className="truncate text-[11px] text-muted-foreground">{selectedDescription}</span>
                  )}
                </span>
              ) : (
                <span className="truncate text-muted-foreground">
                  {loading ? '加载选项中...' : `请选择${field.label}`}
                </span>
              )}
              <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
            </PopoverTrigger>

            <PopoverContent
              align="start"
              className="w-[var(--anchor-width)] min-w-[260px] gap-1.5 p-1.5"
            >
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
                <Input
                  size="sm"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={`搜索${field.label}或注释...`}
                  className="pl-6 text-[11px]"
                />
              </div>

              <div
                onScroll={handleListScroll}
                className="max-h-60 overflow-y-auto overscroll-contain"
              >
                {loading && options.length === 0 ? (
                  <div className="flex items-center justify-center gap-1.5 py-6 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>加载中...</span>
                  </div>
                ) : options.length === 0 ? (
                  <div className="py-6 text-center text-xs text-muted-foreground">
                    {debouncedKeyword ? '未找到匹配项' : '暂无可选项'}
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {options.map((opt) => {
                      const selected = opt.value === value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => handleSelectOption(opt.value)}
                          title={opt.description ? `${opt.label} (${opt.description})` : opt.label}
                          className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                            selected
                              ? 'bg-accent font-medium text-accent-foreground'
                              : 'hover:bg-accent/60'
                          }`}
                        >
                          <span className="flex min-w-0 flex-1 items-baseline gap-1.5 truncate">
                            <span className="shrink-0 font-mono text-xs">{opt.label}</span>
                            {opt.description && (
                              <span className="truncate text-[11px] text-muted-foreground">
                                {opt.description}
                              </span>
                            )}
                          </span>
                          {selected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                        </button>
                      );
                    })}
                    {loadingMore && (
                      <div className="flex items-center justify-center gap-1 py-1.5 text-[11px] text-muted-foreground">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span>加载更多...</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>
      {field.hint && <p className="pl-[92px] text-[11px] text-muted-foreground">{field.hint}</p>}
    </div>
  );
}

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

function DynamicFieldConditionsWidget({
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
