import type {
  ActionUiField,
  JsPackageDto,
  ParamMappingSpec,
  ScriptModuleDto,
  VariableTreeNode,
} from '@/app/shared/types/apicenter';
import { ParamMappingListWidget } from './ParamMappingListWidget';

export function KeyValueWidget({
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
