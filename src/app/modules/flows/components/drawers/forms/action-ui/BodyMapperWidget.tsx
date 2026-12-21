import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import type {
  ActionUiField,
  JsPackageDto,
  ParamMappingSpec,
  ScriptModuleDto,
  VariableTreeNode,
} from '@/app/shared/types/apicenter';
import { ParamMappingEditor } from '../../../expression/ParamMappingEditor';
import { asRecord } from './shared';

export function BodyMapperWidget({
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
