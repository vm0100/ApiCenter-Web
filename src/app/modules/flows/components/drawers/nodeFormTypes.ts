import type {
  ConnectionDto,
  FlowDefinition,
  FlowNode,
  JsPackageDto,
  ScriptModuleDto,
  VariableTreeNode,
} from '@/app/shared/types/apicenter';

export interface NodeFormBaseProps<TNode extends FlowNode = FlowNode> {
  dsl: FlowDefinition;
  node: TNode;
  variables: VariableTreeNode[];
  connections: ConnectionDto[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  readOnly: boolean;
  mutate: (fn: (draft: FlowNode) => void) => void;
}
