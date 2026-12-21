import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildFlowContextDts } from './flowContextDts.ts';

describe('buildFlowContextDts', () => {
  it('quotes hyphenated node IDs and renders nested array item types', () => {
    const lib = buildFlowContextDts([{
      key: 'steps', label: 'steps', path: 'steps', dataType: 'object',
      children: [{
        key: 'fetch-orders', label: 'orders', path: 'steps["fetch-orders"]', dataType: 'object',
        description: 'Orders */\nfrom API',
        children: [{
          key: 'output', label: 'output', path: 'steps["fetch-orders"].output', dataType: 'array',
          itemNode: {
            key: 'item', label: 'item', path: 'steps["fetch-orders"].output[0]', dataType: 'object',
            children: [{
              key: 'id', label: 'id', path: 'steps["fetch-orders"].output[0].id', dataType: 'integer',
            }],
          },
        }],
      }],
    }]);
    assert.equal(lib.filePath, 'ts:apicenter/flow-context.d.ts');
    assert.equal(lib.content, `declare const steps: {
  /** Orders * / from API */
  "fetch-orders": {
    output: Array<{
      id: number;
    }>;
  };
};`);
  });

  it('falls back to any[] for arrays without an item schema', () => {
    const lib = buildFlowContextDts([
      { key: 'rows', label: 'rows', path: 'rows', dataType: 'array' },
    ]);
    assert.equal(lib.content, 'declare const rows: any[];');
  });

  it('provides default context roots for an empty variable list', () => {
    assert.equal(buildFlowContextDts([]).content, ['request', 'trigger', 'vars', 'steps', 'global']
      .map((key) => `declare const ${key}: Record<string, any>;`)
      .join('\n\n'));
  });
});
