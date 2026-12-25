import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { extractScriptExports } from './scriptExports.ts';

describe('extractScriptExports', () => {
  it('extracts default object methods, aliases and nested values', () => {
    const code = `
      const normalize = value => value.trim();
      export default {
        clean: normalize,
        async load(id, limit = 10) { return { id, limit }; },
        options: { tags: ['a', 'b'] }
      };`;
    assert.deepEqual(extractScriptExports(code), [
      { name: 'clean', params: ['value'], detail: '(value) => any', kind: 'method' },
      { name: 'load', params: ['id', 'limit'], detail: '(id, limit) => any', kind: 'method' },
      { name: 'options', params: [], detail: 'export value', kind: 'property' },
    ]);
  });

  it('prefers dtsContent signatures over CommonJS shorthand without duplicates', () => {
    const sigCode = `
function signPayload(payload, secret, ttlSeconds) {
  return { signature: 'ok' };
}
function maskPhone(phone) {
  return phone;
}
module.exports = { signPayload, maskPhone };
`;
    const sigDts =
      'export function signPayload(payload: Record<string, unknown>, secret: string, ttlSeconds?: number): { signature: string };\nexport function maskPhone(phone: string): string;\n';

    const sigExports = extractScriptExports(sigCode, sigDts);
    assert.deepEqual(
      sigExports.map((e) => ({ name: e.name, params: e.params, kind: e.kind })),
      [
        { name: 'signPayload', params: ['payload', 'secret', 'ttlSeconds'], kind: 'method' },
        { name: 'maskPhone', params: ['phone'], kind: 'method' },
      ],
    );
    assert.equal(
      sigExports[0].detail,
      '(payload: Record<string, unknown>, secret: string, ttlSeconds?: number) => { signature: string }',
    );
    assert.equal(sigExports[1].detail, '(phone: string) => string');
  });

  it('extracts CommonJS arrow properties and constants without declarations', () => {
    const pkgCode = `module.exports = {
  formatIso: (d) => new Date(d || Date.now()).toISOString(),
  addMinutes: (d, m) => new Date(new Date(d || Date.now()).getTime() + m * 60000).toISOString(),
  VERSION: '1.11.0'
};`;
    const pkgExports = extractScriptExports(pkgCode, null);
    assert.deepEqual(
      pkgExports.map((e) => ({ name: e.name, params: e.params, kind: e.kind })),
      [
        { name: 'formatIso', params: ['d'], kind: 'method' },
        { name: 'addMinutes', params: ['d', 'm'], kind: 'method' },
        { name: 'VERSION', params: [], kind: 'property' },
      ],
    );
  });

  it('extracts export default object methods with complex defaults and destructured params', () => {
    const code = `
      export default {
        async fetchPage(page = 1, options = { size: 20 }) {
          return { page, options };
        },
        compute: (a, b = 2) => a + b,
        MAX_RETRY: 3
      };`;
    const result = extractScriptExports(code, null);
    assert.deepEqual(
      result.map((e) => ({ name: e.name, kind: e.kind })),
      [
        { name: 'fetchPage', kind: 'method' },
        { name: 'compute', kind: 'method' },
        { name: 'MAX_RETRY', kind: 'property' },
      ],
    );
    assert.equal(result[0].params.includes('page'), true);
    assert.deepEqual(result[1].params, ['a', 'b']);
  });
});
