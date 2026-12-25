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
      const docText = child.description || (child.label && child.label !== child.key ? child.label : '');
      const doc = docText ? `${childIndent}/** ${escapeJsDoc(docText)} */\n` : '';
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
    declarations.push(`${doc}declare const ${root.key}: ${renderTsType(root, 0)};`);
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
