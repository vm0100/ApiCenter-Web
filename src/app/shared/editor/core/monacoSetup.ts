import { loader } from '@monaco-editor/react';
import { attachJavaScriptDefaults } from './extraLibSync';
import { provideJsSnippetCompletions } from './jsSnippets';
import { APICENTER_MONACO_THEME, getEditorCompletionContext } from './monacoConfig';

let initialized = false;
let initPromise: Promise<void> | null = null;

const SQL_KEYWORDS = [
  'SELECT',
  'FROM',
  'WHERE',
  'AND',
  'OR',
  'NOT',
  'IN',
  'BETWEEN',
  'LIKE',
  'IS NULL',
  'IS NOT NULL',
  'ORDER BY',
  'GROUP BY',
  'HAVING',
  'LIMIT',
  'OFFSET',
  'DISTINCT',
  'AS',
  'INNER JOIN',
  'LEFT JOIN',
  'RIGHT JOIN',
  'ON',
  'UNION ALL',
  'INSERT INTO',
  'VALUES',
  'UPDATE',
  'SET',
  'DELETE FROM',
  'ASC',
  'DESC',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'END',
  'COUNT(*)',
  'SUM',
  'AVG',
  'MIN',
  'MAX',
  'COALESCE',
  'NOW()',
];

const SQL_SNIPPETS: Array<{ label: string; insertText: string; detail: string }> = [
  {
    label: 'SELECT ... FROM ... WHERE',
    insertText: 'SELECT ${1:*}\nFROM ${2:table_name}\nWHERE ${3:id = @id}',
    detail: '常用查询模板',
  },
  {
    label: 'INSERT INTO ... VALUES',
    insertText: 'INSERT INTO ${1:table_name} (${2:col1, col2})\nVALUES (@${3:val1}, @${4:val2})',
    detail: '插入语句模板',
  },
  {
    label: 'UPDATE ... SET ... WHERE',
    insertText: 'UPDATE ${1:table_name}\nSET ${2:col1 = @val1}\nWHERE ${3:id = @id}',
    detail: '更新语句模板',
  },
  {
    label: 'DATE_FORMAT()',
    insertText: "DATE_FORMAT(${1:created_at}, '${2:%Y-%m-%d %H:%i:%s}')",
    detail: '日期格式化函数',
  },
];

export function isMonacoConfigured(): boolean {
  return initialized;
}

export async function ensureMonacoConfigured(): Promise<void> {
  if (initialized) return;
  if (typeof window === 'undefined') return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const [
      monacoApi,
      tsFeature,
      { default: editorWorker },
      { default: jsonWorker },
      { default: tsWorker },
    ] = await Promise.all([
      import('monaco-editor/editor/editor.api'),
      import('monaco-editor/languages/features/typescript/register'),
      import('monaco-editor/editor/editor.worker?worker'),
      import('monaco-editor/language/json/json.worker?worker'),
      import('monaco-editor/languages/features/typescript/ts.worker?worker'),
      import('monaco-editor/editor/browser/widget/codeEditor/codeEditorWidget'),
      import('monaco-editor/editor/browser/coreCommands'),
      import('monaco-editor/editor/common/services/treeViewsDndService'),
      import('monaco-editor/editor/contrib/codelens/browser/codeLensCache'),
      import('monaco-editor/features/codicon/register'),
      import('monaco-editor/editor/contrib/bracketMatching/browser/bracketMatching'),
      import('monaco-editor/editor/contrib/clipboard/browser/clipboard'),
      import('monaco-editor/editor/contrib/comment/browser/comment'),
      import('monaco-editor/editor/contrib/contextmenu/browser/contextmenu'),
      import('monaco-editor/editor/contrib/cursorUndo/browser/cursorUndo'),
      import('monaco-editor/features/find/register'),
      import('monaco-editor/editor/contrib/find/browser/findController'),
      import('monaco-editor/editor/contrib/folding/browser/folding'),
      import('monaco-editor/editor/contrib/format/browser/formatActions'),
      import('monaco-editor/editor/contrib/hover/browser/hoverContribution'),
      import('monaco-editor/editor/contrib/indentation/browser/indentation'),
      import('monaco-editor/editor/contrib/lineSelection/browser/lineSelection'),
      import('monaco-editor/editor/contrib/linesOperations/browser/linesOperations'),
      import('monaco-editor/editor/contrib/multicursor/browser/multicursor'),
      import('monaco-editor/editor/contrib/parameterHints/browser/parameterHints'),
      import('monaco-editor/editor/contrib/suggest/browser/suggestController'),
      import('monaco-editor/editor/contrib/wordHighlighter/browser/wordHighlighter'),
      import('monaco-editor/languages/definitions/javascript/register'),
      import('monaco-editor/languages/definitions/sql/register'),
      import('monaco-editor/languages/features/json/register'),
    ]);

    const globalScope = self as typeof self & {
      MonacoEnvironment?: {
        getWorker: (workerId: string, label: string) => Worker;
      };
    };

    globalScope.MonacoEnvironment = {
      getWorker(_workerId: string, label: string) {
        if (label === 'json') {
          return new jsonWorker();
        }
        if (label === 'typescript' || label === 'javascript') {
          return new tsWorker();
        }
        return new editorWorker();
      },
    };

    tsFeature.javascriptDefaults.setEagerModelSync(true);
    tsFeature.javascriptDefaults.setCompilerOptions({
      target: tsFeature.ScriptTarget.ESNext,
      allowJs: true,
      checkJs: false,
      allowNonTsExtensions: true,
      module: tsFeature.ModuleKind.ESNext,
      moduleResolution: tsFeature.ModuleResolutionKind.NodeJs,
      lib: ['es2022'],
    });
    tsFeature.javascriptDefaults.setDiagnosticsOptions({
      noSyntaxValidation: false,
      noSemanticValidation: true,
      diagnosticCodesToIgnore: [1108],
    });
    attachJavaScriptDefaults(tsFeature.javascriptDefaults);

    monacoApi.languages.registerCompletionItemProvider('javascript', {
      provideCompletionItems(model, position) {
        return provideJsSnippetCompletions(monacoApi, model, position);
      },
    });

    monacoApi.languages.registerCompletionItemProvider('sql', {
      triggerCharacters: ['@', ' '],
      provideCompletionItems(model, position) {
        const linePrefix = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
        const paramMatch = /@([a-zA-Z0-9_]*)$/.exec(linePrefix);
        const word = model.getWordUntilPosition(position);
        const ctx = getEditorCompletionContext(model.uri.toString());

        const boundParams = new Set<string>(ctx?.sqlParams ?? []);
        const textParams = model.getValue().matchAll(/@([a-zA-Z_][a-zA-Z0-9_]*)/g);
        for (const m of textParams) {
          boundParams.add(m[1]);
        }

        if (paramMatch) {
          const replaceRange = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: position.column - paramMatch[0].length,
            endColumn: position.column,
          };
          const suggestions: import('monaco-editor/editor/editor.api').languages.CompletionItem[] =
            Array.from(boundParams).map((name) => ({
              label: `@${name}`,
              kind: monacoApi.languages.CompletionItemKind.Variable,
              insertText: `@${name}`,
              detail: 'SQL 参数绑定',
              documentation: `绑定当前节点参数映射中的 ${name}`,
              range: replaceRange,
            }));
          return { suggestions };
        }

        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };

        const suggestions: import('monaco-editor/editor/editor.api').languages.CompletionItem[] = [
          ...Array.from(boundParams).map((name) => ({
            label: `@${name}`,
            kind: monacoApi.languages.CompletionItemKind.Variable,
            insertText: `@${name}`,
            detail: 'SQL 参数绑定',
            sortText: `0_${name}`,
            range,
          })),
          ...SQL_SNIPPETS.map((s) => ({
            label: s.label,
            kind: monacoApi.languages.CompletionItemKind.Snippet,
            insertText: s.insertText,
            insertTextRules: monacoApi.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: s.detail,
            sortText: `1_${s.label}`,
            range,
          })),
          ...SQL_KEYWORDS.map((kw) => ({
            label: kw,
            kind: monacoApi.languages.CompletionItemKind.Keyword,
            insertText: kw,
            detail: 'SQL 关键字',
            sortText: `2_${kw}`,
            range,
          })),
        ];

        return { suggestions };
      },
    });

    monacoApi.editor.defineTheme(APICENTER_MONACO_THEME, {
      base: 'vs',
      inherit: true,
      rules: [
        { token: '', foreground: '000000' },
        { token: 'comment', foreground: '008000' },
        { token: 'keyword', foreground: '0000ff' },
        { token: 'operator.sql', foreground: '0000ff' },
        { token: 'predefined.sql', foreground: '000000' },
        { token: 'string', foreground: 'a31515' },
        { token: 'string.key.json', foreground: '0451a5' },
        { token: 'string.value.json', foreground: 'a31515' },
        { token: 'number', foreground: '098658' },
        { token: 'type', foreground: '267f99' },
        { token: 'delimiter', foreground: '000000' },
        { token: 'operator', foreground: '000000' },
      ],
      colors: {
        'editor.background': '#ffffff',
        'editor.foreground': '#000000',
        'editorGutter.background': '#f8fafc',
        'editorLineNumber.foreground': '#237893',
        'editorLineNumber.activeForeground': '#0b216f',
        'editor.lineHighlightBackground': '#00000000',
        'editor.lineHighlightBorder': '#00000000',
        'editor.selectionBackground': '#add6ff',
        'editor.inactiveSelectionBackground': '#e5ebf1',
        'editorCursor.foreground': '#000000',
        'editorIndentGuide.background1': '#e2e8f0',
        'editorIndentGuide.activeBackground1': '#cbd5e1',
        'editorWidget.background': '#ffffff',
        'editorWidget.foreground': '#1e293b',
        'editorWidget.border': '#e2e8f0',
        'editorSuggestWidget.background': '#ffffff',
        'editorSuggestWidget.border': '#e2e8f0',
        'editorSuggestWidget.foreground': '#334155',
        'editorSuggestWidget.selectedBackground': '#eff6ff',
        'editorSuggestWidget.selectedForeground': '#0f172a',
        'editorSuggestWidget.selectedIconForeground': '#2563eb',
        'editorSuggestWidget.highlightForeground': '#2563eb',
        'editorSuggestWidget.focusHighlightForeground': '#1d4ed8',
        'editorHoverWidget.background': '#ffffff',
        'editorHoverWidget.border': '#e2e8f0',
        'editorHoverWidget.foreground': '#334155',
      },
    });

    loader.config({ monaco: monacoApi as unknown as typeof import('monaco-editor') });
    initialized = true;
  })();

  return initPromise;
}
