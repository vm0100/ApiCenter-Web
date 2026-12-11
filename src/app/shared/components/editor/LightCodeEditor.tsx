import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import { Check, Copy } from 'lucide-react';
import { Button } from '@/app/shared/components/ui/button';
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle,
} from '@/app/shared/components/ui/code-block';
import { useHighlightedCode } from '@/app/shared/composables/use-highlighted-code';
import { useClipboard } from '@/app/shared/composables/useClipboard';
import { cn } from '@/app/shared/lib/utils';
import {
  APICENTER_MONACO_THEME,
  calculateEditorHeightPx,
  clearEditorCompletionContext,
  getLanguageExtension,
  resolveMonacoLanguage,
  setEditorCompletionContext,
  type EditorCompletionContext,
} from './monacoConfig';
import { ensureMonacoConfigured, isMonacoConfigured } from './monacoSetup';

function useMonacoReady(enabled: boolean): boolean {
  const [ready, setReady] = useState(() => isMonacoConfigured());

  useEffect(() => {
    if (!enabled || ready) return;
    let mounted = true;
    ensureMonacoConfigured().then(() => {
      if (mounted) setReady(true);
    });
    return () => {
      mounted = false;
    };
  }, [enabled, ready]);

  return ready;
}

interface LightCodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  language?: string;
  placeholder?: string;
  rows?: number;
  fillHeight?: boolean;
  borderless?: boolean;
  hideHeader?: boolean;
  headerRight?: ReactNode;
  headerAfterCopy?: ReactNode;
  headerTitle?: string;
  compactHeader?: boolean;
  readOnly?: boolean;
  completionContext?: EditorCompletionContext;
  onInsertReady?: (insertFn: ((text: string) => void) | null) => void;
  className?: string;
}

export function LightCodeEditor({
  value,
  onChange,
  language = 'JavaScript',
  placeholder,
  rows = 12,
  fillHeight = false,
  borderless = false,
  hideHeader = false,
  headerRight,
  headerAfterCopy,
  headerTitle,
  compactHeader = false,
  readOnly = false,
  completionContext,
  onInsertReady,
  className = '',
}: LightCodeEditorProps) {
  const { copied, copy } = useClipboard();
  const monacoReady = useMonacoReady(!readOnly);
  const monacoLanguage = useMemo(() => resolveMonacoLanguage(language), [language]);
  const reactId = useId();
  const modelPath = useMemo(() => {
    const safeId = reactId.replace(/[^a-zA-Z0-9_-]/g, '_');
    return `inmemory://apicenter/${safeId}.${getLanguageExtension(monacoLanguage)}`;
  }, [reactId, monacoLanguage]);
  const mountedUriRef = useRef<string | null>(null);
  const onInsertReadyRef = useRef(onInsertReady);
  onInsertReadyRef.current = onInsertReady;

  useEffect(() => {
    const uri = mountedUriRef.current ?? modelPath;
    if (readOnly) {
      clearEditorCompletionContext(uri);
      return;
    }
    setEditorCompletionContext(uri, completionContext);
    return () => {
      clearEditorCompletionContext(uri);
    };
  }, [modelPath, readOnly, completionContext]);

  useEffect(() => {
    return () => {
      onInsertReadyRef.current?.(null);
    };
  }, []);

  if (readOnly) {
    return (
      <LightCodeBlock
        code={value}
        language={language}
        title={headerTitle}
        fillHeight={fillHeight}
        headerRight={headerRight}
        className={className}
      />
    );
  }

  const lineCount = Math.max(1, value.split('\n').length);
  const fixedHeightPx = calculateEditorHeightPx(rows);
  const hintLabel =
    monacoLanguage === 'sql'
      ? '输入 @ 提示参数'
      : monacoLanguage === 'javascript'
        ? 'Ctrl+Space 智能提示'
        : null;

  const handleMount: OnMount = (editor, monacoInstance) => {
    monacoInstance.editor.setTheme(APICENTER_MONACO_THEME);
    const uri = editor.getModel()?.uri.toString();
    if (uri) {
      mountedUriRef.current = uri;
      setEditorCompletionContext(uri, completionContext);
    }
    onInsertReadyRef.current?.((snippet: string) => {
      const model = editor.getModel();
      if (!model) return;
      const selection = editor.getSelection();
      const range = selection ?? {
        startLineNumber: model.getLineCount(),
        startColumn: model.getLineMaxColumn(model.getLineCount()),
        endLineNumber: model.getLineCount(),
        endColumn: model.getLineMaxColumn(model.getLineCount()),
      };
      editor.pushUndoStop();
      editor.executeEdits('insert-snippet', [{ range, text: snippet, forceMoveMarkers: true }]);
      editor.pushUndoStop();
      const pos = editor.getPosition();
      if (pos) editor.revealPositionInCenterIfOutsideViewport(pos);
      editor.focus();
    });
  };

  return (
    <div
      data-slot="monaco-code-editor"
      className={cn(
        'flex flex-col overflow-hidden bg-card',
        !borderless && 'rounded-lg border border-border',
        fillHeight && 'h-full min-h-0 flex-1',
        className,
      )}
    >
      {!hideHeader && (
        <div className="flex h-8 shrink-0 items-center justify-between border-b border-border bg-muted/40 px-3 text-[11px] text-muted-foreground">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate font-mono font-medium text-foreground">
              {headerTitle || language}
            </span>
            {!compactHeader && (
              <>
                <span className="text-border">·</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{lineCount} 行</span>
                {hintLabel && (
                  <>
                    <span className="hidden text-border sm:inline">·</span>
                    <span className="hidden shrink-0 text-[10.5px] text-muted-foreground/80 sm:inline">
                      {hintLabel}
                    </span>
                  </>
                )}
              </>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {headerRight}
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => copy(value)}
              className="h-5 gap-1 px-1.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
              title="复制代码"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
              {copied ? '已复制' : '复制'}
            </Button>
            {headerAfterCopy}
          </div>
        </div>
      )}

      <div
        className={cn(
          'apicenter-monaco-shell relative overflow-hidden bg-card',
          fillHeight ? 'flex h-full min-h-0 flex-1' : 'shrink-0',
        )}
        style={fillHeight ? undefined : { height: `${fixedHeightPx}px` }}
      >
        {monacoReady ? (
          <Editor
            path={modelPath}
            value={value}
            language={monacoLanguage}
            theme={APICENTER_MONACO_THEME}
            height={fillHeight ? '100%' : fixedHeightPx}
            onMount={handleMount}
            onChange={(nextValue) => onChange(nextValue ?? '')}
            loading={
              <div className="flex h-full w-full items-center justify-center bg-card font-mono text-[11px] text-muted-foreground">
                正在加载代码编辑器...
              </div>
            }
            options={{
              minimap: { enabled: false },
              fontSize: 12,
              lineHeight: 20,
              fontFamily:
                '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              tabSize: 2,
              insertSpaces: true,
              wordWrap: 'off',
              editContext: false,
              scrollBeyondLastLine: false,
              automaticLayout: true,
              lineNumbersMinChars: 3,
              lineDecorationsWidth: 14,
              glyphMargin: false,
              folding: false,
              renderLineHighlight: 'none',
              overviewRulerLanes: 0,
              hideCursorInOverviewRuler: true,
              quickSuggestions: { other: true, comments: false, strings: true },
              suggestOnTriggerCharacters: true,
              acceptSuggestionOnEnter: 'on',
              tabCompletion: 'on',
              snippetSuggestions: 'top',
              parameterHints: { enabled: true },
              hover: { enabled: 'on' },
              suggest: {
                showKeywords: true,
                showSnippets: true,
                preview: true,
              },
              padding: { top: 10, bottom: 10 },
              scrollbar: {
                vertical: 'auto',
                horizontal: 'auto',
                verticalScrollbarSize: 7,
                horizontalScrollbarSize: 7,
                useShadows: false,
              },
            }}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-card font-mono text-[11px] text-muted-foreground">
            正在加载代码编辑器...
          </div>
        )}
        {!value && placeholder && (
          <div className="pointer-events-none absolute top-[10px] right-4 left-[46px] truncate font-mono text-xs leading-5 text-muted-foreground">
            {placeholder}
          </div>
        )}
      </div>
    </div>
  );
}

interface LightCodeBlockProps {
  code: string;
  language?: string;
  title?: string;
  tone?: 'neutral' | 'success' | 'error';
  maxHeightClass?: string;
  fillHeight?: boolean;
  headerRight?: ReactNode;
  className?: string;
}

export function LightCodeBlock({
  code,
  language = 'JSON',
  title,
  tone = 'neutral',
  maxHeightClass = '',
  fillHeight = false,
  headerRight,
  className = '',
}: LightCodeBlockProps) {
  const resolvedLanguage = useMemo(() => resolveMonacoLanguage(language), [language]);
  const highlightedLines = useHighlightedCode(code, resolvedLanguage);
  const lineCount = Math.max(1, code.split('\n').length);

  const variant =
    tone === 'success' ? 'success' : tone === 'error' ? 'destructive' : 'default';

  return (
    <CodeBlock
      variant={variant}
      size="sm"
      className={cn(fillHeight && 'h-full min-h-0 flex-1', className)}
    >
      <CodeBlockHeader>
        <CodeBlockTitle>
          <span className="truncate">{title || language}</span>
        </CodeBlockTitle>
        <span className="text-border group-data-[variant=success]/code-block:text-emerald-300 group-data-[variant=destructive]/code-block:text-destructive/30">
          ·
        </span>
        <span className="shrink-0 tabular-nums">{lineCount} 行</span>
        <CodeBlockActions>
          {headerRight}
          <CodeBlockCopyButton value={code} label />
        </CodeBlockActions>
      </CodeBlockHeader>
      <CodeBlockContent
        lineNumbers
        className={cn(fillHeight ? 'min-h-0 flex-1' : maxHeightClass)}
      >
        {highlightedLines.map((line, index) => (
          <CodeBlockLine key={index}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  );
}
