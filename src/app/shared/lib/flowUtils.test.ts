import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildAssignableVariableTree,
  collectAssignableVariableOptions,
  collectAvailableVariables,
  createDefaultNode,
  getVarDeclareSchema,
  summarizeNodeSubtitle,
} from './flowUtils.ts';
import type { FlowDefinition } from '../types/apicenter.ts';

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
      id: 'api_trigger_1',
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
        id: 'var_declare_1',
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
        id: 'var_assign_1',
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
  it('creates var_declare as an empty object schema and keeps clean default names', () => {
    const flow = buildMinimalFlow();
    const declareNode = createDefaultNode('var_declare', flow);
    const assignNode = createDefaultNode('var_assign', flow);
    assert.equal(declareNode.name, '创建变量');
    assert.equal(assignNode.name, '设置变量');
    assert.equal(declareNode.type, 'var_declare');
    assert.deepEqual(declareNode.config.schema, { type: 'object', properties: {} });
  });

  it('propagates object-based var_declare properties to both steps.output and vars downstream', () => {
    const flow = buildMinimalFlow();
    const varsTree = collectAvailableVariables(flow, 'var_assign_1', []);
    const varsGroup = varsTree.find((g) => g.key === 'vars');
    const stepsGroup = varsTree.find((g) => g.key === 'steps');
    assert.ok(varsGroup);
    assert.ok(stepsGroup);

    const stepDeclare = stepsGroup.children?.find((s) => s.key === 'var_declare_1');
    const stepOutput = stepDeclare?.children?.find((c) => c.key === 'output');
    const stepUserProfile = stepOutput?.children?.find((c) => c.key === 'userProfile');
    assert.equal(stepUserProfile?.path, 'steps.var_declare_1.output.userProfile');
    assert.equal(
      stepUserProfile?.children?.[0]?.path,
      'steps.var_declare_1.output.userProfile.tenantCode',
    );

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

  it('converts legacy var_declare items config into object schema transparently', () => {
    const schema = getVarDeclareSchema({
      id: 'var_legacy',
      name: '旧版变量节点',
      type: 'var_declare',
      config: {
        items: [
          {
            varName: 'pageLimit',
            dataType: 'integer',
            description: '查询上限',
            initialValue: { sourceType: 'const', value: 20 },
          },
        ],
      },
    });
    assert.equal(schema.type, 'object');
    assert.deepEqual(schema.properties?.pageLimit, {
      type: 'integer',
      description: '查询上限',
    });
  });

  it('displays var_assign node description as canvas subtitle when set', () => {
    const flow = buildMinimalFlow();
    const assignNode = flow.steps[1];
    assert.equal(summarizeNodeSubtitle(assignNode), '0 项赋值: ');
    assignNode.description = '更新分页上限与租户上下文';
    assert.equal(summarizeNodeSubtitle(assignNode), '更新分页上限与租户上下文');
  });

  it('groups assignable variables by declaring var_declare node region', () => {
    const flow = buildMinimalFlow();
    const varsTree = collectAvailableVariables(flow, 'var_assign_1', []);
    const grouped = buildAssignableVariableTree(varsTree, flow);
    assert.equal(grouped.length, 1);
    assert.equal(grouped[0].label, '用户信息初始化 (var_declare_1)');
    assert.equal(grouped[0].path, '__group__:var_declare_1');
    assert.equal(grouped[0].children?.length, 2);
    assert.equal(grouped[0].children?.[0].path, 'vars.userProfile');
  });
});
