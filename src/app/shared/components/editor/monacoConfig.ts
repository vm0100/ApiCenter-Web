import type { ScriptCompletionModule, ScriptCompletionPackage } from './scriptExports';

export const APICENTER_MONACO_THEME = 'apicenter-light';

export type SupportedMonacoLanguage = 'javascript' | 'sql' | 'json' | 'plaintext';

export interface EditorCompletionContext {
  sqlParams?: string[];
  jsModules?: ScriptCompletionModule[];
  jsPackages?: ScriptCompletionPackage[];
}

const completionContextRegistry = new Map<string, EditorCompletionContext>();

export function setEditorCompletionContext(
  modelUri: string,
  context?: EditorCompletionContext,
): void {
  if (!context) {
    completionContextRegistry.delete(modelUri);
    return;
  }
  completionContextRegistry.set(modelUri, context);
}

export function getEditorCompletionContext(
  modelUri: string,
): EditorCompletionContext | undefined {
  return completionContextRegistry.get(modelUri);
}

export function clearEditorCompletionContext(modelUri: string): void {
  completionContextRegistry.delete(modelUri);
}

const LANGUAGE_ALIASES: Record<string, SupportedMonacoLanguage> = {
  js: 'javascript',
  javascript: 'javascript',
  cjs: 'javascript',
  commonjs: 'javascript',
  json: 'json',
  jsonc: 'json',
  sql: 'sql',
  mysql: 'sql',
  postgres: 'sql',
  postgresql: 'sql',
  sqlite: 'sql',
  text: 'plaintext',
  txt: 'plaintext',
  plaintext: 'plaintext',
  plain: 'plaintext',
};

export function resolveMonacoLanguage(language?: string): SupportedMonacoLanguage {
  if (!language) return 'plaintext';
  const normalized = language.trim().toLowerCase();
  if (normalized in LANGUAGE_ALIASES) {
    return LANGUAGE_ALIASES[normalized];
  }
  if (normalized.includes('json')) return 'json';
  if (normalized.includes('sql')) return 'sql';
  if (normalized.includes('javascript') || normalized.includes('commonjs')) return 'javascript';
  return 'plaintext';
}

export function getLanguageExtension(lang: SupportedMonacoLanguage): string {
  switch (lang) {
    case 'javascript':
      return 'js';
    case 'sql':
      return 'sql';
    case 'json':
      return 'json';
    default:
      return 'txt';
  }
}

export function calculateEditorHeightPx(rows: number, lineHeightPx = 20, verticalPaddingPx = 20): number {
  const safeRows = Math.max(3, Math.floor(rows));
  return safeRows * lineHeightPx + verticalPaddingPx;
}
