import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import Editor, { type EditorProps, type OnMount } from '@monaco-editor/react';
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
import { useHighlightedCode } from '@/app/shared/hooks/use-highlighted-code';
import { useClipboard } from '@/app/shared/hooks/useClipboard';
import { cn } from '@/app/shared/lib/utils';
import {
  activateEditorExtraLibs,
  clearEditorExtraLibs,
  setEditorExtraLibs,
} from './extraLibSync';
import {
  APICENTER_MONACO_THEME,
  calculateEditorHeightPx,
  clearEditorCompletionContext,
  getLanguageExtension,
  resolveMonacoLanguage,
  setEditorCompletionContext,
  type EditorCompletionContext,
  type EditorExtraLib,
} from './monacoConfig';
import { ensureMonacoConfigured, isMonacoConfigured } from './monacoSetup';
import { applyStepPillDecorations } from './stepPillDecorations';

const MONACO_LOADING_FALLBACK = (
  <div className="flex h-full w-full items-center justify-center bg-card font-mono text-[11px] text-muted-foreground">
    正在加载代码编辑器...
  </div>
);

const OVERFLOW_WIDGETS_ROOT_ID = 'apicenter-monaco-overflow-root';

function getMonacoOverflowWidgetsDomNode(): HTMLElement | undefined {
  if (typeof document === 'undefined') return undefined;
  const existing = document.getElementById(OVERFLOW_WIDGETS_ROOT_ID);
  if (existing) return existing;

  const node = document.createElement('div');
  node.id = OVERFLOW_WIDGETS_ROOT_ID;
  node.className = 'monaco-editor vs apicenter-monaco-overflow-root';
  document.body.appendChild(node);
  return node;
}

const MONACO_EDITOR_OPTIONS: EditorProps['options'] = {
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
  fixedOverflowWidgets: true,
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
};

type MonacoEditorInstance = Parameters<OnMount>[0];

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

export interface LightCodeEditorProps {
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
  extraLibs?: EditorExtraLib[];
  stepDisplayMap?: Record<string, string>;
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
  extraLibs,
  stepDisplayMap,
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
  const editorRef = useRef<MonacoEditorInstance | null>(null);
  const monacoRef = useRef<Parameters<OnMount>[1] | null>(null);
  const pillDecorationsRef = useRef<ReturnType<MonacoEditorInstance['createDecorationsCollection']> | null>(null);
  const pillDisposablesRef = useRef<Array<{ dispose: () => void }>>([]);
  const focusDisposableRef = useRef<{ dispose: () => void } | null>(null);
  const onChangeRef = useRef(onChange);
  const onInsertReadyRef = useRef(onInsertReady);
  const monacoLanguageRef = useRef(monacoLanguage);
  const readOnlyRef = useRef(readOnly);
  const latestValueRef = useRef(value);
  const lastEmittedValueRef = useRef(value);
  const lastSyncedModelPathRef = useRef(modelPath);
  const isSyncingFromPropRef = useRef(false);
  const [initialDefaultValue] = useState(() => value);
  const editorOptions = useMemo<EditorProps['options']>(
    () => ({
      ...MONACO_EDITOR_OPTIONS,
      overflowWidgetsDomNode: getMonacoOverflowWidgetsDomNode(),
    }),
    [],
  );

  const hasCompletionContext = Boolean(completionContext);
  const sqlParamsKey = JSON.stringify(completionContext?.sqlParams ?? null);
  const stableCompletionContext = useMemo<EditorCompletionContext | undefined>(() => {
    if (!hasCompletionContext) return undefined;
    const parsedParams = JSON.parse(sqlParamsKey) as string[] | null;
    return parsedParams ? { sqlParams: parsedParams } : {};
  }, [hasCompletionContext, sqlParamsKey]);

  const completionContextRef = useRef(stableCompletionContext);
  const extraLibsRef = useRef(extraLibs);
  const stepDisplayMapRef = useRef(stepDisplayMap);

  useEffect(() => {
    onChangeRef.current = onChange;
    onInsertReadyRef.current = onInsertReady;
    monacoLanguageRef.current = monacoLanguage;
    readOnlyRef.current = readOnly;
    latestValueRef.current = value;
    completionContextRef.current = stableCompletionContext;
    extraLibsRef.current = extraLibs;
    stepDisplayMapRef.current = stepDisplayMap;
  });

  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    const collection = pillDecorationsRef.current;
    if (!editor || !monaco || !collection) return;
    if (monacoLanguage !== 'javascript') {
      collection.set([]);
      return;
    }
    applyStepPillDecorations(editor, monaco, collection, stepDisplayMap);
  }, [stepDisplayMap, monacoLanguage, value]);

  useEffect(() => {
    const uri = editorRef.current?.getModel()?.uri.toString() ?? modelPath;
    mountedUriRef.current = uri;
    if (readOnly) {
      clearEditorCompletionContext(uri);
      clearEditorExtraLibs(uri);
      return;
    }
    setEditorCompletionContext(uri, stableCompletionContext);
    if (monacoLanguage === 'javascript') {
      setEditorExtraLibs(uri, extraLibs);
    } else {
      clearEditorExtraLibs(uri);
    }
  }, [modelPath, monacoLanguage, readOnly, stableCompletionContext, extraLibs]);

  useEffect(() => {
    return () => {
      const uri = mountedUriRef.current ?? modelPath;
      clearEditorCompletionContext(uri);
      clearEditorExtraLibs(uri);
    };
  }, [modelPath]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || readOnly) return;
    const modelChanged = modelPath !== lastSyncedModelPathRef.current;
    lastSyncedModelPathRef.current = modelPath;
    if (!modelChanged && value === lastEmittedValueRef.current) return;
    const model = editor.getModel();
    if (!model) return;
    if (model.getValue() === value) {
      lastEmittedValueRef.current = value;
      return;
    }
    isSyncingFromPropRef.current = true;
    try {
      editor.pushUndoStop();
      editor.executeEdits('external-sync', [
        {
          range: model.getFullModelRange(),
          text: value,
          forceMoveMarkers: true,
        },
      ]);
      editor.pushUndoStop();
      lastEmittedValueRef.current = value;
    } finally {
      isSyncingFromPropRef.current = false;
    }
  }, [value, modelPath, readOnly]);

  useEffect(() => {
    return () => {
      focusDisposableRef.current?.dispose();
      focusDisposableRef.current = null;
      for (const d of pillDisposablesRef.current) d.dispose();
      pillDisposablesRef.current = [];
      pillDecorationsRef.current?.clear();
      pillDecorationsRef.current = null;
      monacoRef.current = null;
      editorRef.current = null;
      onInsertReadyRef.current?.(null);
    };
  }, []);

  const handleMount: OnMount = useCallback((editor, monacoInstance) => {
    editorRef.current = editor;
    monacoRef.current = monacoInstance;
    monacoInstance.editor.setTheme(APICENTER_MONACO_THEME);

    const collection = editor.createDecorationsCollection([]);
    pillDecorationsRef.current = collection;
    const refreshPills = () => {
      if (monacoLanguageRef.current !== 'javascript') {
        collection.set([]);
        return;
      }
      applyStepPillDecorations(editor, monacoInstance, collection, stepDisplayMapRef.current);
    };
    for (const d of pillDisposablesRef.current) d.dispose();
    pillDisposablesRef.current = [
      editor.onDidChangeModelContent(refreshPills),
      editor.onDidChangeCursorSelection(refreshPills),
    ];

    const model = editor.getModel();
    const currentVal = latestValueRef.current;
    if (model && model.getValue() !== currentVal) {
      isSyncingFromPropRef.current = true;
      try {
        model.setValue(currentVal);
        lastEmittedValueRef.current = currentVal;
      } finally {
        isSyncingFromPropRef.current = false;
      }
    } else {
      lastEmittedValueRef.current = currentVal;
    }

    const uri = model?.uri.toString();
    if (uri) {
      mountedUriRef.current = uri;
      setEditorCompletionContext(uri, completionContextRef.current);
      if (monacoLanguageRef.current === 'javascript') {
        setEditorExtraLibs(uri, extraLibsRef.current);
        activateEditorExtraLibs(uri);
      }
      focusDisposableRef.current?.dispose();
      focusDisposableRef.current = editor.onDidFocusEditorText(() => {
        if (monacoLanguageRef.current === 'javascript') {
          activateEditorExtraLibs(uri);
        }
      });
    }
    refreshPills();

    onInsertReadyRef.current?.((snippet: string) => {
      const targetModel = editor.getModel();
      if (!targetModel) return;
      const selection = editor.getSelection();
      const range = selection ?? {
        startLineNumber: targetModel.getLineCount(),
        startColumn: targetModel.getLineMaxColumn(targetModel.getLineCount()),
        endLineNumber: targetModel.getLineCount(),
        endColumn: targetModel.getLineMaxColumn(targetModel.getLineCount()),
      };
      editor.pushUndoStop();
      editor.executeEdits('insert-snippet', [{ range, text: snippet, forceMoveMarkers: true }]);
      editor.pushUndoStop();
      const pos = editor.getPosition();
      if (pos) editor.revealPositionInCenterIfOutsideViewport(pos);
      editor.focus();
    });
  }, []);

  const handleEditorChange = useCallback((nextValue: string | undefined) => {
    if (isSyncingFromPropRef.current) return;
    const normalized = nextValue ?? '';
    lastEmittedValueRef.current = normalized;
    onChangeRef.current(normalized);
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
            defaultValue={initialDefaultValue}
            language={monacoLanguage}
            theme={APICENTER_MONACO_THEME}
            height={fillHeight ? '100%' : fixedHeightPx}
            onMount={handleMount}
            onChange={handleEditorChange}
            loading={MONACO_LOADING_FALLBACK}
            options={editorOptions}
          />
        ) : (
          MONACO_LOADING_FALLBACK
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

export interface LightCodeBlockProps {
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
