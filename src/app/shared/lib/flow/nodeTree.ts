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
  'redis_lock',
]);

const RANDOM_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const RANDOM_SUFFIX_LENGTH = 6;
const IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const NODE_ID_RE = /^[a-zA-Z][a-zA-Z0-9_]{1,63}$/;
const RESERVED_NODE_IDS = new Set(['output', 'error']);

const NODE_ID_PREFIX_MAP: Record<FlowNodeType, string> = {
  api_trigger: 'trigger',
  cron_trigger: 'cron',
  api_response: 'response',
  var_declare: 'var',
  var_assign: 'set',
  list_op: 'list',
  condition: 'if',
  foreach: 'foreach',
  while: 'while',
  loop_break: 'break',
  parallel: 'parallel',
  try_catch: 'try',
  throw_error: 'throw',
  early_return: 'return',
  db_transaction: 'tx',
  redis_lock: 'lock',
  sse_emit: 'sse',
  connector_invoke: 'connect',
};

function randomSuffix(): string {
  const bytes = new Uint8Array(RANDOM_SUFFIX_LENGTH);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < RANDOM_SUFFIX_LENGTH; i += 1) {
    out += RANDOM_ALPHABET[bytes[i] % RANDOM_ALPHABET.length];
  }
  return out;
}

function generateWithPrefix(prefix: string, existingIds?: Set<string>): string {
  while (true) {
    const candidate = `${prefix}_${randomSuffix()}`;
    if (!existingIds || !existingIds.has(candidate)) {
      return candidate;
    }
  }
}

export function getNodeIdPrefix(type: FlowNodeType, connectorProviderType?: string): string {
  if (type === 'connector_invoke' && connectorProviderType) {
    const normalized = connectorProviderType.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    return normalized ? `connect_${normalized}` : 'connect';
  }
  return NODE_ID_PREFIX_MAP[type];
}

export function isValidNodeId(id: string): boolean {
  return NODE_ID_RE.test(id) && !RESERVED_NODE_IDS.has(id);
}

export function generateNodeId(
  type: FlowNodeType,
  existingIds?: Set<string>,
  connectorProviderType?: string,
): string {
  return generateWithPrefix(getNodeIdPrefix(type, connectorProviderType), existingIds);
}

export function generateBranchId(existingIds?: Set<string>): string {
  return generateWithPrefix('branch', existingIds);
}

export function collectAllNodeIds(dsl: FlowDefinition): Set<string> {
  const ids = new Set<string>();
  if (dsl.trigger?.id) ids.add(dsl.trigger.id);
  if (dsl.response?.id) ids.add(dsl.response.id);
  const walk = (nodes: FlowNode[]) => {
    for (const n of nodes) {
      if (n.id) ids.add(n.id);
      for (const list of getChildStepArrays(n)) walk(list);
    }
  };
  walk(dsl.steps);
  return ids;
}

export function buildNodeDisplayMap(dsl: FlowDefinition): Record<string, string> {
  const map: Record<string, string> = {};
  if (dsl.trigger?.id) map[dsl.trigger.id] = dsl.trigger.name;
  if (dsl.response?.id) map[dsl.response.id] = dsl.response.name;
  const walk = (nodes: FlowNode[]) => {
    for (const n of nodes) {
      if (n.id) map[n.id] = n.name;
      for (const list of getChildStepArrays(n)) walk(list);
    }
  };
  walk(dsl.steps);
  return map;
}

export function sanitizeNodeNameBase(raw: string): string {
  const trimmed = raw.trim();
  return trimmed || '步骤';
}

export function generateDefaultNodeName(baseName: string, siblings: FlowNode[]): string {
  const used = new Set(siblings.map((s) => s.name));
  const cleanBase = sanitizeNodeNameBase(baseName);
  let i = 1;
  while (used.has(`${cleanBase}${i}`)) i += 1;
  return `${cleanBase}${i}`;
}

export function generateUniqueSiblingName(baseName: string, siblings: FlowNode[]): string {
  const used = new Set(siblings.map((s) => s.name));
  const cleanBase = sanitizeNodeNameBase(baseName);
  if (!used.has(cleanBase)) return cleanBase;
  let i = 2;
  while (used.has(`${cleanBase}_${i}`)) i += 1;
  return `${cleanBase}_${i}`;
}

export function formatStepsExpression(nodeId: string): string {
  return formatPropertyAccess('steps', nodeId);
}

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
    case 'redis_lock':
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

export function findNodeById(nodes: FlowNode[], targetId: string): FlowNode | null {
  for (const n of nodes) {
    if (n.id === targetId) return n;
    for (const list of getChildStepArrays(n)) {
      const found = findNodeById(list, targetId);
      if (found) return found;
    }
  }
  return null;
}

export function findAnyNodeInDsl(dsl: FlowDefinition, targetId: string): FlowNode | null {
  if (dsl.trigger.id === targetId) return dsl.trigger;
  if (dsl.response?.id === targetId) return dsl.response;
  return findNodeById(dsl.steps, targetId);
}

export function isDescendantNode(parent: FlowNode, candidateId: string): boolean {
  if (parent.id === candidateId) return true;
  for (const list of getChildStepArrays(parent)) {
    for (const child of list) {
      if (isDescendantNode(child, candidateId)) return true;
    }
  }
  return false;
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
    case 'redis_lock':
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
  targetId: string,
  ancestorType: FlowNodeType,
  hasMatch = false,
): boolean {
  for (const n of nodes) {
    const matched = hasMatch || n.type === ancestorType;
    if (n.id === targetId) return matched;
    for (const list of getChildStepArrays(n)) {
      if (hasAncestorOfType(list, targetId, ancestorType, matched)) {
        return true;
      }
    }
  }
  return false;
}

function getNodeDepth(nodes: FlowNode[], targetId: string, depth = 1): number {
  for (const n of nodes) {
    if (n.id === targetId) return depth;
    for (const list of getChildStepArrays(n)) {
      const found = getNodeDepth(list, targetId, depth + 1);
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
  targetId: string,
): { parentNodeId: string | 'root'; slot: DropTarget['slot']; index: number } | null {
  const idx = dsl.steps.findIndex((n) => n.id === targetId);
  if (idx >= 0) return { parentNodeId: 'root', slot: 'root', index: idx };

  const walk = (
    nodes: FlowNode[],
  ): { parentNodeId: string; slot: DropTarget['slot']; index: number } | null => {
    for (const n of nodes) {
      if (n.type === 'foreach' || n.type === 'while' || n.type === 'db_transaction' || n.type === 'redis_lock') {
        const i = n.config.steps.findIndex((c) => c.id === targetId);
        if (i >= 0) return { parentNodeId: n.id, slot: 'steps', index: i };
        const sub = walk(n.config.steps);
        if (sub) return sub;
      } else if (n.type === 'condition' || n.type === 'parallel') {
        for (const b of n.config.branches) {
          const i = b.steps.findIndex((c) => c.id === targetId);
          if (i >= 0) return { parentNodeId: n.id, slot: `branch:${b.id}`, index: i };
          const sub = walk(b.steps);
          if (sub) return sub;
        }
      } else if (n.type === 'try_catch') {
        const slots: Array<['try' | 'catch', FlowNode[]]> = [
          ['try', n.config.trySteps],
          ['catch', n.config.catchSteps],
        ];
        for (const [slotName, arr] of slots) {
          const i = arr.findIndex((c) => c.id === targetId);
          if (i >= 0) return { parentNodeId: n.id, slot: slotName, index: i };
          const sub = walk(arr);
          if (sub) return sub;
        }
      }
    }
    return null;
  };
  return walk(dsl.steps);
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
      isDescendantNode(movingNode, target.parentNodeId)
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

  const insideLock =
    target.parentNodeId !== 'root' &&
    hasAncestorOfType(dsl.steps, target.parentNodeId, 'redis_lock');
  const carriesSseNode =
    source.kind === 'palette'
      ? nodeType === 'sse_emit'
      : movingNode!.type === 'sse_emit' || containsNodeType(movingNode!, 'sse_emit');
  if ((insideTransaction || insideLock) && carriesSseNode) {
    return { allowed: false, reason: '事务或 Redis 锁容器内禁止放置 SSE 推帧节点' };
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
  const existingIds = collectAllNodeIds(dsl);
  const id = generateNodeId(descriptor.type, existingIds);
  const name = generateDefaultNodeName(descriptor.label, siblings ?? dsl.steps);
  return {
    id,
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
  const existingIds = collectAllNodeIds(dsl);
  const id = generateNodeId('connector_invoke', existingIds, connection.providerType);
  const name = generateDefaultNodeName(connection.name, siblings ?? dsl.steps);
  return {
    id,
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

function assignFreshIdsRecursive(node: FlowNode, existingIds: Set<string>): void {
  const providerHint =
    node.type === 'connector_invoke' && node.id.startsWith('connect_')
      ? node.id.split('_')[1]
      : undefined;
  const freshId = generateNodeId(node.type, existingIds, providerHint);
  existingIds.add(freshId);
  node.id = freshId;

  if (node.type === 'condition' || node.type === 'parallel') {
    const branchIds = new Set<string>();
    for (const branch of node.config.branches) {
      const freshBranchId = generateBranchId(branchIds);
      branchIds.add(freshBranchId);
      branch.id = freshBranchId;
      for (const child of branch.steps) {
        assignFreshIdsRecursive(child, existingIds);
      }
    }
    return;
  }

  for (const list of getChildStepArrays(node)) {
    for (const child of list) {
      assignFreshIdsRecursive(child, existingIds);
    }
  }
}

export function cloneNodeWithNewIds(node: FlowNode, dsl: FlowDefinition, siblings?: FlowNode[]): FlowNode {
  const cloned = structuredClone(node);
  const existingIds = collectAllNodeIds(dsl);
  assignFreshIdsRecursive(cloned, existingIds);
  cloned.name = generateUniqueSiblingName(`${node.name} 副本`, siblings ?? dsl.steps);
  return cloned;
}
