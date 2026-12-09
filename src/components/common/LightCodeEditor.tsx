import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

interface LightCodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  language?: string;
  placeholder?: string;
  rows?: number;
  fillHeight?: boolean;
  headerRight?: ReactNode;
  headerTitle?: string;
  readOnly?: boolean;
  className?: string;
}

export function LightCodeEditor({
  value,
  onChange,
  language = 'JavaScript',
  placeholder,
  rows = 12,
  fillHeight = false,
  headerRight,
  headerTitle,
  readOnly = false,
  className = '',
}: LightCodeEditorProps) {
  const [copied, setCopied] = useState(false);
  const gutterRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const lineCount = Math.max(1, value.split('\n').length);

  const handleScroll = () => {
    if (gutterRef.current && textareaRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab' && !readOnly) {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = `${value.slice(0, start)}  ${value.slice(end)}`;
      onChange(next);
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 2;
      });
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      className={`flex flex-col rounded-lg border border-slate-200 bg-white focus-within:border-[#3b82f6] focus-within:ring-2 focus-within:ring-blue-100 ${
        fillHeight ? 'h-full min-h-0 flex-1' : ''
      } ${className}`}
    >
      <div className="flex h-8 shrink-0 items-center justify-between rounded-t-lg border-b border-slate-200/80 bg-[#f8fafc] px-3 text-[11px] text-slate-500">
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate font-mono font-medium text-slate-600">{headerTitle || language}</span>
          <span className="text-slate-300">·</span>
          <span className="shrink-0 tabular-nums text-slate-400">{lineCount} 行</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {headerRight}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-slate-200/60 hover:text-slate-800"
            title="复制代码"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
            {copied ? '已复制' : '复制'}
          </button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 overflow-hidden rounded-b-lg bg-[#fcfdff]">
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-10 shrink-0 select-none overflow-hidden border-r border-slate-200/70 bg-[#f6f8fb] py-2.5 pr-2 text-right font-mono text-[11px] leading-5 text-slate-400 tabular-nums"
        >
          {Array.from({ length: lineCount }, (_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>
        <textarea
          ref={textareaRef}
          value={value}
          readOnly={readOnly}
          onChange={(e) => onChange(e.target.value)}
          onScroll={handleScroll}
          onKeyDown={handleKeyDown}
          rows={fillHeight ? undefined : rows}
          placeholder={placeholder}
          spellCheck={false}
          className={`w-full resize-none bg-transparent px-3 py-2.5 font-mono text-xs leading-5 text-slate-800 placeholder:text-slate-400 focus:outline-none ${
            fillHeight ? 'h-full overflow-auto' : ''
          }`}
        />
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
  maxHeightClass = 'max-h-60',
  fillHeight = false,
  headerRight,
  className = '',
}: LightCodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const lines = code.split('\n');

  const toneHeader =
    tone === 'success'
      ? 'bg-emerald-50/70 border-emerald-200/80 text-emerald-800'
      : tone === 'error'
        ? 'bg-rose-50/70 border-rose-200/80 text-rose-700'
        : 'bg-[#f8fafc] border-slate-200/80 text-slate-600';

  const toneOuter =
    tone === 'success'
      ? 'border-emerald-200/90'
      : tone === 'error'
        ? 'border-rose-200/90'
        : 'border-slate-200';

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-lg border bg-white ${toneOuter} ${
        fillHeight ? 'h-full min-h-0 flex-1' : ''
      } ${className}`}
    >
      <div className={`flex h-8 shrink-0 items-center justify-between border-b px-3 text-[11px] ${toneHeader}`}>
        <div className="flex items-center gap-2 min-w-0 truncate">
          <span className="truncate font-medium">{title || language}</span>
          <span className="opacity-40">·</span>
          <span className="font-mono text-[10px] opacity-75 tabular-nums">{lines.length} 行</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {headerRight}
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(code);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] opacity-80 hover:bg-black/5 hover:opacity-100"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
            {copied ? '已复制' : '复制'}
          </button>
        </div>
      </div>
      <div
        className={`flex overflow-auto bg-[#fcfdff] font-mono text-[11.5px] leading-5 text-slate-800 ${
          fillHeight ? 'min-h-0 flex-1' : maxHeightClass
        }`}
      >
        <div
          aria-hidden="true"
          className="w-9 shrink-0 select-none border-r border-slate-200/60 bg-[#f6f8fb] py-2.5 pr-2 text-right text-[10.5px] text-slate-400 tabular-nums"
        >
          {lines.map((_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>
        <pre className="min-w-0 flex-1 whitespace-pre px-3 py-2.5 text-slate-800">{code}</pre>
      </div>
    </div>
  );
}
