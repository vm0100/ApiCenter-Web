import type {
  ApiTriggerNode,
  CronTriggerNode,
  DataSchemaNode,
  DataSchemaType,
  FlowDefinition,
  FlowNode,
  GlobalVariableDto,
  ParamMappingSpec,
  VariableTreeNode,
} from '../../types/apicenter.ts';
import {
  findAnyNodeInDsl,
  formatPropertyAccess,
  formatStepsExpression,
  getVarDeclareSchema,
} from './nodeTree.ts';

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

export function resolveVariableNodeByPath(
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

function buildStepOutputNode(node: FlowNode, outputSchema: DataSchemaNode): VariableTreeNode {
  const basePath = formatStepsExpression(node.id);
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
    label: node.name,
    description: node.name,
    dataType: 'object',
    sourceNodeId: node.id,
    children,
  };
}

interface StepTreeEntry {
  parentLabel?: string;
  leaf: VariableTreeNode;
}

function buildStepTreeEntries(entries: StepTreeEntry[]): VariableTreeNode[] {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    counts.set(entry.leaf.label, (counts.get(entry.leaf.label) ?? 0) + 1);
  }
  return entries.map((entry) => {
    if ((counts.get(entry.leaf.label) ?? 0) <= 1 || !entry.parentLabel) return entry.leaf;
    return { ...entry.leaf, label: `${entry.leaf.label} (${entry.parentLabel})` };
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

  if (targetNodeId === dsl.trigger.id) return rootGroups;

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

  const visit = (nodes: FlowNode[], parentLabel: string | undefined, state: LexState): boolean => {
    for (const node of nodes) {
      if (node.id === targetNodeId) {
        resolved = clone(state);
        if (node.type === 'throw_error' && !resolved.catchError) {
          resolved.catchError = buildCatchErrorGroupNode(node.id);
        }
        return true;
      }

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
          break;
        }
        case 'var_assign':
          break;
        case 'condition': {
          for (const b of node.config.branches) {
            const label = parentLabel ? `${parentLabel} / ${b.label}` : b.label;
            if (visit(b.steps, label, clone(state))) return true;
          }
          break;
        }
        case 'foreach': {
          const loopState = clone(state);
          const itemAlias = node.config.itemAlias || 'item';
          const indexAlias = node.config.indexAlias || 'index';
          const sourcePath = extractForeachSourcePath(node.config.source);
          const builtSteps = buildStepTreeEntries(loopState.stepEntries);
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
              itemTemplate = schemaToTreeNode(itemAlias, itemAlias, inferred, node.id);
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
                  node.id,
                )
              : {
                  key: itemAlias,
                  path: itemAlias,
                  label: `${itemAlias} (当前元素)`,
                  description: '当前元素',
                  dataType: 'any',
                  sourceNodeId: node.id,
                },
          );
          loopState.loops.set(indexAlias, {
            key: indexAlias,
            path: indexAlias,
            label: `${indexAlias} (循环索引)`,
            description: '循环索引',
            dataType: 'integer',
            sourceNodeId: node.id,
          });
          if (visit(node.config.steps, node.name, loopState)) return true;
          break;
        }
        case 'while': {
          const whileState = clone(state);
          if (visit(node.config.steps, node.name, whileState)) return true;
          state.stepEntries.push({
            parentLabel,
            leaf: buildStepOutputNode(node, {
              type: 'object',
              properties: { iterations: { type: 'integer', description: '实际循环次数' } },
            }),
          });
          break;
        }
        case 'loop_break':
          state.stepEntries.push({
            parentLabel,
            leaf: buildStepOutputNode(node, {
              type: 'object',
              properties: { broken: { type: 'boolean', description: '是否中断循环' } },
            }),
          });
          break;
        case 'parallel': {
          const merged: StepTreeEntry[] = [];
          for (const b of node.config.branches) {
            const bs = clone(state);
            const before = bs.stepEntries.length;
            const label = parentLabel ? `${parentLabel} / ${b.name}` : b.name;
            if (visit(b.steps, label, bs)) return true;
            merged.push(...bs.stepEntries.slice(before));
          }
          state.stepEntries.push(...merged);
          break;
        }
        case 'try_catch': {
          const ts = clone(state);
          const bt = ts.stepEntries.length;
          if (visit(node.config.trySteps, `${node.name} / try`, ts)) return true;
          const tryNew = ts.stepEntries.slice(bt);

          const cs = clone(state);
          cs.stepEntries.push(...tryNew);
          cs.catchError = buildCatchErrorGroupNode(node.id);
          const bc = cs.stepEntries.length;
          if (visit(node.config.catchSteps, `${node.name} / catch`, cs)) return true;
          const catchNew = cs.stepEntries.slice(bc);

          state.stepEntries.push(...tryNew, ...catchNew);
          break;
        }
        case 'db_transaction': {
          const txs = clone(state);
          const before = txs.stepEntries.length;
          if (visit(node.config.steps, node.name, txs)) return true;
          state.stepEntries.push(...txs.stepEntries.slice(before));
          state.stepEntries.push({
            parentLabel,
            leaf: buildStepOutputNode(node, {
              type: 'object',
              properties: { committed: { type: 'boolean' } },
            }),
          });
          break;
        }
        case 'redis_lock': {
          const ls = clone(state);
          const before = ls.stepEntries.length;
          if (visit(node.config.steps, node.name, ls)) return true;
          state.stepEntries.push(...ls.stepEntries.slice(before));
          state.stepEntries.push({
            parentLabel,
            leaf: buildStepOutputNode(node, {
              type: 'object',
              properties: {
                acquired: { type: 'boolean' },
                released: { type: 'boolean' },
                lockKey: { type: 'string' },
                waitedMs: { type: 'number' },
              },
            }),
          });
          break;
        }
        case 'connector_invoke':
          state.stepEntries.push({
            parentLabel,
            leaf: buildStepOutputNode(node, node.config.outputSchema ?? { type: 'object' }),
          });
          break;
        case 'list_op':
          state.stepEntries.push({
            parentLabel,
            leaf: buildStepOutputNode(node, {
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
  visit(dsl.steps, undefined, rootState);
  const finalState = resolved ?? rootState;
  const stepNodes = buildStepTreeEntries(finalState.stepEntries);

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
  if (stepNodes.length > 0) {
    rootGroups.push({
      key: 'steps',
      path: 'steps',
      label: '上游节点输出 (steps)',
      description: '上游节点输出',
      dataType: 'object',
      children: stepNodes,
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
