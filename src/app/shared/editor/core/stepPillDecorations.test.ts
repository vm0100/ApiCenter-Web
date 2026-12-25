import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { VariableTreeNode } from '../../types/apicenter.ts';
import {
  buildStepDisplayMapFromVariables,
  findStepIdReferences,
  formatStepExpressionPreview,
  isRangeTouchedByOffsets,
} from './stepPillDecorations.ts';

const stepDisplayMap = {
  connect_mysql_abc123: 'MySQL 连接',
  if_x1y2z3: '条件判断',
  connect_http_999aaa: 'HTTP 请求',
};

describe('stepPillDecorations', () => {
  it('finds step references in dot, optional chaining, and bracket forms', () => {
    const source = [
      'steps.connect_mysql_abc123.output',
      'steps?.if_x1y2z3.output',
      "steps['connect_http_999aaa'].output",
    ].join(' + ');

    const refs = findStepIdReferences(source, stepDisplayMap);
    assert.deepEqual(
      refs.map((ref) => ({ nodeId: ref.nodeId, displayName: ref.displayName })),
      [
        { nodeId: 'connect_mysql_abc123', displayName: 'MySQL 连接' },
        { nodeId: 'if_x1y2z3', displayName: '条件判断' },
        { nodeId: 'connect_http_999aaa', displayName: 'HTTP 请求' },
      ],
    );
  });

  it('skips string literals, template literals, and comments', () => {
    const reference = 'steps.connect_mysql_abc123.output';
    const source = [
      `'${reference}'`,
      `"${reference}"`,
      '`' + reference + '`',
      `// ${reference}`,
      `/* ${reference} */`,
      reference,
    ].join('\n');

    const refs = findStepIdReferences(source, stepDisplayMap);
    assert.deepEqual(
      refs.map((ref) => ref.nodeId),
      ['connect_mysql_abc123'],
    );
  });

  it('ignores unknown node ids and non-root steps references', () => {
    const source = 'steps.unknown_node.output + foo.steps.connect_mysql_abc123.output';
    assert.deepEqual(findStepIdReferences(source, stepDisplayMap), []);
  });

  it('returns true when a cursor is inside or on a token boundary', () => {
    assert.equal(isRangeTouchedByOffsets(10, 20, [{ startOffset: 15, endOffset: 15 }]), true);
    assert.equal(isRangeTouchedByOffsets(10, 20, [{ startOffset: 10, endOffset: 10 }]), true);
    assert.equal(isRangeTouchedByOffsets(10, 20, [{ startOffset: 20, endOffset: 20 }]), true);
    assert.equal(isRangeTouchedByOffsets(10, 20, [{ startOffset: 9, endOffset: 9 }]), false);
    assert.equal(isRangeTouchedByOffsets(10, 20, [{ startOffset: 21, endOffset: 21 }]), false);
    assert.equal(isRangeTouchedByOffsets(10, 20, []), false);
  });

  it('replaces known step references with display-name pills', () => {
    const preview = formatStepExpressionPreview(
      'steps.connect_mysql_abc123.output + 1',
      stepDisplayMap,
    );
    assert.ok(preview.includes('[MySQL 连接]'));
    assert.ok(!preview.includes('connect_mysql_abc123'));
    assert.ok(preview.endsWith('.output + 1'));
  });

  it('builds key to label mapping from the steps root group', () => {
    const variables: VariableTreeNode[] = [
      {
        key: 'request',
        path: 'request',
        label: '请求',
        dataType: 'object',
      },
      {
        key: 'steps',
        path: 'steps',
        label: '上游节点输出 (steps)',
        dataType: 'object',
        children: [
          {
            key: 'connect_mysql_abc123',
            path: 'steps.connect_mysql_abc123',
            label: 'MySQL 连接',
            dataType: 'object',
          },
          {
            key: 'if_x1y2z3',
            path: 'steps.if_x1y2z3',
            label: '条件判断',
            dataType: 'object',
          },
        ],
      },
    ];
    assert.deepEqual(buildStepDisplayMapFromVariables(variables), {
      connect_mysql_abc123: 'MySQL 连接',
      if_x1y2z3: '条件判断',
    });
  });
});
