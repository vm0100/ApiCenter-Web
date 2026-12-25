import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Checkbox } from '@/app/shared/components/ui/checkbox';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { Textarea } from '@/app/shared/components/ui/textarea';
import {
  evaluateVisibleWhen,
  getByDotPath,
  setByDotPath,
} from '@/app/shared/lib/connectorSchemaUtils';
import type {
  ActionUiField,
  ActionUiSchema,
  ActionUiSection,
  JsPackageDto,
  ScriptModuleDto,
  VariableTreeNode,
} from '@/app/shared/types/apicenter';
import { ParamMappingEditor } from '../../expression/ParamMappingEditor';
import { BodyMapperWidget } from './action-ui/BodyMapperWidget';
import { CodeEditorWidget } from './action-ui/CodeEditorWidget';
import { DynamicFieldConditionsWidget } from './action-ui/DynamicFieldConditionsWidget';
import { DynamicSelectWidget } from './action-ui/DynamicSelectWidget';
import { DynamicTableRowsWidget } from './action-ui/DynamicTableRowsWidget';
import { KeyValueWidget } from './action-ui/KeyValueWidget';
import { ParamMappingListWidget } from './action-ui/ParamMappingListWidget';
import { ParamMappingTableWidget } from './action-ui/ParamMappingTableWidget';
import { asRecord, isParamMappingSpec } from './action-ui/shared';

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

    case 'param_mapping':
      return (
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <Label className="w-20 shrink-0 text-xs text-muted-foreground">
              {field.label} {field.required && <span className="text-destructive">*</span>}
            </Label>
            <div className="min-w-0 flex-1">
              <ParamMappingEditor
                value={isParamMappingSpec(value) ? value : { sourceType: 'const', value: value ?? '' }}
                onChange={setFieldValue}
                variables={variables}
                scriptModules={scriptModules}
                jsPackages={jsPackages}
                label={field.label}
                hideLabel
                compact
                disabled={readOnly}
                expectedType={typeof props.expectedType === 'string' ? props.expectedType : undefined}
              />
            </div>
          </div>
          {field.hint && <p className="pl-[92px] text-[11px] text-muted-foreground">{field.hint}</p>}
        </div>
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

    case 'dynamic_table_rows':
      return (
        <DynamicTableRowsWidget
          field={field}
          value={value}
          onChange={setFieldValue}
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
            value={
              value !== undefined && value !== null
                ? typeof value === 'object'
                  ? JSON.stringify(value)
                  : String(value)
                : ''
            }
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
                value={
                  value !== undefined && value !== null
                    ? typeof value === 'object'
                      ? JSON.stringify(value)
                      : String(value)
                    : ''
                }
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
