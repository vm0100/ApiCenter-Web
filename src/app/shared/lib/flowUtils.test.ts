import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildAssignableVariableTree,
  buildFlowGroupPathOptions,
  canDropNode,
  collectAssignableVariableOptions,
  collectAvailableVariables,
  collectFlowGroupSubtreeIds,
  extractLoopIterationCounts,
  extractScopeIterations,
  findFirstFailureFocus,
  findFlowGroupPath,
  findNodeLocation,
  flattenFlowGroups,
  getSubtreeFlowCount,
  getVarDeclareSchema,
  indexRecordsByScope,
  instantiateConnectorNode,
  instantiateNodeFromDescriptor,
  normalizeConditionRuleConstValues,
  parseConstValueByExpectedType,
  projectReplayNodes,
  recoerceConstSpec,
  resolveConditionRightExpectedType,
  summarizeNodeSubtitle,
} from './flowUtils.ts';
import { buildFlowContextDts } from '../editor/adapters/flowContextDts.ts';
import type {
  ConnectionDto,
  ExecutionDetailDto,
  ExecutionNodeRecordDto,
  FlowDefinition,
  FlowNode,
} from '../types/apicenter.ts';
import { createInitialStore } from '../../../../server/store.ts';
import { useFlowEditorStore } from '../../stores/flowEditorStore.ts';

function buildMinimalFlow(): FlowDefinition {
  return {
    schemaVersion: '2.0',
    flowCode: 'test_var_schema',
    name: '测试变量结构传递',
    triggerType: 'api',
    tags: [],
    description: '',
    settings: {
      timeoutMs: 10000,
      traceMode: 'all',
      traceSampleRate: 1,
      slowThresholdMs: 2000,
      maxNestingDepth: 16,
      maxNodeCount: 200,
      maxExecutedSteps: 2000,
    },
    trigger: {
      name: 'API 请求',
      type: 'api_trigger',
      config: {
        method: 'POST',
        path: '/v1/test',
        parameters: [],
        body: { mode: 'none' },
        auth: { type: 'none' },
      },
    },
    steps: [
      {
        name: '用户信息初始化',
        type: 'var_declare',
        config: {
          schema: {
            type: 'object',
            description: '流程初始变量对象',
            properties: {
              userProfile: {
                type: 'object',
                description: '用户信息',
                properties: {
                  tenantCode: { type: 'string', description: '租户编码' },
                  meta: {
                    type: 'object',
                    description: '扩展属性',
                    properties: {
                      role: { type: 'string', description: '角色' },
                    },
                  },
                },
              },
              retryCount: {
                type: 'integer',
                description: '重试次数',
              },
            },
          },
        },
      },
      {
        name: '设置变量',
        type: 'var_assign',
        config: {
          assignments: [],
        },
      },
    ],
    response: null,
  };
}

describe('flowUtils variable schema propagation', () => {
  it('builds an array itemNode from schema and rebases its fields onto the foreach alias', () => {
    const flow = buildMinimalFlow();
    const [declare, assign] = flow.steps;
    assert.equal(declare.type, 'var_declare');
    declare.config.schema = {
      type: 'object',
      properties: {
        orders: {
          type: 'array',
          items: { type: 'object', properties: { id: { type: 'integer' } } },
        },
      },
    };
    flow.steps[1] = {
      name: '遍历订单',
      type: 'foreach',
      config: {
        source: { sourceType: 'select', path: 'vars.orders' },
        itemAlias: 'order',
        indexAlias: 'index',
        maxIterations: 10,
        steps: [assign],
      },
    };
    const roots = collectAvailableVariables(flow, '遍历订单/设置变量', []);
    const vars = roots.find((root) => root.key === 'vars');
    const item = vars?.children?.find((child) => child.key === 'orders')?.itemNode;
    assert.equal(item?.dataType, 'object');
    assert.equal(item.children?.[0].path, 'vars.orders[0].id');
    assert.equal(item.children[0].dataType, 'integer');
    const order = roots.find((root) => root.key === 'order');
    assert.equal(order?.dataType, 'object');
    assert.equal(order.children?.[0].path, 'order.id');
    assert.equal(order.children[0].dataType, 'integer');
  });

  it('instantiates var_declare and var_assign from backend descriptors with clean defaults', () => {
    const flow = buildMinimalFlow();
    const descriptors = createInitialStore().nodeDescriptors;
    const declareDesc = descriptors.find((d) => d.type === 'var_declare');
    const assignDesc = descriptors.find((d) => d.type === 'var_assign');
    assert.ok(declareDesc);
    assert.ok(assignDesc);
    const declareNode = instantiateNodeFromDescriptor(declareDesc, flow);
    const assignNode = instantiateNodeFromDescriptor(assignDesc, flow);
    assert.equal(declareNode.name, '创建变量');
    assert.equal(assignNode.name, '设置变量_2');
    assert.equal(declareNode.type, 'var_declare');
    assert.deepEqual(declareNode.config.schema, { type: 'object', properties: {} });
  });

  it('instantiates connector_invoke pre-bound to the picked connection', () => {
    const flow = buildMinimalFlow();
    const store = createInitialStore();
    const descriptor = store.nodeDescriptors.find((d) => d.type === 'connector_invoke');
    const stored = store.connections.find((c) => c.meta.code === 'shared_redis');
    assert.ok(descriptor);
    assert.ok(stored);
    const connection: ConnectionDto = {
      ...stored.meta,
      secrets: {},
      actionCount: stored.actions.length,
      actions: stored.actions as ConnectionDto['actions'],
    };

    const node = instantiateConnectorNode(descriptor, flow, connection);

    assert.equal(node.type, 'connector_invoke');
    assert.equal(node.name, '共享缓存集群 (Redis)');
    assert.deepEqual(node.config, {
      mode: 'action',
      connectionCode: 'shared_redis',
      actionCode: '',
      settings: {},
      inputs: {},
    });
  });

  it('propagates object-based var_declare properties to vars downstream without duplicating in steps', () => {
    const flow = buildMinimalFlow();
    const varsTree = collectAvailableVariables(flow, '设置变量', []);
    const varsGroup = varsTree.find((g) => g.key === 'vars');
    const stepsGroup = varsTree.find((g) => g.key === 'steps');
    assert.ok(varsGroup);
    assert.equal(stepsGroup, undefined);

    const profileNode = varsGroup.children?.find((c) => c.key === 'userProfile');
    assert.ok(profileNode);
    assert.equal(profileNode.description, '用户信息');
    assert.equal(profileNode.dataType, 'object');
    assert.equal(profileNode.children?.[0]?.path, 'vars.userProfile.tenantCode');
    assert.equal(profileNode.children?.[1]?.children?.[0]?.path, 'vars.userProfile.meta.role');

    const assignable = collectAssignableVariableOptions(varsTree);
    assert.deepEqual(
      assignable.map((o) => o.value),
      [
        'userProfile',
        'userProfile.tenantCode',
        'userProfile.meta',
        'userProfile.meta.role',
        'retryCount',
      ],
    );
    assert.equal(assignable[1].label, 'userProfile.tenantCode (租户编码) · string');
  });

  it('normalizes var_declare object schema without legacy items fallback', () => {
    const schema = getVarDeclareSchema({
      name: '对象变量节点',
      type: 'var_declare',
      config: {
        schema: {
          type: 'object',
          description: '分页与租户',
          properties: {
            pageLimit: { type: 'integer', description: '查询上限', default: 20 },
          },
        },
      },
    });
    assert.equal(schema.type, 'object');
    assert.deepEqual(schema.properties?.pageLimit, {
      type: 'integer',
      description: '查询上限',
      default: 20,
    });
  });

  it('projects replay records using backend parent scopePath plus nodeId', () => {
    const flow = buildMinimalFlow();
    const detail: ExecutionDetailDto = {
      executionId: 'exec_1',
      traceId: 'tr_1',
      flowId: 'flow_1',
      flowCode: flow.flowCode,
      flowName: flow.name,
      flowVersion: 1,
      triggerType: 'api',
      triggerSource: 'debug',
      status: 'succeeded',
      startedAt: '2026-12-10T00:00:00Z',
      finishedAt: '2026-12-10T00:00:01Z',
      durationMs: 12,
      summary: {},
      errorSummary: null,
      entryInput: {},
      response: null,
      flowDsl: flow,
      nodes: [
        {
          seqNo: 1,
          parentSeqNo: null,
          nodeId: 'API 请求',
          nodeType: 'api_trigger',
          nodeName: 'API 请求',
          scopePath: 'root',
          iterationIndex: null,
          attempt: 1,
          status: 'succeeded',
          startedAt: '2026-12-10T00:00:00Z',
          durationMs: 2,
          truncated: false,
          input: {},
          output: {},
          meta: {},
          logs: [],
          error: null,
        },
        {
          seqNo: 2,
          parentSeqNo: null,
          nodeId: '用户信息初始化',
          nodeType: 'var_declare',
          nodeName: '用户信息初始化',
          scopePath: 'root',
          iterationIndex: null,
          attempt: 1,
          status: 'succeeded',
          startedAt: '2026-12-10T00:00:00Z',
          durationMs: 3,
          truncated: false,
          input: {},
          output: { retryCount: 0 },
          meta: {},
          logs: [],
          error: null,
        },
      ],
    };
    const index = indexRecordsByScope(detail.nodes);
    assert.deepEqual(index.get('root::API 请求')?.map((r) => r.nodeId), ['API 请求']);
    assert.deepEqual(index.get('root::用户信息初始化')?.map((r) => r.nodeId), ['用户信息初始化']);
    const projected = projectReplayNodes(detail, index, {});
    assert.equal(projected.get('API 请求')?.status, 'succeeded');
    assert.equal(projected.get('API 请求')?.scopePath, 'root/API 请求');
    assert.equal(projected.get('用户信息初始化')?.status, 'succeeded');
    assert.equal(projected.get('设置变量')?.status, 'skipped');
  });

  it('builds nested full-path steps and renders nested TypeScript declarations for nested containers', () => {
    const flow = buildMinimalFlow();
    flow.steps = [
      {
        name: '判断',
        type: 'condition',
        config: {
          branches: [
            {
              id: 'branch_high',
              label: '高额',
              isDefault: false,
              mode: 'rules',
              rules: [],
              steps: [
                {
                  name: '子步骤',
                  type: 'connector_invoke',
                  config: {
                    mode: 'action',
                    connectionCode: 'demo_conn',
                    actionCode: 'demo_action',
                    settings: {},
                    inputs: {},
                    outputSchema: {
                      type: 'object',
                      properties: { amount: { type: 'number' } },
                    },
                  },
                },
                {
                  name: '后续步骤',
                  type: 'var_assign',
                  config: { assignments: [] },
                },
              ],
            },
          ],
        },
      },
    ];

    const roots = collectAvailableVariables(flow, '判断/高额/后续步骤', []);
    const steps = roots.find((root) => root.key === 'steps');
    assert.equal(steps?.children?.some((child) => child.key === '判断'), false);
    const sub = steps?.children?.find((child) => child.key === '子步骤');
    const output = sub?.children?.find((child) => child.key === 'output');
    assert.equal(output?.path, "steps['判断']['高额']['子步骤'].output");
    assert.equal(
      output?.children?.[0]?.path,
      "steps['判断']['高额']['子步骤'].output.amount",
    );

    const lib = buildFlowContextDts(roots);
    assert.match(lib.content, /declare const steps: \{/);
    assert.match(lib.content, /"判断": \{/);
    assert.match(lib.content, /"高额": \{/);
    assert.match(lib.content, /"子步骤": \{/);
    assert.match(lib.content, /output: \{\n\s+amount: number;\n\s+\};/);
  });

  it('exposes caught error as top-level error group instead of vars.__error', () => {
    const flow = buildMinimalFlow();
    flow.steps = [
      {
        name: '捕获',
        type: 'try_catch',
        config: {
          trySteps: [],
          catchSteps: [
            {
              name: '记录异常',
              type: 'var_assign',
              config: { assignments: [] },
            },
          ],
        },
      },
    ];
    const roots = collectAvailableVariables(flow, '捕获/catch/记录异常', []);
    const errorGroup = roots.find((root) => root.key === 'error');
    assert.ok(errorGroup);
    assert.equal(errorGroup.path, 'error');
    assert.equal(errorGroup.children?.find((c) => c.key === 'code')?.path, 'error.code');
    assert.equal(errorGroup.children?.find((c) => c.key === 'message')?.path, 'error.message');
    const varsGroup = roots.find((root) => root.key === 'vars');
    assert.equal(varsGroup?.children?.find((c) => c.key === '__error'), undefined);
  });

  it('returns empty projection map when ExecutionDetailDto.flowDsl is null', () => {
    const flow = buildMinimalFlow();
    const detail: ExecutionDetailDto = {
      executionId: 'exec_null',
      traceId: 'tr_null',
      flowId: 'flow_1',
      flowCode: flow.flowCode,
      flowName: flow.name,
      flowVersion: 1,
      triggerType: 'api',
      triggerSource: 'debug',
      status: 'succeeded',
      startedAt: '2026-12-10T00:00:00Z',
      finishedAt: '2026-12-10T00:00:01Z',
      durationMs: 1,
      summary: {},
      errorSummary: null,
      entryInput: {},
      response: null,
      flowDsl: null,
      nodes: [],
    };
    const projected = projectReplayNodes(detail, indexRecordsByScope(detail.nodes), {});
    assert.equal(projected.size, 0);
  });

  it('flattens hierarchical flow groups returned by backend tree API', () => {
    const flat = flattenFlowGroups([
      {
        id: 'grp_1',
        groupId: 'grp_1',
        parentId: null,
        name: '根分组',
        sortOrder: 1,
        flowCount: 2,
        children: [
          {
            id: 'grp_1_1',
            groupId: 'grp_1_1',
            parentId: 'grp_1',
            name: '子分组',
            sortOrder: 1,
            flowCount: 1,
            children: [],
          },
        ],
      },
    ]);
    assert.deepEqual(
      flat.map((g) => g.groupId),
      ['grp_1', 'grp_1_1'],
    );
  });

  it('computes subtree ids, counts, path options, and excludes subtree to avoid cycles', () => {
    const tree = [
      {
        groupId: 'grp_ecom',
        parentId: null,
        name: '电商项目',
        sortOrder: 1,
        flowCount: 1,
        children: [
          {
            groupId: 'grp_order',
            parentId: 'grp_ecom',
            name: '订单模块',
            sortOrder: 1,
            flowCount: 2,
            children: [
              {
                groupId: 'grp_refund',
                parentId: 'grp_order',
                name: '售后退款',
                sortOrder: 1,
                flowCount: 3,
                children: [],
              },
            ],
          },
          {
            groupId: 'grp_pay',
            parentId: 'grp_ecom',
            name: '支付模块',
            sortOrder: 2,
            flowCount: 4,
            children: [],
          },
        ],
      },
      {
        groupId: 'grp_common',
        parentId: null,
        name: '公共服务',
        sortOrder: 2,
        flowCount: 5,
        children: [],
      },
    ];

    assert.deepEqual(collectFlowGroupSubtreeIds(tree, 'grp_order'), ['grp_order', 'grp_refund']);
    assert.deepEqual(collectFlowGroupSubtreeIds(tree, 'grp_missing'), []);
    assert.equal(getSubtreeFlowCount(tree[0]), 10);
    assert.equal(getSubtreeFlowCount(tree[0].children![0]), 5);
    assert.equal(findFlowGroupPath(tree, 'grp_refund'), '电商项目 / 订单模块 / 售后退款');
    assert.equal(findFlowGroupPath(tree, 'grp_missing'), null);
    assert.deepEqual(buildFlowGroupPathOptions(tree), [
      { value: 'grp_ecom', label: '电商项目' },
      { value: 'grp_order', label: '电商项目 / 订单模块' },
      { value: 'grp_refund', label: '电商项目 / 订单模块 / 售后退款' },
      { value: 'grp_pay', label: '电商项目 / 支付模块' },
      { value: 'grp_common', label: '公共服务' },
    ]);
    assert.deepEqual(buildFlowGroupPathOptions(tree, 'grp_order'), [
      { value: 'grp_ecom', label: '电商项目' },
      { value: 'grp_pay', label: '电商项目 / 支付模块' },
      { value: 'grp_common', label: '公共服务' },
    ]);
  });

  it('shows subtitles only for entry/exit nodes and hides subtitles for intermediate nodes', () => {
    const flow = buildMinimalFlow();
    assert.equal(summarizeNodeSubtitle(flow.trigger), 'POST /v1/test');
    const assignNode = flow.steps[1];
    if (assignNode.type !== 'var_assign') throw new Error('expected var_assign node');
    assert.equal(summarizeNodeSubtitle(assignNode), '');
    assignNode.config.assignments = [
      { targetPath: 'pageLimit', value: { sourceType: 'const', value: 50 } },
    ];
    assert.equal(summarizeNodeSubtitle(assignNode), '');
  });

  it('groups assignable variables by declaring var_declare node region', () => {
    const flow = buildMinimalFlow();
    const varsTree = collectAvailableVariables(flow, '设置变量', []);
    const grouped = buildAssignableVariableTree(varsTree, flow);
    assert.equal(grouped.length, 1);
    assert.equal(grouped[0].label, '用户信息初始化');
    assert.equal(grouped[0].path, '__group__:用户信息初始化');
    assert.equal(grouped[0].children?.length, 2);
    assert.equal(grouped[0].children?.[0].path, 'vars.userProfile');
  });

  it('extracts nested loop iteration indices from execution scopePath', () => {
    assert.deepEqual(
      extractScopeIterations('root/foreach_orders[2]/nested_loop[1]/http_call'),
      { foreach_orders: 2, nested_loop: 1 },
    );
    assert.deepEqual(extractScopeIterations('root/api_trigger_1'), {});
    const focus = findFirstFailureFocus([
      {
        seqNo: 1,
        parentSeqNo: null,
        nodeId: '遍历订单',
        nodeName: '遍历',
        nodeType: 'foreach',
        scopePath: 'root/遍历订单',
        iterationIndex: null,
        attempt: 1,
        status: 'succeeded',
        startedAt: '2026-01-01T00:00:00.000Z',
        durationMs: 12,
        truncated: false,
        input: null,
        output: null,
        meta: {},
        logs: [],
        error: null,
      },
      {
        seqNo: 2,
        parentSeqNo: 1,
        nodeId: '遍历订单/调用下游',
        nodeName: '调用下游',
        nodeType: 'connector_invoke',
        scopePath: 'root/遍历订单[3]/调用下游',
        iterationIndex: 3,
        attempt: 1,
        status: 'failed',
        startedAt: '2026-01-01T00:00:00.012Z',
        durationMs: 45,
        truncated: false,
        input: null,
        output: null,
        meta: {},
        logs: [],
        error: { code: 'HTTP_ERROR', message: 'upstream failed' },
      },
    ]);
    assert.deepEqual(focus, {
      scopePath: 'root/遍历订单[3]/调用下游',
      nodeId: '遍历订单/调用下游',
      iterations: { 遍历订单: 3 },
    });
  });

  it('extracts loop iteration counts for loop names and full paths', () => {
    const nodes: ExecutionNodeRecordDto[] = [
      {
        seqNo: 1,
        parentSeqNo: null,
        nodeId: '判断/高额/遍历订单',
        nodeName: '遍历订单',
        nodeType: 'foreach',
        scopePath: 'root/判断[高额]',
        iterationIndex: null,
        attempt: 1,
        status: 'succeeded',
        startedAt: '2026-01-01T00:00:00.000Z',
        durationMs: 1,
        truncated: false,
        input: null,
        output: null,
        meta: {},
        logs: [],
        error: null,
      },
      {
        seqNo: 2,
        parentSeqNo: 1,
        nodeId: '判断/高额/遍历订单/子步骤',
        nodeName: '子步骤',
        nodeType: 'connector_invoke',
        scopePath: 'root/判断[高额]/遍历订单[0]',
        iterationIndex: 0,
        attempt: 1,
        status: 'succeeded',
        startedAt: '2026-01-01T00:00:00.000Z',
        durationMs: 1,
        truncated: false,
        input: null,
        output: null,
        meta: {},
        logs: [],
        error: null,
      },
      {
        seqNo: 3,
        parentSeqNo: 1,
        nodeId: '判断/高额/遍历订单/子步骤',
        nodeName: '子步骤',
        nodeType: 'connector_invoke',
        scopePath: 'root/判断[高额]/遍历订单[2]',
        iterationIndex: 2,
        attempt: 1,
        status: 'succeeded',
        startedAt: '2026-01-01T00:00:00.000Z',
        durationMs: 1,
        truncated: false,
        input: null,
        output: null,
        meta: {},
        logs: [],
        error: null,
      },
    ];
    assert.deepEqual(extractLoopIterationCounts(nodes, '遍历订单'), [0, 2]);
    assert.deepEqual(extractLoopIterationCounts(nodes, '判断/高额/遍历订单'), [0, 2]);
  });

  it('instantiates all 16 descriptor node types cleanly with isolated config objects', () => {
    const store = createInitialStore();
    assert.equal(store.nodeDescriptors.length, 16);
    const apiFlow = buildMinimalFlow();
    const cronFlow = { ...buildMinimalFlow(), triggerType: 'cron' as const };

    for (const descriptor of store.nodeDescriptors) {
      const a = instantiateNodeFromDescriptor(descriptor, apiFlow);
      const b = instantiateNodeFromDescriptor(descriptor, {
        ...cronFlow,
        steps: [...cronFlow.steps, a],
      });
      assert.equal(a.type, descriptor.type);
      assert.equal(b.type, descriptor.type);
      assert.notEqual(a.name, b.name);
      assert.notEqual(a.config, b.config);
      (a.config as Record<string, unknown>).__probe = 1;
      assert.equal((b.config as Record<string, unknown>).__probe, undefined);
    }
  });

  it('defaults const values to string and parses by expectedType with raw-string fallback on failure', () => {
    assert.strictEqual(parseConstValueByExpectedType('200'), '200');
    assert.strictEqual(parseConstValueByExpectedType('true'), 'true');
    assert.strictEqual(parseConstValueByExpectedType('200', 'any'), '200');
    assert.strictEqual(parseConstValueByExpectedType('200', 'string'), '200');
    assert.strictEqual(parseConstValueByExpectedType('true', 'string'), 'true');

    assert.strictEqual(parseConstValueByExpectedType('200', 'integer'), 200);
    assert.strictEqual(parseConstValueByExpectedType('12.5', 'integer'), '12.5');
    assert.strictEqual(parseConstValueByExpectedType('12.5', 'number'), 12.5);
    assert.strictEqual(parseConstValueByExpectedType('abc', 'number'), 'abc');

    assert.strictEqual(parseConstValueByExpectedType('true', 'boolean'), true);
    assert.strictEqual(parseConstValueByExpectedType('FALSE', 'boolean'), false);
    assert.strictEqual(parseConstValueByExpectedType('yes', 'boolean'), 'yes');

    assert.deepEqual(parseConstValueByExpectedType('[1,2,3]', 'array'), [1, 2, 3]);
    assert.strictEqual(parseConstValueByExpectedType('[1,2', 'array'), '[1,2');
    assert.strictEqual(parseConstValueByExpectedType('{"a":1}', 'array'), '{"a":1}');

    assert.deepEqual(parseConstValueByExpectedType('{"a":1}', 'object'), { a: 1 });
    assert.strictEqual(parseConstValueByExpectedType('[1,2]', 'object'), '[1,2]');
    assert.strictEqual(parseConstValueByExpectedType('{bad}', 'object'), '{bad}');

    assert.deepEqual(
      recoerceConstSpec({ sourceType: 'const', value: 200 }, 'string'),
      { sourceType: 'const', value: '200' },
    );
    assert.deepEqual(
      recoerceConstSpec({ sourceType: 'const', value: '200' }, 'integer'),
      { sourceType: 'const', value: 200 },
    );
    assert.deepEqual(
      recoerceConstSpec({ sourceType: 'select', path: 'vars.x' }, 'integer'),
      { sourceType: 'select', path: 'vars.x' },
    );
  });

  it('infers foreach item dataType from const arrays for condition right-hand coercion', () => {
    const inspectItem = (value: unknown[]) => {
      const flow = buildMinimalFlow();
      const targetStep = makeStep('条件目标');
      flow.steps = [
        {
          name: '遍历循环',
          type: 'foreach',
          config: {
            source: { sourceType: 'const', value },
            itemAlias: 'item',
            indexAlias: 'index',
            maxIterations: 100,
            steps: [targetStep],
          },
        },
      ];
      const roots = collectAvailableVariables(flow, '遍历循环/条件目标', []);
      return {
        item: roots.find((r) => r.key === 'item'),
        index: roots.find((r) => r.key === 'index'),
      };
    };

    const intLoop = inspectItem([1, 2, 3, 4]);
    assert.equal(intLoop.item?.dataType, 'integer');
    assert.equal(intLoop.index?.dataType, 'integer');
    assert.strictEqual(
      parseConstValueByExpectedType('1', resolveConditionRightExpectedType('eq', intLoop.item?.dataType)),
      1,
    );

    assert.equal(inspectItem([1, 2.5]).item?.dataType, 'number');
    assert.equal(inspectItem(['a', 'b']).item?.dataType, 'string');
    assert.equal(inspectItem([true, false]).item?.dataType, 'boolean');
    assert.equal(inspectItem([1, 'a']).item?.dataType, 'any');
    assert.equal(inspectItem([]).item?.dataType, 'any');

    const objLoop = inspectItem([{ id: 1, name: 'a' }]);
    assert.equal(objLoop.item?.dataType, 'object');
    assert.equal(objLoop.item?.children?.find((c) => c.key === 'id')?.dataType, 'integer');
    assert.equal(objLoop.item?.children?.find((c) => c.key === 'id')?.path, 'item.id');
    assert.equal(objLoop.item?.children?.find((c) => c.key === 'name')?.dataType, 'string');
  });

  it('resolves condition right expectedType and recoerces const values on left/operator change', () => {
    assert.equal(resolveConditionRightExpectedType('gt', 'any'), 'number');
    assert.equal(resolveConditionRightExpectedType('gte', undefined), 'number');
    assert.equal(resolveConditionRightExpectedType('lt', 'integer'), 'integer');
    assert.equal(resolveConditionRightExpectedType('lte', 'number'), 'number');
    assert.equal(resolveConditionRightExpectedType('in', 'integer'), 'array');
    assert.equal(resolveConditionRightExpectedType('eq', 'integer'), 'integer');

    assert.deepEqual(
      recoerceConstSpec({ sourceType: 'const', value: '1' }, resolveConditionRightExpectedType('gt', 'any')),
      { sourceType: 'const', value: 1 },
    );
    assert.deepEqual(
      recoerceConstSpec({ sourceType: 'const', value: '[1,2]' }, resolveConditionRightExpectedType('in', 'integer')),
      { sourceType: 'const', value: [1, 2] },
    );
    assert.deepEqual(
      recoerceConstSpec({ sourceType: 'const', value: '1' }, resolveConditionRightExpectedType('eq', 'integer')),
      { sourceType: 'const', value: 1 },
    );
  });

  it('normalizes existing string const right values inside foreach condition rules before save/debug', () => {
    const flow = buildMinimalFlow();
    flow.steps = [
      {
        name: '遍历循环',
        type: 'foreach',
        config: {
          source: { sourceType: 'const', value: [1, 2, 3, 4] },
          itemAlias: 'item',
          indexAlias: 'index',
          steps: [
            {
              name: '条件分支',
              type: 'condition',
              config: {
                branches: [
                  {
                    id: 'branch_1',
                    label: '条件分支 1',
                    isDefault: false,
                    mode: 'rules',
                    logic: 'and',
                    rules: [
                      {
                        left: { sourceType: 'select', path: 'item' },
                        operator: 'eq',
                        right: { sourceType: 'const', value: '1' },
                      },
                    ],
                    steps: [],
                  },
                  {
                    id: 'branch_default',
                    label: '默认分支',
                    isDefault: true,
                    mode: 'rules',
                    steps: [],
                  },
                ],
              },
            },
          ],
        },
      },
    ];

    const normalized = normalizeConditionRuleConstValues(flow, []);
    const foreachNode = normalized.steps[0];
    assert.equal(foreachNode.type, 'foreach');
    const condNode = foreachNode.config.steps[0];
    assert.equal(condNode.type, 'condition');
    assert.deepEqual(condNode.config.branches[0].rules?.[0].right, {
      sourceType: 'const',
      value: 1,
    });

    const originalCond = flow.steps[0].type === 'foreach' ? flow.steps[0].config.steps[0] : null;
    assert.equal(originalCond?.type, 'condition');
    assert.deepEqual(originalCond.config.branches[0].rules?.[0].right, {
      sourceType: 'const',
      value: '1',
    });
  });

  it('traverses while containers, exposes iterations/broken outputs, and normalizes while rule consts', () => {
    const flow = buildMinimalFlow();
    flow.steps.push(
      {
        name: '轮询条件',
        type: 'while',
        config: {
          logic: 'and',
          maxIterations: 10,
          rules: [
            {
              left: { sourceType: 'select', path: 'vars.retryCount' },
              operator: 'lt',
              right: { sourceType: 'const', value: '5' },
            },
          ],
          steps: [
            { name: '循环体赋值', type: 'var_assign', config: { assignments: [] } },
            { name: '跳出', type: 'loop_break', config: {} },
          ],
        },
      },
      makeStep('后续步骤'),
    );

    assert.deepEqual(findNodeLocation(flow, '轮询条件/循环体赋值'), {
      parentNodeId: '轮询条件',
      slot: 'steps',
      index: 0,
    });
    assert.deepEqual(findNodeLocation(flow, '轮询条件/跳出'), {
      parentNodeId: '轮询条件',
      slot: 'steps',
      index: 1,
    });

    const whileNode = flow.steps[2];
    const breakNode = whileNode.type === 'while' ? whileNode.config.steps[1] : null;
    assert.ok(breakNode);
    assert.equal(summarizeNodeSubtitle(whileNode), '');
    assert.equal(summarizeNodeSubtitle(breakNode), '');

    const afterVars = collectAvailableVariables(flow, '后续步骤', []);
    const stepsGroup = afterVars.find((r) => r.key === 'steps');
    const whileOutput = stepsGroup?.children
      ?.find((c) => c.key === '轮询条件')
      ?.children?.find((c) => c.key === 'output');
    assert.equal(whileOutput?.children?.find((c) => c.key === 'iterations')?.dataType, 'integer');

    const innerVars = collectAvailableVariables(flow, '轮询条件/跳出', []);
    assert.ok(innerVars.find((r) => r.key === 'vars')?.children?.find((c) => c.key === 'retryCount'));

    const normalized = normalizeConditionRuleConstValues(flow, []);
    const normWhile = normalized.steps[2];
    assert.equal(normWhile.type, 'while');
    assert.deepEqual(normWhile.config.rules[0].right, {
      sourceType: 'const',
      value: 5,
    });
  });
});

function makeStep(name: string): FlowNode {
  return {
    name,
    type: 'var_assign',
    config: { assignments: [] },
  };
}

function makeForeach(name: string, steps: FlowNode[]): FlowNode {
  return {
    name,
    type: 'foreach',
    config: {
      source: { sourceType: 'select', path: 'vars.items' },
      itemAlias: 'item',
      indexAlias: 'index',
      steps,
    },
  };
}

function makeDbTransaction(name: string, steps: FlowNode[] = []): FlowNode {
  return {
    name,
    type: 'db_transaction',
    config: { connectionCode: 'test_conn', steps },
  };
}

function makeCondition(
  name: string,
  branches: Array<{ id: string; label: string; steps: FlowNode[] }>,
): FlowNode {
  return {
    name,
    type: 'condition',
    config: {
      branches: branches.map((branch) => ({
        id: branch.id,
        label: branch.label,
        isDefault: false,
        mode: 'rules' as const,
        steps: branch.steps,
      })),
    },
  };
}

function makeParallel(
  name: string,
  branches: Array<{ id: string; name: string; steps: FlowNode[] }>,
): FlowNode {
  return {
    name,
    type: 'parallel',
    config: {
      maxConcurrency: 2,
      branches: branches.map((branch) => ({
        id: branch.id,
        name: branch.name,
        steps: branch.steps,
      })),
    },
  };
}

function makeTryCatch(name: string, trySteps: FlowNode[], catchSteps: FlowNode[]): FlowNode {
  return {
    name,
    type: 'try_catch',
    config: { trySteps, catchSteps },
  };
}

function flowWithSteps(steps: FlowNode[]): FlowDefinition {
  const flow = buildMinimalFlow();
  flow.steps = steps;
  return flow;
}

describe('flowUtils findNodeLocation', () => {
  it('locates root, foreach, db_transaction, condition/parallel branches and try_catch slots', () => {
    const flow = flowWithSteps([
      makeStep('根步骤'),
      makeCondition('条件节点', [
        { id: 'high', label: '高额', steps: [makeStep('条件内步骤')] },
        { id: 'low', label: '低额', steps: [makeStep('低额步骤')] },
      ]),
      makeForeach('遍历节点', [makeStep('遍历内步骤')]),
      makeDbTransaction('事务节点', [makeStep('事务内步骤')]),
      makeParallel('并行节点', [{ id: 'p1', name: '分支甲', steps: [makeStep('并行内步骤')] }]),
      makeTryCatch('异常处理', [makeStep('尝试步骤')], [makeStep('捕获步骤')]),
    ]);

    assert.deepEqual(findNodeLocation(flow, '根步骤'), {
      parentNodeId: 'root',
      slot: 'root',
      index: 0,
    });
    assert.deepEqual(findNodeLocation(flow, '遍历节点'), {
      parentNodeId: 'root',
      slot: 'root',
      index: 2,
    });
    assert.deepEqual(findNodeLocation(flow, '遍历节点/遍历内步骤'), {
      parentNodeId: '遍历节点',
      slot: 'steps',
      index: 0,
    });
    assert.deepEqual(findNodeLocation(flow, '事务节点/事务内步骤'), {
      parentNodeId: '事务节点',
      slot: 'steps',
      index: 0,
    });
    assert.deepEqual(findNodeLocation(flow, '条件节点/高额/条件内步骤'), {
      parentNodeId: '条件节点',
      slot: 'branch:high',
      index: 0,
    });
    assert.deepEqual(findNodeLocation(flow, '条件节点/低额/低额步骤'), {
      parentNodeId: '条件节点',
      slot: 'branch:low',
      index: 0,
    });
    assert.deepEqual(findNodeLocation(flow, '并行节点/分支甲/并行内步骤'), {
      parentNodeId: '并行节点',
      slot: 'branch:p1',
      index: 0,
    });
    assert.deepEqual(findNodeLocation(flow, '异常处理/try/尝试步骤'), {
      parentNodeId: '异常处理',
      slot: 'try',
      index: 0,
    });
    assert.deepEqual(findNodeLocation(flow, '异常处理/catch/捕获步骤'), {
      parentNodeId: '异常处理',
      slot: 'catch',
      index: 0,
    });
    assert.equal(findNodeLocation(flow, '不存在'), null);
  });
});

describe('flowUtils canDropNode', () => {
  it('allows same-slot move up and down but rejects unchanged positions', () => {
    const flow = flowWithSteps([makeStep('A'), makeStep('B'), makeStep('C')]);

    assert.deepEqual(
      canDropNode(flow, { kind: 'canvas', nodeId: 'C' }, { parentNodeId: 'root', slot: 'root', index: 0 }),
      { allowed: true },
    );
    assert.deepEqual(
      canDropNode(flow, { kind: 'canvas', nodeId: 'A' }, { parentNodeId: 'root', slot: 'root', index: 3 }),
      { allowed: true },
    );

    const sameIndex = canDropNode(
      flow,
      { kind: 'canvas', nodeId: 'B' },
      { parentNodeId: 'root', slot: 'root', index: 1 },
    );
    assert.deepEqual(sameIndex, { allowed: false, reason: '目标位置未变化' });

    const nextIndex = canDropNode(
      flow,
      { kind: 'canvas', nodeId: 'B' },
      { parentNodeId: 'root', slot: 'root', index: 2 },
    );
    assert.deepEqual(nextIndex, { allowed: false, reason: '目标位置未变化' });
  });

  it('allows moving an inner container out to root and a root node into a container', () => {
    const innerFlow = flowWithSteps([
      makeForeach('外层容器', [makeCondition('内层条件', [{ id: 'b1', label: '分支一', steps: [] }])]),
    ]);
    assert.deepEqual(
      canDropNode(
        innerFlow,
        { kind: 'canvas', nodeId: '外层容器/内层条件' },
        { parentNodeId: 'root', slot: 'root', index: 0 },
      ),
      { allowed: true },
    );

    const rootFlow = flowWithSteps([makeStep('根步骤'), makeForeach('遍历节点', [])]);
    assert.deepEqual(
      canDropNode(
        rootFlow,
        { kind: 'canvas', nodeId: '根步骤' },
        { parentNodeId: '遍历节点', slot: 'steps', index: 0 },
      ),
      { allowed: true },
    );
  });

  it('rejects dragging a container into itself or its descendant container', () => {
    const selfFlow = flowWithSteps([makeForeach('容器', [makeStep('子步骤')])]);
    assert.deepEqual(
      canDropNode(
        selfFlow,
        { kind: 'canvas', nodeId: '容器' },
        { parentNodeId: '容器', slot: 'steps', index: 0 },
      ),
      { allowed: false, reason: '不能将容器节点拖入自身或其子节点内' },
    );

    const descendantFlow = flowWithSteps([
      makeForeach('外层', [makeForeach('内层', [])]),
    ]);
    assert.deepEqual(
      canDropNode(
        descendantFlow,
        { kind: 'canvas', nodeId: '外层' },
        { parentNodeId: '外层/内层', slot: 'steps', index: 0 },
      ),
      { allowed: false, reason: '不能将容器节点拖入自身或其子节点内' },
    );
  });

  it('rejects parallel and containers carrying parallel inside db_transaction', () => {
    const parallelFlow = flowWithSteps([
      makeDbTransaction('事务', []),
      makeParallel('并行', [{ id: 'p1', name: '分支甲', steps: [] }]),
    ]);
    assert.deepEqual(
      canDropNode(
        parallelFlow,
        { kind: 'canvas', nodeId: '并行' },
        { parentNodeId: '事务', slot: 'steps', index: 0 },
      ),
      { allowed: false, reason: '数据库事务容器内禁止嵌套并行分支（parallel）' },
    );

    const nestedParallelFlow = flowWithSteps([
      makeDbTransaction('事务', []),
      makeForeach('外层容器', [makeParallel('内层并行', [{ id: 'p1', name: '分支甲', steps: [] }])]),
    ]);
    assert.deepEqual(
      canDropNode(
        nestedParallelFlow,
        { kind: 'canvas', nodeId: '外层容器' },
        { parentNodeId: '事务', slot: 'steps', index: 0 },
      ),
      { allowed: false, reason: '数据库事务容器内禁止嵌套并行分支（parallel）' },
    );
  });

  it('rejects moves exceeding maxNestingDepth and anchored nodes', () => {
    const depthFlow = flowWithSteps([makeForeach('容器', []), makeForeach('移动容器', [])]);
    depthFlow.settings.maxNestingDepth = 2;
    assert.deepEqual(
      canDropNode(
        depthFlow,
        { kind: 'canvas', nodeId: '移动容器' },
        { parentNodeId: '容器', slot: 'steps', index: 0 },
      ),
      { allowed: false, reason: '超过最大嵌套深度（2 层）' },
    );

    const anchoredFlow = flowWithSteps([makeStep('普通步骤')]);
    anchoredFlow.response = {
      name: '默认响应',
      type: 'api_response',
      config: {
        statusCode: { sourceType: 'const', value: 200 },
        contentType: 'application/json',
        bodyMode: 'json',
        headers: {},
      },
    };
    const anchoredReason = '入口与默认响应节点不可移动或重复放置';
    assert.deepEqual(
      canDropNode(
        anchoredFlow,
        { kind: 'palette', nodeType: 'api_trigger' },
        { parentNodeId: 'root', slot: 'root', index: 0 },
      ),
      { allowed: false, reason: anchoredReason },
    );
    assert.deepEqual(
      canDropNode(
        anchoredFlow,
        { kind: 'palette', nodeType: 'api_response' },
        { parentNodeId: 'root', slot: 'root', index: 0 },
      ),
      { allowed: false, reason: anchoredReason },
    );
    assert.deepEqual(
      canDropNode(
        anchoredFlow,
        { kind: 'canvas', nodeId: anchoredFlow.trigger.name },
        { parentNodeId: 'root', slot: 'root', index: 0 },
      ),
      { allowed: false, reason: anchoredReason },
    );
    assert.deepEqual(
      canDropNode(
        anchoredFlow,
        { kind: 'canvas', nodeId: anchoredFlow.response.name },
        { parentNodeId: 'root', slot: 'root', index: 0 },
      ),
      { allowed: false, reason: anchoredReason },
    );
  });
});

describe('flowEditorStore moveNode', () => {
  it('moves the bottom node above the top node with selection and dirty state', () => {
    useFlowEditorStore.getState().initNewFlow(
      flowWithSteps([makeStep('A'), makeStep('B'), makeStep('C')]),
    );
    useFlowEditorStore.getState().moveNode('C', { parentNodeId: 'root', slot: 'root', index: 0 });

    const state = useFlowEditorStore.getState();
    assert.deepEqual(
      state.dsl?.steps.map((node) => node.name),
      ['C', 'A', 'B'],
    );
    assert.equal(state.selectedNodeId, 'C');
    assert.equal(state.isDirty, true);
    assert.equal(state.past.length, 1);
    assert.deepEqual(state.future, []);
  });

  it('moves the top node below the bottom node with index adjustment', () => {
    useFlowEditorStore.getState().initNewFlow(
      flowWithSteps([makeStep('A'), makeStep('B'), makeStep('C')]),
    );
    useFlowEditorStore.getState().moveNode('A', { parentNodeId: 'root', slot: 'root', index: 3 });

    const state = useFlowEditorStore.getState();
    assert.deepEqual(
      state.dsl?.steps.map((node) => node.name),
      ['B', 'C', 'A'],
    );
    assert.equal(state.selectedNodeId, 'A');
    assert.equal(state.isDirty, true);
  });

  it('moves an inner node to root and renames it on sibling name collision', () => {
    useFlowEditorStore.getState().initNewFlow(
      flowWithSteps([makeForeach('容器', [makeStep('子步骤')]), makeStep('子步骤')]),
    );
    useFlowEditorStore.getState().moveNode('容器/子步骤', {
      parentNodeId: 'root',
      slot: 'root',
      index: 0,
    });

    const state = useFlowEditorStore.getState();
    assert.deepEqual(
      state.dsl?.steps.map((node) => node.name),
      ['子步骤_2', '容器', '子步骤'],
    );
    const container = state.dsl?.steps[1];
    assert.equal(container?.type, 'foreach');
    if (container?.type === 'foreach') {
      assert.deepEqual(container.config.steps, []);
    }
    assert.equal(state.selectedNodeId, '子步骤_2');
    assert.equal(state.isDirty, true);
  });

  it('moves an outer node into an inner container and updates selection path', () => {
    useFlowEditorStore.getState().initNewFlow(
      flowWithSteps([makeStep('外步骤'), makeForeach('容器', [makeStep('已有步骤')])]),
    );
    useFlowEditorStore.getState().moveNode('外步骤', {
      parentNodeId: '容器',
      slot: 'steps',
      index: 0,
    });

    const state = useFlowEditorStore.getState();
    assert.deepEqual(
      state.dsl?.steps.map((node) => node.name),
      ['容器'],
    );
    const container = state.dsl?.steps[0];
    assert.equal(container?.type, 'foreach');
    if (container?.type === 'foreach') {
      assert.deepEqual(
        container.config.steps.map((node) => node.name),
        ['外步骤', '已有步骤'],
      );
    }
    assert.equal(state.selectedNodeId, '容器/外步骤');
    assert.equal(state.isDirty, true);
  });

  it('moves a container node together with its children', () => {
    useFlowEditorStore.getState().initNewFlow(
      flowWithSteps([
        makeStep('A'),
        makeStep('B'),
        makeForeach('容器', [makeStep('子步骤'), makeDbTransaction('事务', [makeStep('事务步骤')])]),
      ]),
    );
    useFlowEditorStore.getState().moveNode('容器', { parentNodeId: 'root', slot: 'root', index: 0 });

    const state = useFlowEditorStore.getState();
    assert.deepEqual(
      state.dsl?.steps.map((node) => node.name),
      ['容器', 'A', 'B'],
    );
    const container = state.dsl?.steps[0];
    assert.equal(container?.type, 'foreach');
    if (container?.type === 'foreach') {
      assert.deepEqual(
        container.config.steps.map((node) => node.name),
        ['子步骤', '事务'],
      );
      const transaction = container.config.steps[1];
      assert.equal(transaction.type, 'db_transaction');
      if (transaction.type === 'db_transaction') {
        assert.deepEqual(
          transaction.config.steps.map((node) => node.name),
          ['事务步骤'],
        );
      }
    }
    assert.equal(state.selectedNodeId, '容器');
    assert.equal(state.isDirty, true);
  });

  it('restores DSL state before and after moveNode via undo and redo', () => {
    useFlowEditorStore.getState().initNewFlow(
      flowWithSteps([makeStep('A'), makeStep('B'), makeStep('C')]),
    );
    const before = structuredClone(useFlowEditorStore.getState().dsl);
    useFlowEditorStore.getState().moveNode('C', { parentNodeId: 'root', slot: 'root', index: 0 });
    const after = structuredClone(useFlowEditorStore.getState().dsl);

    assert.deepEqual(
      after?.steps.map((node) => node.name),
      ['C', 'A', 'B'],
    );

    useFlowEditorStore.getState().undo();
    assert.deepEqual(useFlowEditorStore.getState().dsl, before);
    assert.equal(useFlowEditorStore.getState().isDirty, true);

    useFlowEditorStore.getState().redo();
    assert.deepEqual(useFlowEditorStore.getState().dsl, after);
    assert.equal(useFlowEditorStore.getState().isDirty, true);
  });
});
