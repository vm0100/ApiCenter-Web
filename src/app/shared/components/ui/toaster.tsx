import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { subscribeToasts, toast, type ToastItem, type ToastTone } from '@/app/shared/lib/toast';
import { cn } from '@/app/shared/lib/utils';

const TONE_META: Record<ToastTone, { Icon: typeof Info; iconClass: string; borderClass: string }> = {
  success: {
    Icon: CheckCircle2,
    iconClass: 'text-emerald-600',
    borderClass: 'border-emerald-200/90',
  },
  error: {
    Icon: XCircle,
    iconClass: 'text-destructive',
    borderClass: 'border-destructive/30',
  },
  warning: {
    Icon: AlertTriangle,
    iconClass: 'text-amber-600',
    borderClass: 'border-amber-200/90',
  },
  info: {
    Icon: Info,
    iconClass: 'text-primary',
    borderClass: 'border-border',
  },
};

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => subscribeToasts(setItems), []);

  if (items.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="消息提示"
      className="pointer-events-none fixed top-3 left-1/2 z-[120] flex w-full max-w-md -translate-x-1/2 flex-col items-center gap-2 px-4"
    >
      {items.map((item) => {
        const { Icon, iconClass, borderClass } = TONE_META[item.tone];
        return (
          <div
            key={item.id}
            role={item.tone === 'error' ? 'alert' : 'status'}
            className={cn(
              'pointer-events-auto flex max-w-full items-center gap-2 rounded-lg border bg-card px-3.5 py-2 text-xs text-foreground shadow-lg ring-1 ring-black/5 animate-in fade-in-0 slide-in-from-top-2 duration-150',
              borderClass,
            )}
          >
            <Icon className={cn('h-4 w-4 shrink-0', iconClass)} />
            <span className="min-w-0 break-words leading-5">{item.message}</span>
            <button
              type="button"
              onClick={() => toast.dismiss(item.id)}
              className="ml-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="关闭提示"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
