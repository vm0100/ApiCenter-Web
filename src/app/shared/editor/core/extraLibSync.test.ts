import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  activateEditorExtraLibs,
  attachJavaScriptDefaults,
  clearEditorExtraLibs,
  resetExtraLibSyncForTests,
  setEditorExtraLibs,
} from './extraLibSync.ts';
import type { EditorExtraLib } from './monacoConfig.ts';

function recordUpdates() {
  const calls: EditorExtraLib[][] = [];
  attachJavaScriptDefaults({
    setExtraLibs(libs: EditorExtraLib[]) {
      calls.push(libs);
    },
  } as Parameters<typeof attachJavaScriptDefaults>[0]);
  return calls;
}

describe('extraLibSync', () => {
  const first = { filePath: 'context.d.ts', content: 'declare const a: string;' };
  const second = { filePath: 'context.d.ts', content: 'declare const b: string;' };
  afterEach(resetExtraLibSyncForTests);

  it('applies only the focused editor’s latest declarations', () => {
    const calls = recordUpdates();
    setEditorExtraLibs('a', [first]);
    setEditorExtraLibs('b', [second]);
    assert.deepEqual(calls, [[first]]);
    activateEditorExtraLibs('b');
    const updated = { ...first, content: 'declare const a: number;' };
    setEditorExtraLibs('a', [updated]);
    assert.deepEqual(calls, [[first], [second]]);
    activateEditorExtraLibs('a');
    assert.deepEqual(calls, [[first], [second], [updated]]);
  });

  it('deduplicates equivalent libraries across updates and focus changes', () => {
    const calls = recordUpdates();
    const common = { filePath: 'common.d.ts', content: 'declare const shared: boolean;' };
    setEditorExtraLibs('a', [first, common]);
    setEditorExtraLibs('a', [common, { ...first }, first]);
    setEditorExtraLibs('b', [common, first]);
    activateEditorExtraLibs('b');
    assert.deepEqual(calls, [[common, first]]);
  });

  it('restores the remaining editor on clear and empties the last library set', () => {
    const calls = recordUpdates();
    setEditorExtraLibs('a', [first]);
    setEditorExtraLibs('b', [second]);
    activateEditorExtraLibs('b');
    clearEditorExtraLibs('b');
    assert.deepEqual(calls, [[first], [second], [first]]);
    clearEditorExtraLibs('a');
    assert.deepEqual(calls, [[first], [second], [first], []]);
  });
});
