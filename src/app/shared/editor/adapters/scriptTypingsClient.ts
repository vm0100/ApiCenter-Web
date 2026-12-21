import { fetchScriptTypings } from '@/app/modules/scripts/api';
import type { ScriptImportRef } from '@/app/shared/types/apicenter';
import type { EditorExtraLib } from '../core/monacoConfig';

const typingsCache = new Map<string, Promise<EditorExtraLib[]>>();

function normalizeImportKey(ref: ScriptImportRef): string {
  if (ref.type === 'script_module') {
    return `mod:${ref.moduleCode}`;
  }
  return `pkg:${ref.packageName}:${ref.alias ?? ''}`;
}

function buildTypingsCacheKey(
  mode: 'expression' | 'script_module',
  imports: ScriptImportRef[],
): string {
  const normalized = imports.map(normalizeImportKey).sort().join('|');
  return `${mode}::${normalized}`;
}

export function getScriptTypingsCached(
  mode: 'expression' | 'script_module',
  imports: ScriptImportRef[],
): Promise<EditorExtraLib[]> {
  const key = buildTypingsCacheKey(mode, imports);
  const cached = typingsCache.get(key);
  if (cached) return cached;

  const requestPromise = fetchScriptTypings({ mode, imports })
    .then((resp) => resp.files.map((f) => ({ filePath: f.filePath, content: f.content })))
    .catch((err) => {
      typingsCache.delete(key);
      console.warn('脚本类型声明加载失败，已降级为无外部类型提示', err);
      return [] as EditorExtraLib[];
    });

  typingsCache.set(key, requestPromise);
  return requestPromise;
}

export function invalidateScriptTypingsCache(): void {
  typingsCache.clear();
}
