import type { VariableTreeNode } from '@/app/shared/types/apicenter';
import type { EditorExtraLib } from '../core/monacoConfig';

const FLOW_CONTEXT_DTS_PATH = 'ts:apicenter/flow-context.d.ts';
const IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const CATCH_ERROR_TYPE = `{
  readonly code: string;
  readonly message: string;
  readonly nodeId?: string;
  readonly nodeName?: string;
  readonly scopePath?: string;
  readonly httpStatus?: number | null;
  readonly details?: unknown;
}`;

function escapeJsDoc(text: string): string {
  return text.replace(/\*\//g, '* /').replace(/\r?\n/g, ' ').trim();
}

function renderPropertyKey(key: string): string {
  return IDENTIFIER_RE.test(key) ? key : JSON.stringify(key);
}

function renderTsType(node: VariableTreeNode, indentLevel: number): string {
  const indent = '  '.repeat(indentLevel);
  const childIndent = '  '.repeat(indentLevel + 1);

  if (node.children && node.children.length > 0) {
    const lines = node.children.map((child) => {
      const doc = child.description ? `${childIndent}/** ${escapeJsDoc(child.description)} */\n` : '';
      const keyName = renderPropertyKey(child.key);
      const childType = renderTsType(child, indentLevel + 1);
      return `${doc}${childIndent}${keyName}: ${childType};`;
    });
    return `{\n${lines.join('\n')}\n${indent}}`;
  }

  switch (node.dataType) {
    case 'string':
      return 'string';
    case 'number':
    case 'integer':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'array':
      return node.itemNode ? `Array<${renderTsType(node.itemNode, indentLevel)}>` : 'any[]';
    case 'object':
      return 'Record<string, any>';
    default:
      return 'any';
  }
}

function parseStepPathSegments(path: string): string[] {
  const segments: string[] = [];
  let i = 0;
  while (i < path.length) {
    if (path[i] === '.') {
      i += 1;
      continue;
    }
    if (path[i] === '[') {
      const close = path.indexOf(']', i + 1);
      if (close < 0) break;
      let inner = path.slice(i + 1, close).trim();
      if (
        inner.length >= 2 &&
        ((inner[0] === "'" && inner[inner.length - 1] === "'") ||
          (inner[0] === '"' && inner[inner.length - 1] === '"'))
      ) {
        inner = inner.slice(1, -1).replace(/\\(['"\\])/g, '$1');
      }
      segments.push(inner);
      i = close + 1;
      continue;
    }
    let next = i;
    while (next < path.length && path[next] !== '.' && path[next] !== '[') {
      next += 1;
    }
    segments.push(path.slice(i, next));
    i = next;
  }
  return segments[0] === 'steps' ? segments.slice(1) : segments;
}

function buildNestedStepsRootForDts(stepsRoot: VariableTreeNode): VariableTreeNode {
  const children: VariableTreeNode[] = [];
  const upsert = (list: VariableTreeNode[], segments: string[], leaf: VariableTreeNode) => {
    const [head, ...rest] = segments;
    if (!head) return;
    let existing = list.find((n) => n.key === head);
    if (rest.length === 0) {
      if (existing) {
        const merged = [
          ...(leaf.children ?? []),
          ...(existing.children ?? []).filter((c) => c.key !== 'output' && c.key !== 'error'),
        ];
        Object.assign(existing, leaf, { children: merged });
      } else {
        list.push({ ...leaf, key: head });
      }
      return;
    }
    if (!existing) {
      existing = { key: head, path: head, label: head, dataType: 'object', children: [] };
      list.push(existing);
    }
    const nextList = existing.children ?? (existing.children = []);
    upsert(nextList, rest, leaf);
  };

  for (const leaf of stepsRoot.children ?? []) {
    const segments = parseStepPathSegments(leaf.path);
    upsert(children, segments.length > 0 ? segments : [leaf.key], leaf);
  }
  return { ...stepsRoot, children };
}

export function buildFlowContextDts(variables?: VariableTreeNode[]): EditorExtraLib {
  const declarations: string[] = [];
  const declaredKeys = new Set<string>();

  for (const root of variables ?? []) {
    if (!IDENTIFIER_RE.test(root.key) || declaredKeys.has(root.key)) continue;
    declaredKeys.add(root.key);
    const doc = root.description ? `/** ${escapeJsDoc(root.description)} */\n` : '';
    if (root.key === 'error') {
      declarations.push(`${doc}declare const error: ${CATCH_ERROR_TYPE};`);
      continue;
    }
    const targetRoot = root.key === 'steps' ? buildNestedStepsRootForDts(root) : root;
    declarations.push(`${doc}declare const ${targetRoot.key}: ${renderTsType(targetRoot, 0)};`);
  }

  if (declarations.length === 0) {
    declarations.push(
      'declare const request: Record<string, any>;',
      'declare const trigger: Record<string, any>;',
      'declare const vars: Record<string, any>;',
      'declare const steps: Record<string, any>;',
      'declare const global: Record<string, any>;',
    );
  }

  return {
    filePath: FLOW_CONTEXT_DTS_PATH,
    content: declarations.join('\n\n'),
  };
}
