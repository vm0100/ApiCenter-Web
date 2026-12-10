import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildMemberMethodSnippet,
  extractScriptExports,
  resolveImportedMemberAccess,
  type ScriptCompletionContextData,
} from './scriptExports.ts';

describe('scriptExports extraction & member completions', () => {
  it('extracts exports from CommonJS object, arrow properties, and dts signatures', () => {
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
      buildMemberMethodSnippet(sigExports[0]),
      'signPayload(${1:payload}, ${2:secret}, ${3:ttlSeconds})',
    );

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

  it('resolves dot-member completions for direct module identifiers and require aliases without leaking globals', () => {
    const ctx: ScriptCompletionContextData = {
      jsModules: [
        {
          code: 'signatureUtils',
          name: '签名与脱敏工具',
          exports: [
            { name: 'signPayload', params: ['payload', 'secret'], detail: '(payload, secret) => any', kind: 'method' },
            { name: 'maskPhone', params: ['phone'], detail: '(phone) => any', kind: 'method' },
          ],
        },
      ],
      jsPackages: [
        {
          alias: 'dayjs',
          packageName: 'dayjs-lite',
          exports: [{ name: 'formatIso', params: ['d'], detail: '(d) => any', kind: 'method' }],
        },
      ],
    };

    const directRes = resolveImportedMemberAccess('signatureUtils.', 'signatureUtils.', ctx);
    assert.equal(directRes.isMemberAccess, true);
    assert.deepEqual(
      directRes.members.map((m) => m.name),
      ['signPayload', 'maskPhone'],
    );

    const requireSource = "const sig = require('signatureUtils');\nsig.mask";
    const aliasRes = resolveImportedMemberAccess('sig.mask', requireSource, ctx);
    assert.equal(aliasRes.isMemberAccess, true);
    assert.deepEqual(
      aliasRes.members.map((m) => m.name),
      ['signPayload', 'maskPhone'],
    );

    const invalidNested = resolveImportedMemberAccess(
      'signatureUtils.env.',
      'signatureUtils.env.',
      ctx,
    );
    assert.equal(invalidNested.isMemberAccess, true);
    assert.deepEqual(invalidNested.members, []);

    const chainedBuiltin = resolveImportedMemberAccess(
      'signatureUtils.fn.',
      'signatureUtils.fn.',
      ctx,
      { fn: [{ name: 'upper', params: ['value'], detail: '(value) => string', kind: 'method' }] },
    );
    assert.equal(chainedBuiltin.isMemberAccess, true);
    assert.deepEqual(chainedBuiltin.members, []);
  });
});
