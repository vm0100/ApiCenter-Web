import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { ApiError } from '@/app/core/http/client';
import { testScriptModule } from './api.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('scripts API contracts', () => {
  it('handles ScriptTestResponseDto for falsy outputs (0, false, null) and inferredOutputSchema', async () => {
    const sentPayloads: unknown[] = [];
    globalThis.fetch = async (input, init) => {
      assert.equal(String(input), '/api-center/api/v1/script-modules/m1/test');
      sentPayloads.push(JSON.parse(String(init?.body)));
      const body = JSON.parse(String(init?.body)) as { exportName: string };
      const output = body.exportName === 'zero' ? 0 : body.exportName === 'boolFalse' ? false : null;
      return new Response(
        JSON.stringify({
          succeeded: true,
          durationMs: 4,
          output,
          inferredOutputSchema: { type: typeof output },
          logs: [{ level: 'info', message: 'ok', timestamp: '2026-12-17T00:00:00Z' }],
        }),
        { status: 200 },
      );
    };

    const rZero = await testScriptModule('m1', {
      exportName: 'zero',
      args: [1],
      codeOverride: 'export const zero = () => 0;',
      depsOverride: [{ type: 'script_module', ref: 'helper_mod', alias: 'h' }],
    });
    const rFalse = await testScriptModule('m1', { exportName: 'boolFalse', args: [] });
    const rNull = await testScriptModule('m1', { exportName: 'empty', args: [] });

    assert.equal(rZero.succeeded, true);
    assert.equal(rZero.output, 0);
    assert.equal(rZero.inferredOutputSchema?.type, 'number');
    assert.equal(rFalse.output, false);
    assert.equal(rNull.output, null);
    assert.deepEqual(sentPayloads[0], {
      exportName: 'zero',
      args: [1],
      codeOverride: 'export const zero = () => 0;',
      depsOverride: [{ type: 'script_module', ref: 'helper_mod', alias: 'h' }],
    });
  });

  it('returns ScriptTestResponseDto structured script failure and propagates HTTP ApiError', async () => {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          succeeded: false,
          durationMs: 12,
          output: null,
          logs: [{ level: 'error', message: 'boom', timestamp: '2026-12-17T00:00:00Z' }],
          error: { code: 'SCRIPT_RUNTIME_ERROR', message: 'ReferenceError: x is not defined' },
        }),
        { status: 200 },
      );

    const failOutcome = await testScriptModule('m1', { exportName: 'run', args: [] });
    assert.equal(failOutcome.succeeded, false);
    assert.equal(failOutcome.error?.code, 'SCRIPT_RUNTIME_ERROR');
    assert.equal(failOutcome.logs.length, 1);

    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          code: 'SCRIPT_SECURITY_VIOLATION',
          message: 'eval blocked',
          traceId: 'trace-sec',
        }),
        { status: 400 },
      );

    await assert.rejects(
      testScriptModule('m1', { exportName: 'run', args: [] }),
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 400 &&
        err.code === 'SCRIPT_SECURITY_VIOLATION' &&
        err.traceId === 'trace-sec',
    );
  });
});
