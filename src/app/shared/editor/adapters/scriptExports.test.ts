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
});
