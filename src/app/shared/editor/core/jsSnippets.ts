import type * as monaco from 'monaco-editor/editor/editor.api';

interface JsSnippetTemplate {
  label: string;
  insertText: string;
  detail: string;
}

const JS_CONTROL_SNIPPETS: JsSnippetTemplate[] = [
  {
    label: 'for',
    insertText: 'for (let ${1:i} = 0; ${1:i} < ${2:array}.length; ${1:i}++) {\n  const ${3:item} = ${2:array}[${1:i}];\n  $0\n}',
    detail: 'For 循环',
  },
  {
    label: 'forof',
    insertText: 'for (const ${1:item} of ${2:iterable}) {\n  $0\n}',
    detail: 'For...of 循环',
  },
  {
    label: 'forin',
    insertText: 'for (const ${1:key} in ${2:object}) {\n  $0\n}',
    detail: 'For...in 遍历对象键',
  },
  {
    label: 'foreach',
    insertText: '${1:array}.forEach((${2:item}, ${3:index}) => {\n  $0\n});',
    detail: 'Array.prototype.forEach',
  },
  {
    label: 'if',
    insertText: 'if (${1:condition}) {\n  $0\n}',
    detail: 'If 条件语句',
  },
  {
    label: 'ifelse',
    insertText: 'if (${1:condition}) {\n  $2\n} else {\n  $0\n}',
    detail: 'If / Else 条件语句',
  },
  {
    label: 'trycatch',
    insertText: 'try {\n  $1\n} catch (${2:err}) {\n  $0\n}',
    detail: 'Try / Catch 异常处理',
  },
  {
    label: 'switch',
    insertText: 'switch (${1:key}) {\n  case ${2:value}:\n    $0\n    break;\n  default:\n    break;\n}',
    detail: 'Switch 分支语句',
  },
  {
    label: 'fn',
    insertText: 'function ${1:name}(${2:params}) {\n  $0\n}',
    detail: '函数声明',
  },
  {
    label: 'arrow',
    insertText: '(${1:params}) => {\n  $0\n}',
    detail: '箭头函数',
  },
];

function isInsideStringLiteral(linePrefix: string): boolean {
  let quote: '"' | "'" | '`' | null = null;
  let escaped = false;
  for (let i = 0; i < linePrefix.length; i += 1) {
    const ch = linePrefix[i];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
    }
  }
  return quote !== null;
}

export function provideJsSnippetCompletions(
  monacoApi: typeof monaco,
  model: monaco.editor.ITextModel,
  position: monaco.Position,
): monaco.languages.CompletionList {
  const linePrefix = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
  if (/\.\s*[A-Za-z0-9_$]*$/.test(linePrefix) || isInsideStringLiteral(linePrefix)) {
    return { suggestions: [] };
  }

  const word = model.getWordUntilPosition(position);
  const range: monaco.IRange = {
    startLineNumber: position.lineNumber,
    endLineNumber: position.lineNumber,
    startColumn: word.startColumn,
    endColumn: word.endColumn,
  };

  return {
    suggestions: JS_CONTROL_SNIPPETS.map((s) => ({
      label: s.label,
      kind: monacoApi.languages.CompletionItemKind.Snippet,
      insertText: s.insertText,
      insertTextRules: monacoApi.languages.CompletionItemInsertTextRule.InsertAsSnippet,
      detail: s.detail,
      sortText: `z_${s.label}`,
      range,
    })),
  };
}
