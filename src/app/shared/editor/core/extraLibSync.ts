import type { LanguageServiceDefaults } from 'monaco-editor/languages/features/typescript/register';
import type { EditorExtraLib } from './monacoConfig';

const editorLibsRegistry = new Map<string, EditorExtraLib[]>();
let jsDefaultsRef: LanguageServiceDefaults | null = null;
let activeModelUri: string | null = null;
let lastAppliedFingerprint = '';

function normalizeLibs(libs?: EditorExtraLib[]): EditorExtraLib[] {
  if (!libs || libs.length === 0) return [];
  const byPath = new Map<string, EditorExtraLib>();
  for (const lib of libs) {
    if (!lib.filePath || !lib.content) continue;
    byPath.set(lib.filePath, lib);
  }
  return Array.from(byPath.values()).sort((a, b) => a.filePath.localeCompare(b.filePath));
}

function buildFingerprint(libs: EditorExtraLib[]): string {
  return libs.map((l) => `${l.filePath}:${l.content.length}:${l.content}`).join('\n---\n');
}

function applyLibsForActiveEditor(): void {
  if (!jsDefaultsRef || !activeModelUri) return;
  const libs = editorLibsRegistry.get(activeModelUri) ?? [];
  const fingerprint = buildFingerprint(libs);
  if (fingerprint === lastAppliedFingerprint) return;

  jsDefaultsRef.setExtraLibs(libs);
  lastAppliedFingerprint = fingerprint;
}

export function attachJavaScriptDefaults(defaults: LanguageServiceDefaults): void {
  jsDefaultsRef = defaults;
  lastAppliedFingerprint = '';
  applyLibsForActiveEditor();
}

export function setEditorExtraLibs(modelUri: string, libs?: EditorExtraLib[]): void {
  const normalized = normalizeLibs(libs);
  if (normalized.length === 0) {
    editorLibsRegistry.delete(modelUri);
  } else {
    editorLibsRegistry.set(modelUri, normalized);
  }
  if (!activeModelUri) {
    activeModelUri = modelUri;
  }
  if (activeModelUri === modelUri) {
    applyLibsForActiveEditor();
  }
}

export function activateEditorExtraLibs(modelUri: string): void {
  activeModelUri = modelUri;
  applyLibsForActiveEditor();
}

export function clearEditorExtraLibs(modelUri: string): void {
  editorLibsRegistry.delete(modelUri);
  if (activeModelUri === modelUri) {
    const remaining = editorLibsRegistry.keys().next();
    activeModelUri = remaining.done ? null : remaining.value;
    if (activeModelUri) {
      applyLibsForActiveEditor();
    } else if (jsDefaultsRef && lastAppliedFingerprint !== '') {
      jsDefaultsRef.setExtraLibs([]);
      lastAppliedFingerprint = '';
    }
  }
}

export function resetExtraLibSyncForTests(): void {
  editorLibsRegistry.clear();
  jsDefaultsRef = null;
  activeModelUri = null;
  lastAppliedFingerprint = '';
}
