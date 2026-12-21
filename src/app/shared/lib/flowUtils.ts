import type {
  ApiTriggerNode,
  ConnectionDto,
  CronTriggerNode,
  DataSchemaNode,
  DataSchemaType,
  DragSource,
  DropTarget,
  ExecutionDetailDto,
  ExecutionNodeRecordDto,
  FlowDefinition,
  FlowGroupDto,
  FlowNode,
  FlowNodeType,
  GlobalVariableDto,
  NodeDescriptorDto,
  ParamMappingSpec,
  ProjectedNodeState,
  VarDeclareNode,
  VariableTreeNode,
} from '../types/apicenter';

export const ANCHORED_TYPES = new Set<FlowNodeType>([
  'api_trigger',
  'cron_trigger',
  'api_response',
]);

const CONTAINER_TYPES = new Set<FlowNodeType>([
  'condition',
  'foreach',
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

function formatPropertyAccess(parentPath: string, key: string): string {
  if (IDENTIFIER_RE.test(key)) return `${parentPath}.${key}`;
  const escaped = key.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return `${parentPath}['${escaped}']`;
}

export function getChildStepArrays(node: FlowNode): FlowNode[][] {
  switch (node.type) {
    case 'foreach':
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
      if (n.type === 'foreach' || n.type === 'db_transaction') {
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



function schemaToTreeNode(
  key: string,
  path: string,
  schema: DataSchemaNode,
  sourceNodeId?: string,
): VariableTreeNode {
  const node: VariableTreeNode = {
    key,
    path,
    label: schema.description ? `${key} (${schema.description})` : key,
    description: schema.description || undefined,
    dataType: schema.type,
    isSecret: schema['x-secret'],
    sourceNodeId,
  };
  if (schema.type === 'object' && schema.properties) {
    node.children = Object.entries(schema.properties).map(([k, childSchema]) =>
      schemaToTreeNode(k, formatPropertyAccess(path, k), childSchema, sourceNodeId),
    );
  } else if (schema.type === 'array' && schema.items) {
    node.itemNode = schemaToTreeNode('item', `${path}[0]`, schema.items, sourceNodeId);
  }
  return node;
}

function splitAccessPath(exprPath: string): string[] {
  const segments: string[] = [];
  const tokenRe = /([^.[\]'"]+)|\[['"]([^'"]+)['"]\]/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(exprPath)) !== null) {
    const seg = match[1] ?? match[2];
    if (seg) segments.push(seg);
  }
  return segments;
}

function resolveVariableNodeByPath(
  roots: VariableTreeNode[],
  exprPath: string,
): VariableTreeNode | undefined {
  const segments = splitAccessPath(exprPath.trim());
  if (segments.length === 0) return undefined;
  let currentList: VariableTreeNode[] | undefined = roots;
  let current: VariableTreeNode | undefined;
  for (const segment of segments) {
    current = currentList?.find((item) => item.key === segment);
    if (!current) return undefined;
    currentList = current.children;
  }
  return current;
}

function inferSchemaFromConstValue(value: unknown): DataSchemaNode {
  if (typeof value === 'boolean') return { type: 'boolean' };
  if (typeof value === 'number') return { type: Number.isInteger(value) ? 'integer' : 'number' };
  if (typeof value === 'string') return { type: 'string' };
  if (Array.isArray(value)) {
    return { type: 'array', items: inferSchemaFromConstArray(value) };
  }
  if (value !== null && typeof value === 'object') {
    const properties: Record<string, DataSchemaNode> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      properties[k] = inferSchemaFromConstValue(v);
    }
    return { type: 'object', properties };
  }
  return { type: 'any' };
}

function mergeInferredSchemas(a: DataSchemaNode, b: DataSchemaNode): DataSchemaNode {
  if (a.type === b.type) {
    if (a.type === 'object') {
      const aProps = a.properties ?? {};
      const bProps = b.properties ?? {};
      const properties: Record<string, DataSchemaNode> = {};
      for (const key of new Set([...Object.keys(aProps), ...Object.keys(bProps)])) {
        const left = aProps[key];
        const right = bProps[key];
        properties[key] = left && right ? mergeInferredSchemas(left, right) : (left ?? right);
      }
      return { type: 'object', properties };
    }
    if (a.type === 'array') {
      const items =
        a.items && b.items
          ? mergeInferredSchemas(a.items, b.items)
          : (a.items ?? b.items);
      return { type: 'array', items };
    }
    return { type: a.type };
  }
  if (
    (a.type === 'integer' && b.type === 'number') ||
    (a.type === 'number' && b.type === 'integer')
  ) {
    return { type: 'number' };
  }
  return { type: 'any' };
}

function inferSchemaFromConstArray(items: unknown[]): DataSchemaNode | undefined {
  const nonNull = items.filter((item) => item !== null && item !== undefined);
  if (nonNull.length === 0) return undefined;
  return nonNull
    .slice(1)
    .reduce<DataSchemaNode>(
      (acc, item) => mergeInferredSchemas(acc, inferSchemaFromConstValue(item)),
      inferSchemaFromConstValue(nonNull[0]),
    );
}

function extractForeachSourcePath(source: ParamMappingSpec): string | null {
  if (source.sourceType === 'select') return source.path.trim() || null;
  if (source.sourceType === 'script') {
    const expr = source.expression.trim().replace(/;$/, '');
    if (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*|\[['"][^'"]+['"]\])*$/.test(expr)) {
      return expr;
    }
  }
  return null;
}

function cloneTreeNodeWithBasePath(
  source: VariableTreeNode,
  key: string,
  basePath: string,
  label: string,
  description: string | undefined,
  sourceNodeId: string,
): VariableTreeNode {
  return {
    key,
    path: basePath,
    label,
    description,
    dataType: source.dataType,
    isSecret: source.isSecret,
    sourceNodeId,
    children: source.children?.map((child) =>
      cloneTreeNodeWithBasePath(
        child,
        child.key,
        formatPropertyAccess(basePath, child.key),
        child.label,
        child.description,
        child.sourceNodeId ?? sourceNodeId,
      ),
    ),
    itemNode: source.itemNode
      ? cloneTreeNodeWithBasePath(
          source.itemNode,
          'item',
          `${basePath}[0]`,
          source.itemNode.label,
          source.itemNode.description,
          source.itemNode.sourceNodeId ?? sourceNodeId,
        )
      : undefined,
  };
}

function buildApiRequestGroup(trigger: ApiTriggerNode): VariableTreeNode {
  const pathParams: Record<string, DataSchemaNode> = {};
  const queryParams: Record<string, DataSchemaNode> = {};
  const headerParams: Record<string, DataSchemaNode> = {};
  for (const p of trigger.config.parameters) {
    const s: DataSchemaNode = {
      type: p.dataType,
      description: p.description,
      'x-secret': p.secret,
    };
    if (p.in === 'path') pathParams[p.name] = s;
    else if (p.in === 'query') queryParams[p.name] = s;
    else headerParams[p.name] = s;
  }

  const bodySchema: DataSchemaNode =
    trigger.config.body.mode === 'binary'
      ? { type: 'string', description: '二进制请求体' }
      : trigger.config.body.schema
        ? {
            ...trigger.config.body.schema,
            description: trigger.config.body.schema.description || '请求体',
          }
        : { type: 'any', description: '请求体' };

  const reqSchema: DataSchemaNode = {
    type: 'object',
    properties: {
      method: { type: 'string', description: 'HTTP 方法' },
      rawPath: { type: 'string', description: '原始路径' },
      rawQuery: { type: 'string', description: '原始查询串' },
      clientIp: { type: 'string', description: '客户端 IP' },
      traceId: { type: 'string', description: '链路追踪 ID' },
      path: { type: 'object', properties: pathParams },
      query: { type: 'object', properties: queryParams },
      header: { type: 'object', properties: headerParams },
      body: bodySchema,
      rawBody: { type: 'string', description: '原始请求体文本' },
      auth: {
        type: 'object',
        properties: {
          authenticated: { type: 'boolean' },
          authType: { type: 'string' },
          keyName: { type: 'string' },
          subject: { type: 'string' },
          scopes: { type: 'array', items: { type: 'string' } },
          claims: { type: 'object' },
        },
      },
    },
  };
  const tree = schemaToTreeNode('request', 'request', reqSchema, trigger.name);
  tree.label = 'API 请求入参 (request)';
  tree.description = 'API 请求入参';
  return tree;
}

function buildCronTriggerGroup(trigger: CronTriggerNode): VariableTreeNode {
  const schema: DataSchemaNode = {
    type: 'object',
    properties: {
      scheduledTime: { type: 'string', description: '计划触发时间' },
      fireTime: { type: 'string', description: '实际触发时间' },
      triggerSource: { type: 'string', description: '触发来源' },
      input: trigger.config.staticInputSchema ?? { type: 'object', description: '静态入参' },
    },
  };
  const tree = schemaToTreeNode('trigger', 'trigger', schema, trigger.name);
  tree.label = '定时触发入参 (trigger)';
  tree.description = '定时触发入参';
  return tree;
}

function buildStepOutputNode(node: FlowNode, nodePath: string, outputSchema: DataSchemaNode): VariableTreeNode {
  const basePath = formatStepsExpression(nodePath);
  const children: VariableTreeNode[] = [
    schemaToTreeNode('output', `${basePath}.output`, outputSchema, nodePath),
  ];
  if (node.errorPolicy?.mode === 'continue') {
    children.push(
      schemaToTreeNode(
        'error',
        `${basePath}.error`,
        {
          type: 'object',
          properties: {
            code: { type: 'string' },
            message: { type: 'string' },
            httpStatus: { type: 'integer' },
            details: { type: 'any' },
          },
        },
        nodePath,
      ),
    );
  }
  return {
    key: node.name,
    path: basePath,
    label: node.name,
    description: node.name,
    dataType: 'object',
    sourceNodeId: nodePath,
    children,
  };
}

interface StepTreeEntry {
  nodePath: string;
  leaf: VariableTreeNode;
}

function buildNestedStepTree(entries: StepTreeEntry[]): VariableTreeNode[] {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    counts.set(entry.leaf.key, (counts.get(entry.leaf.key) ?? 0) + 1);
  }
  return entries.map((entry) => {
    if ((counts.get(entry.leaf.key) ?? 0) <= 1) return entry.leaf;
    const segments = entry.nodePath.split(NODE_PATH_SEPARATOR).filter(Boolean);
    const parentLabel = segments.slice(0, -1).join(' / ');
    return parentLabel
      ? { ...entry.leaf, label: `${entry.leaf.key} (${parentLabel})` }
      : entry.leaf;
  });
}

function buildCatchErrorGroupNode(sourceNodeId: string): VariableTreeNode {
  const node = schemaToTreeNode(
    'error',
    'error',
    {
      type: 'object',
      properties: {
        code: { type: 'string', description: '异常错误码' },
        message: { type: 'string', description: '异常提示信息' },
        nodeId: { type: 'string', description: '触发异常的节点路径' },
        nodeName: { type: 'string', description: '触发异常的节点名称' },
        scopePath: { type: 'string', description: '作用域路径' },
        httpStatus: { type: 'integer', description: 'HTTP 状态码' },
        details: { type: 'any', description: '异常详情' },
      },
    },
    sourceNodeId,
  );
  return {
    ...node,
    label: '捕获异常 (error)',
    description: '当前 catch 分支捕获的异常上下文对象',
  };
}

export function collectAvailableVariables(
  dsl: FlowDefinition,
  targetNodeId: string,
  globalVariables: GlobalVariableDto[],
): VariableTreeNode[] {
  const rootGroups: VariableTreeNode[] = [
    {
      key: 'global',
      path: 'global',
      label: '全局变量 (global)',
      description: '全局变量',
      dataType: 'object',
      children: globalVariables.map((v) => ({
        key: v.varKey,
        path: formatPropertyAccess('global', v.varKey),
        label: v.description ? `${v.varKey} (${v.description})` : v.varKey,
        description: v.description || undefined,
        dataType: v.valueType === 'json' ? 'object' : v.valueType,
        isSecret: v.isSecret,
      })),
    },
    dsl.trigger.type === 'api_trigger'
      ? buildApiRequestGroup(dsl.trigger)
      : buildCronTriggerGroup(dsl.trigger),
  ];

  if (targetNodeId === dsl.trigger.name) return rootGroups;

  interface LexState {
    vars: Map<string, VariableTreeNode>;
    stepEntries: StepTreeEntry[];
    loops: Map<string, VariableTreeNode>;
    catchError: VariableTreeNode | null;
  }
  const clone = (s: LexState): LexState => ({
    vars: new Map(s.vars),
    stepEntries: [...s.stepEntries],
    loops: new Map(s.loops),
    catchError: s.catchError,
  });

  let resolved: LexState | null = null;

  const visit = (nodes: FlowNode[], parentPath: string | null, state: LexState): boolean => {
    for (const node of nodes) {
      const nodePath = combineNodePath(parentPath, node.name);
      if (nodePath === targetNodeId) {
        resolved = clone(state);
        if (node.type === 'throw_error' && !resolved.catchError) {
          resolved.catchError = buildCatchErrorGroupNode(nodePath);
        }
        return true;
      }
      if (node.disabled) continue;

      switch (node.type) {
        case 'var_declare': {
          const rootSchema = getVarDeclareSchema(node);
          for (const [propName, propSchema] of Object.entries(rootSchema.properties ?? {})) {
            if (!propName) continue;
            state.vars.set(
              propName,
              schemaToTreeNode(propName, formatPropertyAccess('vars', propName), propSchema, nodePath),
            );
          }
          break;
        }
        case 'var_assign':
          break;
        case 'condition': {
          for (const b of node.config.branches) {
            const branchPath = combineNodePath(nodePath, getBranchPathSegment(node, b));
            if (visit(b.steps, branchPath, clone(state))) return true;
          }
          break;
        }
        case 'foreach': {
          const loopState = clone(state);
          const itemAlias = node.config.itemAlias || 'item';
          const indexAlias = node.config.indexAlias || 'index';
          const sourcePath = extractForeachSourcePath(node.config.source);
          const builtSteps = buildNestedStepTree(loopState.stepEntries);
          const availableRoots: VariableTreeNode[] = [
            ...rootGroups,
            ...loopState.loops.values(),
            ...(loopState.catchError ? [loopState.catchError] : []),
            ...(loopState.vars.size > 0
              ? [
                  {
                    key: 'vars',
                    path: 'vars',
                    label: 'vars',
                    dataType: 'object' as const,
                    children: Array.from(loopState.vars.values()),
                  },
                ]
              : []),
            ...(builtSteps.length > 0
              ? [
                  {
                    key: 'steps',
                    path: 'steps',
                    label: 'steps',
                    dataType: 'object' as const,
                    children: builtSteps,
                  },
                ]
              : []),
          ];
          const arrayNode = sourcePath
            ? resolveVariableNodeByPath(availableRoots, sourcePath)
            : undefined;
          let itemTemplate = arrayNode?.itemNode;
          if (
            !itemTemplate &&
            node.config.source.sourceType === 'const' &&
            Array.isArray(node.config.source.value)
          ) {
            const inferred = inferSchemaFromConstArray(node.config.source.value);
            if (inferred && inferred.type !== 'any') {
              itemTemplate = schemaToTreeNode(itemAlias, itemAlias, inferred, nodePath);
            }
          }
          loopState.loops.set(
            itemAlias,
            itemTemplate
              ? cloneTreeNodeWithBasePath(
                  itemTemplate,
                  itemAlias,
                  itemAlias,
                  `${itemAlias} (当前元素)`,
                  itemTemplate.description || '当前元素',
                  nodePath,
                )
              : {
                  key: itemAlias,
                  path: itemAlias,
                  label: `${itemAlias} (当前元素)`,
                  description: '当前元素',
                  dataType: 'any',
                  sourceNodeId: nodePath,
                },
          );
          loopState.loops.set(indexAlias, {
            key: indexAlias,
            path: indexAlias,
            label: `${indexAlias} (循环索引)`,
            description: '循环索引',
            dataType: 'integer',
            sourceNodeId: nodePath,
          });
          if (visit(node.config.steps, nodePath, loopState)) return true;
          break;
        }
        case 'parallel': {
          const merged: StepTreeEntry[] = [];
          for (const b of node.config.branches) {
            const bs = clone(state);
            const before = bs.stepEntries.length;
            const branchPath = combineNodePath(nodePath, getBranchPathSegment(node, b));
            if (visit(b.steps, branchPath, bs)) return true;
            merged.push(...bs.stepEntries.slice(before));
          }
          state.stepEntries.push(...merged);
          break;
        }
        case 'try_catch': {
          const ts = clone(state);
          const bt = ts.stepEntries.length;
          if (visit(node.config.trySteps, combineNodePath(nodePath, 'try'), ts)) return true;
          const tryNew = ts.stepEntries.slice(bt);

          const cs = clone(state);
          cs.stepEntries.push(...tryNew);
          cs.catchError = buildCatchErrorGroupNode(nodePath);
          const bc = cs.stepEntries.length;
          if (visit(node.config.catchSteps, combineNodePath(nodePath, 'catch'), cs)) return true;
          const catchNew = cs.stepEntries.slice(bc);

          state.stepEntries.push(...tryNew, ...catchNew);
          break;
        }
        case 'db_transaction': {
          const txs = clone(state);
          const before = txs.stepEntries.length;
          if (visit(node.config.steps, nodePath, txs)) return true;
          state.stepEntries.push(...txs.stepEntries.slice(before));
          state.stepEntries.push({
            nodePath,
            leaf: buildStepOutputNode(node, nodePath, {
              type: 'object',
              properties: { committed: { type: 'boolean' } },
            }),
          });
          break;
        }
        case 'connector_invoke':
          state.stepEntries.push({
            nodePath,
            leaf: buildStepOutputNode(node, nodePath, node.config.outputSchema ?? { type: 'object' }),
          });
          break;
        case 'list_op':
          state.stepEntries.push({
            nodePath,
            leaf: buildStepOutputNode(node, nodePath, {
              type: node.config.operation === 'count' ? 'integer' : 'any',
            }),
          });
          break;
        default:
          break;
      }
    }
    return false;
  };

  const rootState: LexState = { vars: new Map(), stepEntries: [], loops: new Map(), catchError: null };
  visit(dsl.steps, null, rootState);
  const finalState = resolved ?? rootState;
  const nestedSteps = buildNestedStepTree(finalState.stepEntries);

  for (const loopVar of finalState.loops.values()) rootGroups.push(loopVar);
  if (finalState.catchError) rootGroups.push(finalState.catchError);
  if (finalState.vars.size > 0) {
    rootGroups.push({
      key: 'vars',
      path: 'vars',
      label: '流程变量 (vars)',
      description: '流程变量',
      dataType: 'object',
      children: Array.from(finalState.vars.values()),
    });
  }
  if (nestedSteps.length > 0) {
    rootGroups.push({
      key: 'steps',
      path: 'steps',
      label: '上游节点输出 (steps)',
      description: '上游节点输出',
      dataType: 'object',
      children: nestedSteps,
    });
  }
  return rootGroups;
}

export interface AssignableVarOption {
  value: string;
  label: string;
  description?: string;
  dataType: DataSchemaType;
}

export function buildAssignableVariableTree(
  variables: VariableTreeNode[],
  dsl: FlowDefinition,
): VariableTreeNode[] {
  const varsGroup = variables.find((v) => v.key === 'vars');
  if (!varsGroup?.children) return [];

  const groupsByNode = new Map<string, VariableTreeNode>();
  for (const child of varsGroup.children) {
    const sourceId = child.sourceNodeId || '__vars__';
    let group = groupsByNode.get(sourceId);
    if (!group) {
      const declNode = child.sourceNodeId ? findAnyNodeInDsl(dsl, child.sourceNodeId) : null;
      const areaName = declNode?.name?.trim() || child.sourceNodeId || '流程变量';
      group = {
        key: sourceId,
        path: `__group__:${sourceId}`,
        label: declNode ? areaName : '流程变量 (vars)',
        description: areaName,
        dataType: 'object',
        sourceNodeId: child.sourceNodeId,
        children: [],
      };
      groupsByNode.set(sourceId, group);
    }
    group.children!.push(child);
  }
  return Array.from(groupsByNode.values());
}

export function collectAssignableVariableOptions(
  variables: VariableTreeNode[],
): AssignableVarOption[] {
  const varsGroup = variables.find((v) => v.key === 'vars');
  if (!varsGroup?.children) return [];

  const result: AssignableVarOption[] = [];
  const walk = (nodes: VariableTreeNode[]) => {
    for (const node of nodes) {
      const targetPath = node.path.startsWith('vars.')
        ? node.path.slice('vars.'.length)
        : node.key;
      const descPart = node.description ? ` (${node.description})` : '';
      result.push({
        value: targetPath,
        label: `${targetPath}${descPart} · ${node.dataType}`,
        description: node.description,
        dataType: node.dataType,
      });
      if (node.children && node.children.length > 0) {
        walk(node.children);
      }
    }
  };
  walk(varsGroup.children);
  return result;
}

export function flattenFlowGroups(groups: FlowGroupDto[]): FlowGroupDto[] {
  const flat: FlowGroupDto[] = [];
  const walk = (nodes: FlowGroupDto[]) => {
    for (const node of nodes) {
      flat.push(node);
      if (Array.isArray(node.children) && node.children.length > 0) {
        walk(node.children);
      }
    }
  };
  walk(groups);
  return flat;
}

export function indexRecordsByScope(
  nodes: ExecutionNodeRecordDto[],
): Map<string, ExecutionNodeRecordDto[]> {
  const map = new Map<string, ExecutionNodeRecordDto[]>();
  for (const rec of nodes) {
    const key = `${rec.scopePath}::${rec.nodeId}`;
    const list = map.get(key);
    if (list) list.push(rec);
    else map.set(key, [rec]);
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.attempt - b.attempt || a.seqNo - b.seqNo);
  }
  return map;
}

export function projectReplayNodes(
  detail: ExecutionDetailDto,
  recordIndex: Map<string, ExecutionNodeRecordDto[]>,
  activeIterations: Record<string, number>,
): Map<string, ProjectedNodeState> {
  const result = new Map<string, ProjectedNodeState>();
  if (!detail.flowDsl) return result;

  const recordOne = (nodePath: string, scopePath: string) => {
    const attempts = recordIndex.get(`${scopePath}::${nodePath}`) ?? [];
    const latest = attempts[attempts.length - 1] ?? null;
    result.set(nodePath, {
      scopePath: `${scopePath}/${nodePath}`,
      status: latest ? latest.status : 'skipped',
      durationMs: latest ? latest.durationMs : null,
      attempt: latest ? latest.attempt : 0,
      totalAttempts: attempts.length,
      latestRecord: latest,
      allAttempts: attempts,
    });
  };

  const walk = (nodes: FlowNode[], parentPath: string | null, parentScope: string) => {
    for (const node of nodes) {
      const nodePath = combineNodePath(parentPath, node.name);
      recordOne(nodePath, parentScope);
      const containerScopePrefix = `${parentScope}/${node.name}`;
      switch (node.type) {
        case 'condition':
          for (const b of node.config.branches) {
            const seg = getBranchPathSegment(node, b);
            walk(b.steps, combineNodePath(nodePath, seg), `${containerScopePrefix}[${seg}]`);
          }
          break;
        case 'foreach': {
          const iter = activeIterations[nodePath] ?? activeIterations[node.name] ?? 0;
          walk(node.config.steps, nodePath, `${containerScopePrefix}[${iter}]`);
          break;
        }
        case 'parallel':
          for (const b of node.config.branches) {
            const seg = getBranchPathSegment(node, b);
            walk(b.steps, combineNodePath(nodePath, seg), `${containerScopePrefix}[${seg}]`);
          }
          break;
        case 'try_catch':
          walk(node.config.trySteps, combineNodePath(nodePath, 'try'), `${containerScopePrefix}[try]`);
          walk(node.config.catchSteps, combineNodePath(nodePath, 'catch'), `${containerScopePrefix}[catch]`);
          break;
        case 'db_transaction':
          walk(node.config.steps, nodePath, `${containerScopePrefix}[tx]`);
          break;
        default:
          break;
      }
    }
  };

  if (detail.flowDsl.trigger) {
    recordOne(detail.flowDsl.trigger.name, 'root');
  }
  walk(detail.flowDsl.steps, null, 'root');
  if (detail.flowDsl.response) {
    recordOne(detail.flowDsl.response.name, 'root');
  }
  return result;
}

export function extractScopeIterations(scopePath: string): Record<string, number> {
  const iterations: Record<string, number> = {};
  const iterRe = /\/([^/[]+)\[(\d+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = iterRe.exec(scopePath)) !== null) {
    iterations[match[1]] = Number(match[2]);
  }
  return iterations;
}

export function findFirstFailureFocus(nodes: ExecutionNodeRecordDto[]): {
  scopePath: string;
  nodeId: string;
  iterations: Record<string, number>;
} | null {
  const failed = nodes.find((r) => r.status === 'failed');
  if (!failed) return null;
  return {
    scopePath: failed.scopePath,
    nodeId: failed.nodeId,
    iterations: extractScopeIterations(failed.scopePath),
  };
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractLoopIterationCounts(
  nodes: ExecutionNodeRecordDto[],
  loopNodeId: string,
): number[] {
  const indices = new Set<number>();
  const loopName = loopNodeId.split(NODE_PATH_SEPARATOR).pop() ?? loopNodeId;
  const re = new RegExp(`/${escapeRegExp(loopName)}\\[(\\d+)\\]`);
  for (const r of nodes) {
    const m = re.exec(r.scopePath);
    if (m) indices.add(Number(m[1]));
  }
  return Array.from(indices).sort((a, b) => a - b);
}

export function summarizeNodeSubtitle(node: FlowNode): string {
  switch (node.type) {
    case 'api_trigger':
      return `${node.config.method} ${node.config.path}`;
    case 'cron_trigger':
      return `${node.config.cronExpression} (${node.config.timeZone})`;
    case 'api_response': {
      const sc = node.config.statusCode.sourceType === 'const' ? node.config.statusCode.value : '动态';
      return `HTTP ${String(sc)} · ${node.config.bodyMode.toUpperCase()}`;
    }
    default:
      return '';
  }
}

export function formatConstValueForInput(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export function parseConstValueByExpectedType(raw: string, expectedType?: string): unknown {
  const normalized = expectedType?.trim().toLowerCase();
  if (!normalized || normalized === 'any' || normalized === 'string') {
    return raw;
  }

  const trimmed = raw.trim();
  switch (normalized) {
    case 'integer': {
      if (raw === '' || !/^-?\d+$/.test(trimmed)) return raw;
      const num = Number(trimmed);
      return Number.isSafeInteger(num) ? num : raw;
    }
    case 'number': {
      if (raw === '' || !/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) return raw;
      const num = Number(trimmed);
      return Number.isFinite(num) ? num : raw;
    }
    case 'boolean': {
      const lower = trimmed.toLowerCase();
      if (lower === 'true') return true;
      if (lower === 'false') return false;
      return raw;
    }
    case 'array': {
      if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) return raw;
      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed) ? parsed : raw;
      } catch {
        return raw;
      }
    }
    case 'object': {
      if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return raw;
      try {
        const parsed = JSON.parse(trimmed);
        return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
          ? parsed
          : raw;
      } catch {
        return raw;
      }
    }
    default:
      return raw;
  }
}

export function resolveConditionRightExpectedType(
  operator: string,
  leftDataType?: DataSchemaType,
): DataSchemaType | undefined {
  if (operator === 'in') return 'array';
  if (operator === 'gt' || operator === 'gte' || operator === 'lt' || operator === 'lte') {
    return leftDataType === 'integer' || leftDataType === 'number' ? leftDataType : 'number';
  }
  return leftDataType;
}

export function recoerceConstSpec(spec: ParamMappingSpec, expectedType?: string): ParamMappingSpec {
  if (spec.sourceType !== 'const') return spec;
  return {
    sourceType: 'const',
    value: parseConstValueByExpectedType(formatConstValueForInput(spec.value), expectedType),
  };
}

export function normalizeConditionRuleConstValues(
  dsl: FlowDefinition,
  globalVariables: GlobalVariableDto[],
): FlowDefinition {
  const cloned = structuredClone(dsl);

  const walk = (nodes: FlowNode[], parentPath: string | null) => {
    for (const node of nodes) {
      const nodePath = combineNodePath(parentPath, node.name);
      switch (node.type) {
        case 'condition': {
          const variables = collectAvailableVariables(cloned, nodePath, globalVariables);
          for (const branch of node.config.branches) {
            if (!branch.isDefault && branch.rules) {
              for (const rule of branch.rules) {
                if (
                  rule.operator === 'is_empty' ||
                  rule.operator === 'is_not_empty' ||
                  rule.right?.sourceType !== 'const'
                ) {
                  continue;
                }
                const leftDataType =
                  rule.left.sourceType === 'select' && rule.left.path
                    ? resolveVariableNodeByPath(variables, rule.left.path)?.dataType
                    : undefined;
                rule.right = recoerceConstSpec(
                  rule.right,
                  resolveConditionRightExpectedType(rule.operator, leftDataType),
                );
              }
            }
            walk(branch.steps, combineNodePath(nodePath, getBranchPathSegment(node, branch)));
          }
          break;
        }
        case 'foreach':
          walk(node.config.steps, nodePath);
          break;
        case 'parallel':
          for (const branch of node.config.branches) {
            walk(branch.steps, combineNodePath(nodePath, getBranchPathSegment(node, branch)));
          }
          break;
        case 'try_catch':
          walk(node.config.trySteps, combineNodePath(nodePath, 'try'));
          walk(node.config.catchSteps, combineNodePath(nodePath, 'catch'));
          break;
        case 'db_transaction':
          walk(node.config.steps, nodePath);
          break;
        default:
          break;
      }
    }
  };

  walk(cloned.steps, null);
  return cloned;
}
