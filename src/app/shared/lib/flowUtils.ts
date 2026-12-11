import type {
  ApiTriggerNode,
  ConditionNode,
  CronTriggerNode,
  DataSchemaNode,
  DataSchemaType,
  DragSource,
  DropTarget,
  ExecutionDetailDto,
  ExecutionNodeRecordDto,
  FlowDefinition,
  FlowNode,
  FlowNodeType,
  GlobalVariableDto,
  NodeDescriptorDto,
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
  'while',
  'parallel',
  'try_catch',
  'db_transaction',
]);

const IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function formatPropertyAccess(parentPath: string, key: string): string {
  if (IDENTIFIER_RE.test(key)) return `${parentPath}.${key}`;
  const escaped = key.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return `${parentPath}['${escaped}']`;
}

function generateNodeId(prefix: string, dsl: FlowDefinition): string {
  const existing = new Set<string>();
  existing.add(dsl.trigger.id);
  if (dsl.response) existing.add(dsl.response.id);
  const collect = (nodes: FlowNode[]) => {
    for (const n of nodes) {
      existing.add(n.id);
      for (const childList of getChildStepArrays(n)) collect(childList);
    }
  };
  collect(dsl.steps);

  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '_');
  let i = 1;
  while (existing.has(`${cleanPrefix}_${i}`)) i += 1;
  return `${cleanPrefix}_${i}`;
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
      return [node.config.trySteps, node.config.catchSteps, node.config.finallySteps];
    default:
      return [];
  }
}

export function findNodeById(nodes: FlowNode[], id: string): FlowNode | null {
  for (const n of nodes) {
    if (n.id === id) return n;
    for (const list of getChildStepArrays(n)) {
      const found = findNodeById(list, id);
      if (found) return found;
    }
  }
  return null;
}

export function findAnyNodeInDsl(dsl: FlowDefinition, id: string): FlowNode | null {
  if (dsl.trigger.id === id) return dsl.trigger;
  if (dsl.response?.id === id) return dsl.response;
  return findNodeById(dsl.steps, id);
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
      if (slot === 'finally') return parent.config.finallySteps;
      return null;
    default:
      return null;
  }
}

function isDescendant(root: FlowNode, candidateId: string): boolean {
  for (const list of getChildStepArrays(root)) {
    for (const child of list) {
      if (child.id === candidateId || isDescendant(child, candidateId)) return true;
    }
  }
  return false;
}

function containsNodeType(root: FlowNode, targetType: FlowNodeType): boolean {
  for (const list of getChildStepArrays(root)) {
    for (const child of list) {
      if (child.type === targetType || containsNodeType(child, targetType)) return true;
    }
  }
  return false;
}

function hasAncestorOfType(nodes: FlowNode[], targetId: string, ancestorType: FlowNodeType): boolean {
  const walk = (list: FlowNode[], hasMatch: boolean): boolean => {
    for (const n of list) {
      if (n.id === targetId) return hasMatch || n.type === ancestorType;
      const nextHas = hasMatch || n.type === ancestorType;
      for (const sub of getChildStepArrays(n)) {
        if (walk(sub, nextHas)) return true;
      }
    }
    return false;
  };
  return walk(nodes, false);
}

function getNodeDepth(nodes: FlowNode[], targetId: string, depth = 1): number {
  for (const n of nodes) {
    if (n.id === targetId) return depth;
    for (const sub of getChildStepArrays(n)) {
      const found = getNodeDepth(sub, targetId, depth + 1);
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
  nodeId: string,
): { parentNodeId: string | 'root'; slot: DropTarget['slot']; index: number } | null {
  const idx = dsl.steps.findIndex((n) => n.id === nodeId);
  if (idx >= 0) return { parentNodeId: 'root', slot: 'root', index: idx };

  const walk = (nodes: FlowNode[]): { parentNodeId: string; slot: DropTarget['slot']; index: number } | null => {
    for (const n of nodes) {
      if (n.type === 'foreach' || n.type === 'while' || n.type === 'db_transaction') {
        const i = n.config.steps.findIndex((c) => c.id === nodeId);
        if (i >= 0) return { parentNodeId: n.id, slot: 'steps', index: i };
        const sub = walk(n.config.steps);
        if (sub) return sub;
      } else if (n.type === 'condition' || n.type === 'parallel') {
        for (const b of n.config.branches) {
          const i = b.steps.findIndex((c) => c.id === nodeId);
          if (i >= 0) return { parentNodeId: n.id, slot: `branch:${b.id}`, index: i };
          const sub = walk(b.steps);
          if (sub) return sub;
        }
      } else if (n.type === 'try_catch') {
        const slots: Array<['try' | 'catch' | 'finally', FlowNode[]]> = [
          ['try', n.config.trySteps],
          ['catch', n.config.catchSteps],
          ['finally', n.config.finallySteps],
        ];
        for (const [slotName, arr] of slots) {
          const i = arr.findIndex((c) => c.id === nodeId);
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
      (target.parentNodeId === movingNode.id || isDescendant(movingNode, target.parentNodeId))
    ) {
      return { allowed: false, reason: '不能将容器节点拖入自身或其子节点内' };
    }
    const loc = findNodeLocation(dsl, movingNode.id);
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
  if (node.config.schema) {
    return {
      ...node.config.schema,
      type: 'object',
      properties: node.config.schema.properties ?? {},
    };
  }
  const properties: Record<string, DataSchemaNode> = {};
  for (const item of node.config.items ?? []) {
    if (!item.varName) continue;
    properties[item.varName] =
      item.schema && (item.dataType === 'object' || item.dataType === 'array')
        ? {
            ...item.schema,
            type: item.dataType,
            description: item.description?.trim() || item.schema.description || undefined,
          }
        : {
            type: item.dataType,
            description: item.description?.trim() || undefined,
          };
  }
  return {
    type: 'object',
    ...(node.description?.trim() ? { description: node.description.trim() } : {}),
    properties,
  };
}

export function instantiateNodeFromDescriptor(
  descriptor: NodeDescriptorDto,
  dsl: FlowDefinition,
): FlowNode {
  const id = generateNodeId(descriptor.type, dsl);
  const rawConfig =
    descriptor.defaultConfigByTrigger?.[dsl.triggerType] ??
    descriptor.defaultConfig ??
    {};
  return {
    id,
    name: descriptor.label,
    type: descriptor.type,
    config: structuredClone(rawConfig),
  } as FlowNode;
}

export function cloneNodeWithNewIds(node: FlowNode, dsl: FlowDefinition): FlowNode {
  const cloned = structuredClone(node);
  const used = new Set<string>();
  const collect = (list: FlowNode[]) => {
    for (const n of list) {
      used.add(n.id);
      for (const s of getChildStepArrays(n)) collect(s);
    }
  };
  used.add(dsl.trigger.id);
  if (dsl.response) used.add(dsl.response.id);
  collect(dsl.steps);

  const assign = (n: FlowNode) => {
    let i = 1;
    let nextId = `${n.id}_copy`;
    while (used.has(nextId)) {
      i += 1;
      nextId = `${n.id}_copy_${i}`;
    }
    used.add(nextId);
    n.id = nextId;
    for (const list of getChildStepArrays(n)) {
      for (const child of list) assign(child);
    }
  };
  assign(cloned);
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
  }
  return node;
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
  const tree = schemaToTreeNode('request', 'request', reqSchema, trigger.id);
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
  const tree = schemaToTreeNode('trigger', 'trigger', schema, trigger.id);
  tree.label = '定时触发入参 (trigger)';
  tree.description = '定时触发入参';
  return tree;
}

function buildStepOutputNode(node: FlowNode, outputSchema: DataSchemaNode): VariableTreeNode {
  const basePath = formatPropertyAccess('steps', node.id);
  const children: VariableTreeNode[] = [
    schemaToTreeNode('output', `${basePath}.output`, outputSchema, node.id),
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
        node.id,
      ),
    );
  }
  return {
    key: node.id,
    path: basePath,
    label: `${node.name} (${node.id})`,
    description: node.name,
    dataType: 'object',
    sourceNodeId: node.id,
    children,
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

  if (targetNodeId === dsl.trigger.id) return rootGroups;

  interface LexState {
    vars: Map<string, VariableTreeNode>;
    steps: VariableTreeNode[];
    loops: Map<string, VariableTreeNode>;
  }
  const clone = (s: LexState): LexState => ({
    vars: new Map(s.vars),
    steps: [...s.steps],
    loops: new Map(s.loops),
  });

  let resolved: LexState | null = null;

  const visit = (nodes: FlowNode[], state: LexState): boolean => {
    for (const node of nodes) {
      if (node.id === targetNodeId) {
        resolved = clone(state);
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
              schemaToTreeNode(propName, formatPropertyAccess('vars', propName), propSchema, node.id),
            );
          }
          state.steps.push(buildStepOutputNode(node, rootSchema));
          break;
        }
        case 'var_assign':
          state.steps.push(buildStepOutputNode(node, { type: 'object' }));
          break;
        case 'condition': {
          for (const b of node.config.branches) {
            if (visit(b.steps, clone(state))) return true;
          }
          state.steps.push(
            buildStepOutputNode(node, {
              type: 'object',
              properties: { matchedBranchId: { type: 'string' }, matchedLabel: { type: 'string' } },
            }),
          );
          break;
        }
        case 'foreach': {
          const loopState = clone(state);
          const itemAlias = node.config.itemAlias || 'item';
          const indexAlias = node.config.indexAlias || 'index';
          loopState.loops.set(itemAlias, {
            key: itemAlias,
            path: itemAlias,
            label: `${itemAlias} (当前元素)`,
            description: '当前元素',
            dataType: 'any',
            sourceNodeId: node.id,
          });
          loopState.loops.set(indexAlias, {
            key: indexAlias,
            path: indexAlias,
            label: `${indexAlias} (循环索引)`,
            description: '循环索引',
            dataType: 'integer',
            sourceNodeId: node.id,
          });
          if (visit(node.config.steps, loopState)) return true;
          state.steps.push(
            buildStepOutputNode(node, {
              type: 'object',
              properties: { totalCount: { type: 'integer' }, completedCount: { type: 'integer' } },
            }),
          );
          break;
        }
        case 'while': {
          const loopState = clone(state);
          const indexAlias = node.config.indexAlias || 'iterIndex';
          loopState.loops.set(indexAlias, {
            key: indexAlias,
            path: indexAlias,
            label: `${indexAlias} (循环索引)`,
            description: '循环索引',
            dataType: 'integer',
            sourceNodeId: node.id,
          });
          if (visit(node.config.steps, loopState)) return true;
          state.steps.push(
            buildStepOutputNode(node, {
              type: 'object',
              properties: { completedCount: { type: 'integer' }, hitLimit: { type: 'boolean' } },
            }),
          );
          break;
        }
        case 'parallel': {
          const merged: VariableTreeNode[] = [];
          for (const b of node.config.branches) {
            const bs = clone(state);
            const before = bs.steps.length;
            if (visit(b.steps, bs)) return true;
            merged.push(...bs.steps.slice(before));
          }
          state.steps.push(...merged);
          state.steps.push(
            buildStepOutputNode(node, {
              type: 'object',
              properties: {
                branchCount: { type: 'integer' },
                succeededCount: { type: 'integer' },
                failedBranches: { type: 'array', items: { type: 'string' } },
              },
            }),
          );
          break;
        }
        case 'try_catch': {
          const ts = clone(state);
          const bt = ts.steps.length;
          if (visit(node.config.trySteps, ts)) return true;
          const tryNew = ts.steps.slice(bt);

          const cs = clone(state);
          cs.steps.push(...tryNew);
          cs.vars.set(
            '__error',
            schemaToTreeNode(
              '__error',
              'vars.__error',
              {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  message: { type: 'string' },
                  nodeId: { type: 'string' },
                  nodeName: { type: 'string' },
                  scopePath: { type: 'string' },
                  httpStatus: { type: 'integer' },
                },
              },
              node.id,
            ),
          );
          const bc = cs.steps.length;
          if (visit(node.config.catchSteps, cs)) return true;
          const catchNew = cs.steps.slice(bc);

          const fs = clone(state);
          fs.steps.push(...tryNew, ...catchNew);
          const bf = fs.steps.length;
          if (visit(node.config.finallySteps, fs)) return true;
          state.steps.push(...tryNew, ...catchNew, ...fs.steps.slice(bf));
          break;
        }
        case 'db_transaction': {
          const txs = clone(state);
          const before = txs.steps.length;
          if (visit(node.config.steps, txs)) return true;
          state.steps.push(...txs.steps.slice(before));
          state.steps.push(
            buildStepOutputNode(node, {
              type: 'object',
              properties: { committed: { type: 'boolean' } },
            }),
          );
          break;
        }
        case 'http_request':
          state.steps.push(
            buildStepOutputNode(node, {
              type: 'object',
              properties: {
                statusCode: { type: 'integer' },
                headers: { type: 'object' },
                body: node.config.outputSchema ?? { type: 'any' },
                durationMs: { type: 'integer' },
                ok: { type: 'boolean' },
              },
            }),
          );
          break;
        case 'connector_invoke':
          state.steps.push(buildStepOutputNode(node, node.config.outputSchema ?? { type: 'object' }));
          break;
        case 'list_op':
          state.steps.push(
            buildStepOutputNode(node, {
              type: node.config.operation === 'count' ? 'integer' : 'any',
            }),
          );
          break;
        case 'json_transform':
          state.steps.push(
            buildStepOutputNode(
              node,
              node.config.mode === 'stringify'
                ? { type: 'string' }
                : node.config.targetSchema ?? { type: 'any' },
            ),
          );
          break;
        case 'cache_op':
          state.steps.push(
            buildStepOutputNode(node, {
              type: 'object',
              properties:
                node.config.operation === 'get'
                  ? { hit: { type: 'boolean' }, value: { type: 'any' } }
                  : { ok: { type: 'boolean' } },
            }),
          );
          break;
        default:
          break;
      }
    }
    return false;
  };

  const rootState: LexState = { vars: new Map(), steps: [], loops: new Map() };
  visit(dsl.steps, rootState);
  const finalState = resolved ?? rootState;

  for (const loopVar of finalState.loops.values()) rootGroups.push(loopVar);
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
  if (finalState.steps.length > 0) {
    rootGroups.push({
      key: 'steps',
      path: 'steps',
      label: '上游节点输出 (steps)',
      description: '上游节点输出',
      dataType: 'object',
      children: finalState.steps,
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
    if (child.key === '__error') continue;
    const sourceId = child.sourceNodeId || '__vars__';
    let group = groupsByNode.get(sourceId);
    if (!group) {
      const declNode = child.sourceNodeId ? findAnyNodeInDsl(dsl, child.sourceNodeId) : null;
      const areaName = declNode?.name?.trim() || child.sourceNodeId || '流程变量';
      group = {
        key: sourceId,
        path: `__group__:${sourceId}`,
        label: declNode ? `${areaName} (${declNode.id})` : '流程变量 (vars)',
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
      if (node.key === '__error') continue;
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

export function indexRecordsByScope(
  nodes: ExecutionNodeRecordDto[],
): Map<string, ExecutionNodeRecordDto[]> {
  const map = new Map<string, ExecutionNodeRecordDto[]>();
  for (const rec of nodes) {
    const list = map.get(rec.scopePath);
    if (list) list.push(rec);
    else map.set(rec.scopePath, [rec]);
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

  const recordOne = (nodeId: string, scopePath: string) => {
    const attempts = recordIndex.get(scopePath) ?? [];
    const latest = attempts[attempts.length - 1] ?? null;
    result.set(nodeId, {
      scopePath,
      status: latest ? latest.status : 'skipped',
      durationMs: latest ? latest.durationMs : null,
      attempt: latest ? latest.attempt : 0,
      totalAttempts: attempts.length,
      latestRecord: latest,
      allAttempts: attempts,
    });
  };

  const walk = (nodes: FlowNode[], parentScope: string) => {
    for (const node of nodes) {
      const scopePath = `${parentScope}/${node.id}`;
      recordOne(node.id, scopePath);
      switch (node.type) {
        case 'condition':
          for (const b of node.config.branches) walk(b.steps, `${scopePath}[${b.id}]`);
          break;
        case 'foreach':
        case 'while': {
          const iter = activeIterations[node.id] ?? 0;
          walk(node.config.steps, `${scopePath}[${iter}]`);
          break;
        }
        case 'parallel':
          for (const b of node.config.branches) walk(b.steps, `${scopePath}[${b.id}]`);
          break;
        case 'try_catch':
          walk(node.config.trySteps, `${scopePath}[try]`);
          walk(node.config.catchSteps, `${scopePath}[catch]`);
          walk(node.config.finallySteps, `${scopePath}[finally]`);
          break;
        case 'db_transaction':
          walk(node.config.steps, `${scopePath}[tx]`);
          break;
        default:
          break;
      }
    }
  };

  recordOne(detail.flowDsl.trigger.id, `root/${detail.flowDsl.trigger.id}`);
  walk(detail.flowDsl.steps, 'root');
  if (detail.flowDsl.response) {
    recordOne(detail.flowDsl.response.id, `root/${detail.flowDsl.response.id}`);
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

export function extractLoopIterationCounts(
  nodes: ExecutionNodeRecordDto[],
  loopNodeId: string,
): number[] {
  const indices = new Set<number>();
  const re = new RegExp(`/${loopNodeId}\\[(\\d+)\\]`);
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
    case 'var_declare': {
      const keys = Object.keys(getVarDeclareSchema(node).properties ?? {});
      return keys.length > 0
        ? `${keys.length} 个属性: ${keys.slice(0, 3).join(', ')}`
        : 'object 变量对象（点击添加属性）';
    }
    case 'var_assign':
      if (node.description?.trim()) return node.description.trim();
      return `${node.config.assignments.length} 项赋值: ${node.config.assignments.map((a) => a.targetPath || '?').slice(0, 2).join(', ')}`;
    case 'list_op':
      return `${node.config.operation} 算子`;
    case 'json_transform':
      return `模式: ${node.config.mode}`;
    case 'condition':
      return `${(node as ConditionNode).config.branches.length} 条分支`;
    case 'foreach':
      return `item=${node.config.itemAlias} · index=${node.config.indexAlias}`;
    case 'while':
      return `${node.config.conditionExpr} (上限 ${node.config.maxIterations})`;
    case 'parallel':
      return `${node.config.branches.length} 路并行 · ${node.config.failStrategy}`;
    case 'try_catch':
      return `try(${node.config.trySteps.length}) / catch(${node.config.catchSteps.length}) / finally(${node.config.finallySteps.length})`;
    case 'throw_error':
      return `${node.config.errorCode} (${node.config.httpStatusCode})`;
    case 'early_return':
      return node.config.status ? `Cron: ${node.config.status}` : '短路返回响应';
    case 'http_request':
      return `${node.config.method} ${node.config.url.sourceType === 'const' ? String(node.config.url.value) : '(动态 URL)'}`;
    case 'connector_invoke':
      return node.config.mode === 'inline_sql'
        ? `${node.config.connectionCode || '未选连接'} · 内联 SQL`
        : `${node.config.connectionCode || '未选连接'}.${node.config.actionCode || '?'}`;
    case 'db_transaction':
      return `${node.config.connectionCode || '未选连接'} · ${node.config.isolationLevel}`;
    case 'cache_op':
      return `${node.config.operation.toUpperCase()} 缓存操作`;
  }
}
