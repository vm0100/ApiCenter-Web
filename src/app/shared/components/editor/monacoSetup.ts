import { loader } from '@monaco-editor/react';
import { APICENTER_MONACO_THEME, getEditorCompletionContext } from './monacoConfig';
import {
  buildMemberMethodSnippet,
  resolveImportedMemberAccess,
} from './scriptExports';

let initialized = false;
let initPromise: Promise<void> | null = null;

interface JsMemberItem {
  label: string;
  insertText: string;
  detail: string;
  documentation: string;
  kind: 'method' | 'property';
}

const JS_MEMBER_COMPLETIONS: Record<string, JsMemberItem[]> = {
  fn: [
    { label: 'upper', insertText: 'upper(${1:value})', detail: '(value: string) => string', documentation: '字符串转大写', kind: 'method' },
    { label: 'lower', insertText: 'lower(${1:value})', detail: '(value: string) => string', documentation: '字符串转小写', kind: 'method' },
    { label: 'trim', insertText: 'trim(${1:value})', detail: '(value: string) => string', documentation: '去除首尾空白', kind: 'method' },
    { label: 'now', insertText: 'now()', detail: '() => number', documentation: '返回当前时间戳（毫秒）', kind: 'method' },
    { label: 'formatDate', insertText: "formatDate(${1:Date.now()}, '${2:YYYY-MM-DD HH:mm:ss}')", detail: '(input, format?) => string', documentation: '格式化日期时间', kind: 'method' },
    { label: 'uuid', insertText: 'uuid()', detail: '() => string', documentation: '生成 UUID v4', kind: 'method' },
    { label: 'md5', insertText: 'md5(${1:text})', detail: '(text: string) => string', documentation: '计算字符串 MD5 十六进制摘要', kind: 'method' },
    { label: 'sha256', insertText: 'sha256(${1:text})', detail: '(text: string) => string', documentation: '计算字符串 SHA-256 十六进制摘要', kind: 'method' },
    { label: 'hmacSha256', insertText: 'hmacSha256(${1:text}, ${2:secret})', detail: '(text: string, secret: string) => string', documentation: '计算 HMAC-SHA256 签名', kind: 'method' },
    { label: 'base64Encode', insertText: 'base64Encode(${1:text})', detail: '(text: string) => string', documentation: 'Base64 编码', kind: 'method' },
    { label: 'base64Decode', insertText: 'base64Decode(${1:encoded})', detail: '(encoded: string) => string', documentation: 'Base64 解码', kind: 'method' },
    { label: 'toNumber', insertText: 'toNumber(${1:value}, ${2:0})', detail: '(value: unknown, fallback?: number) => number', documentation: '转为数值，失败时返回默认值', kind: 'method' },
    { label: 'coalesce', insertText: 'coalesce(${1:a}, ${2:b})', detail: '(...values) => T | undefined', documentation: '返回第一个非 null/undefined 的值', kind: 'method' },
  ],
  request: [
    { label: 'path', insertText: 'path', detail: 'Record<string, string>', documentation: '当前 HTTP 请求路径参数', kind: 'property' },
    { label: 'query', insertText: 'query', detail: 'Record<string, string>', documentation: '当前 HTTP 请求查询参数', kind: 'property' },
    { label: 'headers', insertText: 'headers', detail: 'Record<string, string>', documentation: '当前 HTTP 请求头', kind: 'property' },
    { label: 'body', insertText: 'body', detail: 'Record<string, any>', documentation: '当前 HTTP 请求体', kind: 'property' },
  ],
  JSON: [
    { label: 'parse', insertText: 'parse(${1:text})', detail: '(text: string) => any', documentation: '解析 JSON 字符串', kind: 'method' },
    { label: 'stringify', insertText: 'stringify(${1:value}, null, 2)', detail: '(value, replacer?, space?) => string', documentation: '序列化为 JSON 字符串', kind: 'method' },
  ],
  Object: [
    { label: 'keys', insertText: 'keys(${1:obj})', detail: '(o: object) => string[]', documentation: '返回对象键名数组', kind: 'method' },
    { label: 'values', insertText: 'values(${1:obj})', detail: '(o: object) => any[]', documentation: '返回对象属性值数组', kind: 'method' },
    { label: 'entries', insertText: 'entries(${1:obj})', detail: '(o: object) => [string, any][]', documentation: '返回对象键值对数组', kind: 'method' },
    { label: 'assign', insertText: 'assign(${1:target}, ${2:source})', detail: '(target, ...sources) => object', documentation: '合并对象属性', kind: 'method' },
    { label: 'fromEntries', insertText: 'fromEntries(${1:entries})', detail: '(entries) => Record<string, any>', documentation: '从键值对数组构建对象', kind: 'method' },
  ],
  Array: [
    { label: 'isArray', insertText: 'isArray(${1:value})', detail: '(arg: any) => boolean', documentation: '判断值是否为数组', kind: 'method' },
    { label: 'from', insertText: 'from(${1:iterable})', detail: '(iterable) => any[]', documentation: '将类数组或可迭代对象转为数组', kind: 'method' },
  ],
  Math: [
    { label: 'floor', insertText: 'floor(${1:x})', detail: '(x: number) => number', documentation: '向下取整', kind: 'method' },
    { label: 'ceil', insertText: 'ceil(${1:x})', detail: '(x: number) => number', documentation: '向上取整', kind: 'method' },
    { label: 'round', insertText: 'round(${1:x})', detail: '(x: number) => number', documentation: '四舍五入取整', kind: 'method' },
    { label: 'max', insertText: 'max(${1:a}, ${2:b})', detail: '(...values: number[]) => number', documentation: '返回最大值', kind: 'method' },
    { label: 'min', insertText: 'min(${1:a}, ${2:b})', detail: '(...values: number[]) => number', documentation: '返回最小值', kind: 'method' },
    { label: 'abs', insertText: 'abs(${1:x})', detail: '(x: number) => number', documentation: '返回绝对值', kind: 'method' },
  ],
  console: [
    { label: 'log', insertText: 'log(${1:message})', detail: '(...data: any[]) => void', documentation: '输出调试日志', kind: 'method' },
    { label: 'warn', insertText: 'warn(${1:message})', detail: '(...data: any[]) => void', documentation: '输出警告日志', kind: 'method' },
    { label: 'error', insertText: 'error(${1:message})', detail: '(...data: any[]) => void', documentation: '输出错误日志', kind: 'method' },
  ],
};

const JS_RUNTIME_GLOBALS: Array<{
  label: string;
  insertText: string;
  detail: string;
  documentation: string;
  kind: 'variable' | 'function';
}> = [
  { label: 'fn', insertText: 'fn', detail: 'ApiCenter 内置函数集', documentation: '提供 upper / lower / trim / now / formatDate / uuid / md5 / sha256 / hmacSha256 / base64Encode / base64Decode / toNumber / coalesce', kind: 'variable' },
  { label: 'request', insertText: 'request', detail: 'HTTP 请求上下文', documentation: '包含 path / query / headers / body 四个入参对象', kind: 'variable' },
  { label: 'vars', insertText: 'vars', detail: 'Record<string, any>', documentation: '编排局部变量表', kind: 'variable' },
  { label: 'nodes', insertText: 'nodes', detail: 'Record<string, any>', documentation: '上游节点输出结果集合', kind: 'variable' },
  { label: 'env', insertText: 'env', detail: 'Record<string, string>', documentation: '全局环境变量', kind: 'variable' },
  { label: 'require', insertText: "require('${1:moduleCode}')", detail: '(moduleCode: string) => Record<string, any>', documentation: '加载共享脚本模块或第三方 JS 包', kind: 'function' },
  { label: 'module', insertText: 'module', detail: '{ exports: Record<string, unknown> }', documentation: 'CommonJS 模块对象', kind: 'variable' },
  { label: 'exports', insertText: 'exports', detail: 'Record<string, unknown>', documentation: 'CommonJS 导出对象引用', kind: 'variable' },
];

const JS_KEYWORDS = [
  'const',
  'let',
  'function',
  'return',
  'async',
  'await',
  'if',
  'else',
  'for',
  'of',
  'in',
  'switch',
  'case',
  'break',
  'continue',
  'try',
  'catch',
  'finally',
  'throw',
  'new',
  'typeof',
  'null',
  'undefined',
  'true',
  'false',
  'JSON',
  'Object',
  'Array',
  'Math',
  'Date',
  'String',
  'Number',
  'Boolean',
  'Promise',
  'console',
];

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
];

const SQL_SNIPPETS: Array<{ label: string; insertText: string; detail: string }> = [
  {
    label: 'SELECT ... FROM ... WHERE',
    insertText: 'SELECT ${1:*} FROM ${2:table_name} WHERE ${3:id = @id} LIMIT ${4:50}',
    detail: 'SQL 查询模板',
  },
  {
    label: 'INSERT INTO ... VALUES',
    insertText: 'INSERT INTO ${1:table_name} (${2:col1, col2}) VALUES (${3:@val1, @val2})',
    detail: 'SQL 插入模板',
  },
  {
    label: 'UPDATE ... SET ... WHERE',
    insertText: 'UPDATE ${1:table_name} SET ${2:col1 = @val1} WHERE ${3:id = @id}',
    detail: 'SQL 更新模板',
  },
  {
    label: 'DELETE FROM ... WHERE',
    insertText: 'DELETE FROM ${1:table_name} WHERE ${2:id = @id}',
    detail: 'SQL 删除模板',
  },
  {
    label: 'COUNT(*)',
    insertText: 'COUNT(${1:*})',
    detail: '聚合函数：统计行数',
  },
  {
    label: 'SUM()',
    insertText: 'SUM(${1:amount})',
    detail: '聚合函数：求和',
  },
  {
    label: 'COALESCE()',
    insertText: 'COALESCE(${1:col}, ${2:0})',
    detail: '空值回退函数',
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
      { default: editorWorker },
      { default: jsonWorker },
    ] = await Promise.all([
      import('monaco-editor/editor/editor.api'),
      import('monaco-editor/editor/editor.worker?worker'),
      import('monaco-editor/language/json/json.worker?worker'),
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
        return new editorWorker();
      },
    };

    monacoApi.languages.registerCompletionItemProvider('javascript', {
      triggerCharacters: ['.', "'", '"'],
      provideCompletionItems(model, position) {
        const linePrefix = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };
        const ctx = getEditorCompletionContext(model.uri.toString());

        const chainedDotMatch = /\.[A-Za-z_$][A-Za-z0-9_$]*\.[A-Za-z0-9_$]*$/.test(linePrefix);
        if (chainedDotMatch) {
          return { suggestions: [] };
        }

        const dotMemberMatch = /(?:^|[^\w$.])([A-Za-z_$][A-Za-z0-9_$]*)\.([A-Za-z0-9_$]*)$/.exec(
          linePrefix,
        );
        if (dotMemberMatch) {
          const objectName = dotMemberMatch[1];
          const memberRange = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: position.column - dotMemberMatch[2].length,
            endColumn: position.column,
          };

          if (Object.prototype.hasOwnProperty.call(JS_MEMBER_COMPLETIONS, objectName)) {
            const members = JS_MEMBER_COMPLETIONS[objectName];
            return {
              suggestions: members.map((item) => ({
                label: item.label,
                kind:
                  item.kind === 'method'
                    ? monacoApi.languages.CompletionItemKind.Method
                    : monacoApi.languages.CompletionItemKind.Property,
                insertText: item.insertText,
                insertTextRules:
                  item.kind === 'method'
                    ? monacoApi.languages.CompletionItemInsertTextRule.InsertAsSnippet
                    : undefined,
                detail: item.detail,
                documentation: item.documentation,
                range: memberRange,
              })),
            };
          }

          const resolved = resolveImportedMemberAccess(linePrefix, model.getValue(), ctx);
          return {
            suggestions: resolved.members.map((item) => ({
              label: item.name,
              kind:
                item.kind === 'method'
                  ? monacoApi.languages.CompletionItemKind.Method
                  : monacoApi.languages.CompletionItemKind.Property,
              insertText: buildMemberMethodSnippet(item),
              insertTextRules:
                item.kind === 'method'
                  ? monacoApi.languages.CompletionItemInsertTextRule.InsertAsSnippet
                  : undefined,
              detail: resolved.sourceLabel ? `${resolved.sourceLabel} · ${item.detail}` : item.detail,
              documentation: item.documentation,
              sortText: `0_${item.name}`,
              range: memberRange,
            })),
          };
        }

        const requireMatch = /require\(\s*['"]([^'"]*)$/.exec(linePrefix);
        if (requireMatch) {
          const depRange = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: position.column - requireMatch[1].length,
            endColumn: position.column,
          };
          const depSuggestions: import('monaco-editor/editor/editor.api').languages.CompletionItem[] = [];
          for (const pkg of ctx?.jsPackages ?? []) {
            depSuggestions.push({
              label: pkg.alias,
              kind: monacoApi.languages.CompletionItemKind.Module,
              insertText: pkg.alias,
              detail: pkg.packageName ? `第三方 JS 包 (${pkg.packageName})` : '第三方 JS 包',
              documentation: pkg.description,
              sortText: `0_${pkg.alias}`,
              range: depRange,
            });
          }
          for (const mod of ctx?.jsModules ?? []) {
            depSuggestions.push({
              label: mod.code,
              kind: monacoApi.languages.CompletionItemKind.Module,
              insertText: mod.code,
              detail: mod.name ? `共享脚本模块 (${mod.name})` : '共享脚本模块',
              sortText: `1_${mod.code}`,
              range: depRange,
            });
          }
          return { suggestions: depSuggestions };
        }

        const suggestions: import('monaco-editor/editor/editor.api').languages.CompletionItem[] = [
          ...JS_RUNTIME_GLOBALS.map((item) => ({
            label: item.label,
            kind:
              item.kind === 'function'
                ? monacoApi.languages.CompletionItemKind.Function
                : monacoApi.languages.CompletionItemKind.Variable,
            insertText: item.insertText,
            insertTextRules:
              item.kind === 'function'
                ? monacoApi.languages.CompletionItemInsertTextRule.InsertAsSnippet
                : undefined,
            detail: item.detail,
            documentation: item.documentation,
            sortText: `0_${item.label}`,
            range,
          })),
          {
            label: 'module.exports',
            kind: monacoApi.languages.CompletionItemKind.Snippet,
            insertText: 'module.exports = { ${1:run} };',
            insertTextRules: monacoApi.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: 'CommonJS 模块导出',
            sortText: '1_module.exports',
            range,
          },
          {
            label: 'function run(input)',
            kind: monacoApi.languages.CompletionItemKind.Snippet,
            insertText: 'function ${1:run}(${2:input}) {\n  ${3:return { ok: true, input };}\n}',
            insertTextRules: monacoApi.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: '标准脚本入口函数模板',
            sortText: '1_function_run',
            range,
          },
          {
            label: 'const mod = require(...)',
            kind: monacoApi.languages.CompletionItemKind.Snippet,
            insertText: "const ${1:mod} = require('${2:moduleCode}');",
            insertTextRules: monacoApi.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: '引入依赖模块',
            sortText: '1_require',
            range,
          },
          ...JS_KEYWORDS.map((kw) => ({
            label: kw,
            kind: monacoApi.languages.CompletionItemKind.Keyword,
            insertText: kw,
            detail: 'JavaScript',
            sortText: `2_${kw}`,
            range,
          })),
        ];

        for (const pkg of ctx?.jsPackages ?? []) {
          const exportNames = pkg.exports?.map((e) => e.name).join(', ');
          suggestions.push({
            label: pkg.alias,
            kind: monacoApi.languages.CompletionItemKind.Module,
            insertText: pkg.alias,
            detail: pkg.packageName ? `第三方 JS 包 (${pkg.packageName})` : '第三方 JS 包',
            documentation: exportNames
              ? `${pkg.description ? `${pkg.description}\n` : ''}导出: ${exportNames}`
              : pkg.description,
            sortText: `1_pkg_${pkg.alias}`,
            range,
          });
        }

        for (const mod of ctx?.jsModules ?? []) {
          const exportNames = mod.exports?.map((e) => e.name).join(', ');
          suggestions.push({
            label: mod.code,
            kind: monacoApi.languages.CompletionItemKind.Module,
            insertText: mod.code,
            detail: mod.name ? `共享脚本模块 (${mod.name})` : '共享脚本模块',
            documentation: exportNames
              ? `${mod.description ? `${mod.description}\n` : ''}导出: ${exportNames}`
              : mod.description,
            sortText: `1_mod_${mod.code}`,
            range,
          });
        }

        return { suggestions };
      },
    });

    monacoApi.languages.registerHoverProvider('javascript', {
      provideHover(model, position) {
        const word = model.getWordAtPosition(position);
        if (!word) return null;
        const line = model.getLineContent(position.lineNumber);
        const beforeWord = line.slice(0, word.startColumn - 1);
        if (/\.[A-Za-z_$][A-Za-z0-9_$]*\.$/.test(beforeWord)) {
          return null;
        }
        const ownerMatch = /(?:^|[^\w$.])([A-Za-z_$][A-Za-z0-9_$]*)\.$/.exec(beforeWord);

        if (ownerMatch) {
          const owner = ownerMatch[1];
          if (Object.prototype.hasOwnProperty.call(JS_MEMBER_COMPLETIONS, owner)) {
            const item = JS_MEMBER_COMPLETIONS[owner].find((m) => m.label === word.word);
            if (!item) return null;
            return {
              range: {
                startLineNumber: position.lineNumber,
                endLineNumber: position.lineNumber,
                startColumn: word.startColumn,
                endColumn: word.endColumn,
              },
              contents: [
                { value: `\`\`\`ts\n${owner}.${item.label}: ${item.detail}\n\`\`\`` },
                { value: item.documentation },
              ],
            };
          }

          const ctx = getEditorCompletionContext(model.uri.toString());
          const resolved = resolveImportedMemberAccess(beforeWord, model.getValue(), ctx);
          const exportedItem = resolved.members.find((m) => m.name === word.word);
          if (exportedItem) {
            return {
              range: {
                startLineNumber: position.lineNumber,
                endLineNumber: position.lineNumber,
                startColumn: word.startColumn,
                endColumn: word.endColumn,
              },
              contents: [
                { value: `\`\`\`ts\n${owner}.${exportedItem.name}: ${exportedItem.detail}\n\`\`\`` },
                ...(resolved.sourceLabel ? [{ value: `来自 ${resolved.sourceLabel}` }] : []),
              ],
            };
          }
          return null;
        }

        const globalItem = JS_RUNTIME_GLOBALS.find((g) => g.label === word.word);
        if (!globalItem) return null;
        return {
          range: {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn,
            endColumn: word.endColumn,
          },
          contents: [
            { value: `\`\`\`ts\n${globalItem.label}: ${globalItem.detail}\n\`\`\`` },
            { value: globalItem.documentation },
          ],
        };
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
