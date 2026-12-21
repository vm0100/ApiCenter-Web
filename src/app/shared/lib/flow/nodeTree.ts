import type {
  ConnectionDto,
  DataSchemaNode,
  DragSource,
  DropTarget,
  FlowDefinition,
  FlowNode,
  FlowNodeType,
  NodeDescriptorDto,
  VarDeclareNode,
} from '../../types/apicenter.ts';

export const ANCHORED_TYPES = new Set<FlowNodeType>([
  'api_trigger',
  'cron_trigger',
  'api_response',
]);

const CONTAINER_TYPES = new Set<FlowNodeType>([
  'condition',
  'foreach',
  'while',
  'parallel',
  'try_catch',
  'db_transaction',
]);

export const NODE_PATH_SEPARATOR = '/';
const RESERVED_NODE_NAME_SEGMENTS = new Set(['output', 'error']);

export function combineNodePath(parentPath: string | null | undefined, segment: string): string {
  return parentPath ? `${parentPath}${NODE_PATH_SEPARATOR}${segment}` : segment;
}

export function getBranchPathSegment(parent: FlowNode, branchIdOrLabel: { id: string; label?: string; name?: string }): string {
  if (parent.type === 'condition') return (branchIdOrLabel.label ?? '').trim() || branchIdOrLabel.id;
  if (parent.type === 'parallel') return (branchIdOrLabel.name ?? '').trim() || branchIdOrLabel.id;
  return branchIdOrLabel.id;
}

export function validateNodeNameSegment(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return '节点名称不能为空';
  if (trimmed !== name) return '节点名称首尾不能包含空白字符';
  if (trimmed.includes(NODE_PATH_SEPARATOR)) return `节点名称不能包含路径分隔符 "${NODE_PATH_SEPARATOR}"`;
  if (RESERVED_NODE_NAME_SEGMENTS.has(trimmed)) return `节点名称不能使用保留字 "${trimmed}"`;
  return null;
}

export function sanitizeNodeNameBase(raw: string): string {
  const stripped = raw.replace(/\//g, '_').trim();
  if (!stripped || RESERVED_NODE_NAME_SEGMENTS.has(stripped)) {
    return '步骤';
  }
  return stripped;
}

export function generateUniqueSiblingName(baseName: string, siblings: FlowNode[]): string {
  const used = new Set(siblings.map((s) => s.name));
  const cleanBase = sanitizeNodeNameBase(baseName);
  if (!used.has(cleanBase)) return cleanBase;
  let i = 2;
  while (used.has(`${cleanBase}_${i}`)) i += 1;
  return `${cleanBase}_${i}`;
}

export function formatStepsExpression(nodePath: string): string {
  const segments = nodePath.split(NODE_PATH_SEPARATOR).filter(Boolean);
  let acc = 'steps';
  for (const seg of segments) {
    acc = formatPropertyAccess(acc, seg);
  }
  return acc;
}

const IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export function formatPropertyAccess(parentPath: string, key: string): string {
  if (IDENTIFIER_RE.test(key)) return `${parentPath}.${key}`;
  const escaped = key.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return `${parentPath}['${escaped}']`;
}

export function getChildStepArrays(node: FlowNode): FlowNode[][] {
  switch (node.type) {
    case 'foreach':
    case 'while':
    case 'db_transaction':
      return [node.config.steps];
    case 'condition':
    case 'parallel':
      return node.config.branches.map((b) => b.steps);
    case 'try_catch':
      return [node.config.trySteps, node.config.catchSteps];
    default:
      return [];
  }
}

export function getChildStepSlots(node: FlowNode, parentPath: string): Array<{ segmentPath: string; steps: FlowNode[] }> {
  switch (node.type) {
    case 'foreach':
    case 'while':
    case 'db_transaction':
      return [{ segmentPath: parentPath, steps: node.config.steps }];
    case 'condition':
    case 'parallel':
      return node.config.branches.map((b) => ({
        segmentPath: combineNodePath(parentPath, getBranchPathSegment(node, b)),
        steps: b.steps,
      }));
    case 'try_catch':
      return [
        { segmentPath: combineNodePath(parentPath, 'try'), steps: node.config.trySteps },
        { segmentPath: combineNodePath(parentPath, 'catch'), steps: node.config.catchSteps },
      ];
    default:
      return [];
  }
}

export function getNodePath(dsl: FlowDefinition, targetRef: FlowNode): string | null {
  if (dsl.trigger === targetRef) return dsl.trigger.name;
  if (dsl.response === targetRef) return dsl.response.name;
  const walk = (nodes: FlowNode[], parentPath: string | null): string | null => {
    for (const n of nodes) {
      const nodePath = combineNodePath(parentPath, n.name);
      if (n === targetRef) return nodePath;
      for (const slot of getChildStepSlots(n, nodePath)) {
        const found = walk(slot.steps, slot.segmentPath);
        if (found) return found;
      }
    }
    return null;
  };
  return walk(dsl.steps, null);
}

export function findNodeById(nodes: FlowNode[], targetPath: string, parentPath: string | null = null): FlowNode | null {
  for (const n of nodes) {
    const nodePath = combineNodePath(parentPath, n.name);
    if (nodePath === targetPath) return n;
    for (const slot of getChildStepSlots(n, nodePath)) {
      const found = findNodeById(slot.steps, targetPath, slot.segmentPath);
      if (found) return found;
    }
  }
  return null;
}

export function findAnyNodeInDsl(dsl: FlowDefinition, targetPath: string): FlowNode | null {
  if (dsl.trigger.name === targetPath) return dsl.trigger;
  if (dsl.response?.name === targetPath) return dsl.response;
  return findNodeById(dsl.steps, targetPath);
}

function countAllNodes(dsl: FlowDefinition): number {
  let count = 1 + (dsl.response ? 1 : 0);
  const walk = (nodes: FlowNode[]) => {
    for (const n of nodes) {
      count += 1;
      for (const list of getChildStepArrays(n)) walk(list);
    }
  };
  walk(dsl.steps);
  return count;
}

export function getSlotSteps(
  dsl: FlowDefinition,
  parentNodeId: string | 'root',
  slot: DropTarget['slot'],
): FlowNode[] | null {
  if (parentNodeId === 'root' && slot === 'root') return dsl.steps;
  const parent = findNodeById(dsl.steps, parentNodeId);
  if (!parent) return null;

  switch (parent.type) {
    case 'foreach':
    case 'while':
    case 'db_transaction':
      return slot === 'steps' ? parent.config.steps : null;
    case 'condition':
    case 'parallel': {
      if (!slot.startsWith('branch:')) return null;
      const branchId = slot.slice('branch:'.length);
      return parent.config.branches.find((b) => b.id === branchId)?.steps ?? null;
    }
    case 'try_catch':
      if (slot === 'try') return parent.config.trySteps;
      if (slot === 'catch') return parent.config.catchSteps;
      return null;
    default:
      return null;
  }
}

function isDescendantPath(parentPath: string, candidatePath: string): boolean {
  return candidatePath === parentPath || candidatePath.startsWith(`${parentPath}${NODE_PATH_SEPARATOR}`);
}

function containsNodeType(root: FlowNode, targetType: FlowNodeType): boolean {
  for (const list of getChildStepArrays(root)) {
    for (const child of list) {
      if (child.type === targetType || containsNodeType(child, targetType)) return true;
    }
  }
  return false;
}

function hasAncestorOfType(
  nodes: FlowNode[],
  targetPath: string,
  ancestorType: FlowNodeType,
  parentPath: string | null = null,
  hasMatch = false,
): boolean {
  for (const n of nodes) {
    const nodePath = combineNodePath(parentPath, n.name);
    const matched = hasMatch || n.type === ancestorType;
    if (nodePath === targetPath) return matched;
    for (const slot of getChildStepSlots(n, nodePath)) {
      if (hasAncestorOfType(slot.steps, targetPath, ancestorType, slot.segmentPath, matched)) {
        return true;
      }
    }
  }
  return false;
}

function getNodeDepth(nodes: FlowNode[], targetPath: string, depth = 1, parentPath: string | null = null): number {
  for (const n of nodes) {
    const nodePath = combineNodePath(parentPath, n.name);
    if (nodePath === targetPath) return depth;
    for (const slot of getChildStepSlots(n, nodePath)) {
      const found = getNodeDepth(slot.steps, targetPath, depth + 1, slot.segmentPath);
      if (found > 0) return found;
    }
  }
  return 0;
}

function getSubtreeContainerHeight(node: FlowNode): number {
  if (!CONTAINER_TYPES.has(node.type)) return 0;
  let maxChild = 0;
  for (const sub of getChildStepArrays(node)) {
    for (const c of sub) {
      maxChild = Math.max(maxChild, getSubtreeContainerHeight(c));
    }
  }
  return 1 + maxChild;
}

export function findNodeLocation(
  dsl: FlowDefinition,
  targetPath: string,
): { parentNodeId: string | 'root'; slot: DropTarget['slot']; index: number } | null {
  const idx = dsl.steps.findIndex((n) => n.name === targetPath);
  if (idx >= 0) return { parentNodeId: 'root', slot: 'root', index: idx };

  const walk = (
    nodes: FlowNode[],
    parentPath: string,
  ): { parentNodeId: string; slot: DropTarget['slot']; index: number } | null => {
    for (const n of nodes) {
      const nodePath = combineNodePath(parentPath, n.name);
      if (n.type === 'foreach' || n.type === 'while' || n.type === 'db_transaction') {
        const i = n.config.steps.findIndex((c) => combineNodePath(nodePath, c.name) === targetPath);
        if (i >= 0) return { parentNodeId: nodePath, slot: 'steps', index: i };
        const sub = walk(n.config.steps, nodePath);
        if (sub) return sub;
      } else if (n.type === 'condition' || n.type === 'parallel') {
        for (const b of n.config.branches) {
          const branchParentPath = combineNodePath(nodePath, getBranchPathSegment(n, b));
          const i = b.steps.findIndex((c) => combineNodePath(branchParentPath, c.name) === targetPath);
          if (i >= 0) return { parentNodeId: nodePath, slot: `branch:${b.id}`, index: i };
          const sub = walk(b.steps, branchParentPath);
          if (sub) return sub;
        }
      } else if (n.type === 'try_catch') {
        const slots: Array<['try' | 'catch', FlowNode[]]> = [
          ['try', n.config.trySteps],
          ['catch', n.config.catchSteps],
        ];
        for (const [slotName, arr] of slots) {
          const slotPath = combineNodePath(nodePath, slotName);
          const i = arr.findIndex((c) => combineNodePath(slotPath, c.name) === targetPath);
          if (i >= 0) return { parentNodeId: nodePath, slot: slotName, index: i };
          const sub = walk(arr, slotPath);
          if (sub) return sub;
        }
      }
    }
    return null;
  };
  for (const n of dsl.steps) {
    const sub = walk([n], '');
    if (sub) return sub;
  }
  return null;
}

export function canDropNode(
  dsl: FlowDefinition,
  source: DragSource,
  target: DropTarget,
): { allowed: boolean; reason?: string } {
  const movingNode = source.kind === 'canvas' ? findNodeById(dsl.steps, source.nodeId) : null;
  const nodeType = source.kind === 'palette' ? source.nodeType : movingNode?.type;

  if (!nodeType || ANCHORED_TYPES.has(nodeType)) {
    return { allowed: false, reason: '入口与默认响应节点不可移动或重复放置' };
  }

  const maxNodes = dsl.settings.maxNodeCount || 200;
  if (source.kind === 'palette' && countAllNodes(dsl) + 1 > maxNodes) {
    return { allowed: false, reason: `节点总数已达上限（${maxNodes} 个）` };
  }

  if (source.kind === 'canvas' && movingNode) {
    if (
      target.parentNodeId !== 'root' &&
      isDescendantPath(source.nodeId, target.parentNodeId)
    ) {
      return { allowed: false, reason: '不能将容器节点拖入自身或其子节点内' };
    }
    const loc = findNodeLocation(dsl, source.nodeId);
    if (
      loc &&
      loc.parentNodeId === target.parentNodeId &&
      loc.slot === target.slot &&
      (loc.index === target.index || loc.index + 1 === target.index)
    ) {
      return { allowed: false, reason: '目标位置未变化' };
    }
  }

  const insideTransaction =
    target.parentNodeId !== 'root' &&
    hasAncestorOfType(dsl.steps, target.parentNodeId, 'db_transaction');
  const carriesParallel =
    source.kind === 'palette'
      ? nodeType === 'parallel'
      : movingNode!.type === 'parallel' || containsNodeType(movingNode!, 'parallel');
  if (insideTransaction && carriesParallel) {
    return { allowed: false, reason: '数据库事务容器内禁止嵌套并行分支（parallel）' };
  }

  const maxDepth = dsl.settings.maxNestingDepth || 16;
  const targetDepth =
    target.parentNodeId === 'root' ? 1 : getNodeDepth(dsl.steps, target.parentNodeId) + 1;
  const subtreeHeight =
    source.kind === 'palette'
      ? CONTAINER_TYPES.has(nodeType)
        ? 1
        : 0
      : getSubtreeContainerHeight(movingNode!);

  if (targetDepth + subtreeHeight > maxDepth) {
    return { allowed: false, reason: `超过最大嵌套深度（${maxDepth} 层）` };
  }

  return { allowed: true };
}

export function getVarDeclareSchema(node: VarDeclareNode): DataSchemaNode {
  return {
    ...node.config.schema,
    type: 'object',
    properties: node.config.schema?.properties ?? {},
  };
}

export function instantiateNodeFromDescriptor(
  descriptor: NodeDescriptorDto,
  dsl: FlowDefinition,
  siblings?: FlowNode[],
): FlowNode {
  const rawConfig =
    descriptor.defaultConfigByTrigger?.[dsl.triggerType] ??
    descriptor.defaultConfig ??
    {};
  const name = generateUniqueSiblingName(descriptor.label, siblings ?? dsl.steps);
  return {
    name,
    type: descriptor.type,
    config: structuredClone(rawConfig),
  } as FlowNode;
}

export function instantiateConnectorNode(
  _descriptor: NodeDescriptorDto,
  dsl: FlowDefinition,
  connection: ConnectionDto,
  siblings?: FlowNode[],
): FlowNode {
  const name = generateUniqueSiblingName(connection.name, siblings ?? dsl.steps);
  return {
    name,
    type: 'connector_invoke',
    config: {
      mode: 'action',
      connectionCode: connection.code,
      actionCode: '',
      settings: {},
      inputs: {},
    },
  };
}

export function cloneNodeWithNewIds(node: FlowNode, dsl: FlowDefinition, siblings?: FlowNode[]): FlowNode {
  const cloned = structuredClone(node);
  cloned.name = generateUniqueSiblingName(`${node.name} 副本`, siblings ?? dsl.steps);
  return cloned;
}
