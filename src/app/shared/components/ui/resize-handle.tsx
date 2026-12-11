import * as React from 'react';
import { cn } from '@/app/shared/lib/utils';

interface UseResizablePanelWidthOptions {
  initialWidth: number;
  minWidth?: number;
  maxWidth?: number;
  viewportMargin?: number;
  storageKey?: string;
}

function clampPanelWidth(
  value: number,
  minWidth: number,
  maxWidth: number,
  viewportMargin: number,
): number {
  const viewportLimit =
    typeof window !== 'undefined' ? Math.max(minWidth, window.innerWidth - viewportMargin) : maxWidth;
  const upper = Math.max(minWidth, Math.min(maxWidth, viewportLimit));
  return Math.max(minWidth, Math.min(upper, Math.round(value)));
}

export function useResizablePanelWidth({
  initialWidth,
  minWidth = 340,
  maxWidth = 1280,
  viewportMargin = 80,
  storageKey,
}: UseResizablePanelWidthOptions) {
  const [width, setWidth] = React.useState<number>(() => {
    if (storageKey) {
      try {
        const raw = localStorage.getItem(storageKey);
        const parsed = raw ? Number(raw) : NaN;
        if (Number.isFinite(parsed) && parsed > 0) {
          return clampPanelWidth(parsed, minWidth, maxWidth, viewportMargin);
        }
      } catch {
        // Ignore storage errors
      }
    }
    return clampPanelWidth(initialWidth, minWidth, maxWidth, viewportMargin);
  });

  const [dragging, setDragging] = React.useState(false);

  React.useEffect(() => {
    const onResize = () => {
      setWidth((prev) => clampPanelWidth(prev, minWidth, maxWidth, viewportMargin));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [minWidth, maxWidth, viewportMargin]);

  const persistWidth = React.useCallback(
    (next: number) => {
      if (!storageKey) return;
      try {
        localStorage.setItem(storageKey, String(next));
      } catch {
        // Ignore storage errors
      }
    },
    [storageKey],
  );

  const handleResizeStart = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startWidth = width;
      const prevCursor = document.body.style.cursor;
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      setDragging(true);

      let latestWidth = startWidth;
      const onMove = (moveEvent: PointerEvent) => {
        const delta = startX - moveEvent.clientX;
        latestWidth = clampPanelWidth(startWidth + delta, minWidth, maxWidth, viewportMargin);
        setWidth(latestWidth);
      };
      const onEnd = () => {
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        setDragging(false);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
        persistWidth(latestWidth);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
    },
    [width, minWidth, maxWidth, viewportMargin, persistWidth],
  );

  const stepWidth = React.useCallback(
    (deltaPx: number) => {
      setWidth((prev) => {
        const next = clampPanelWidth(prev + deltaPx, minWidth, maxWidth, viewportMargin);
        persistWidth(next);
        return next;
      });
    },
    [minWidth, maxWidth, viewportMargin, persistWidth],
  );

  return { width, dragging, handleResizeStart, stepWidth };
}

interface LeftResizeHandleProps {
  onResizeStart: (e: React.PointerEvent<HTMLDivElement>) => void;
  onStep?: (deltaPx: number) => void;
  dragging?: boolean;
  currentWidth?: number;
  minWidth?: number;
  maxWidth?: number;
  ariaLabel?: string;
  className?: string;
}

export function LeftResizeHandle({
  onResizeStart,
  onStep,
  dragging = false,
  currentWidth,
  minWidth,
  maxWidth,
  ariaLabel = '拖拽调整面板宽度',
  className,
}: LeftResizeHandleProps) {
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={ariaLabel}
      aria-valuenow={currentWidth}
      aria-valuemin={minWidth}
      aria-valuemax={maxWidth}
      title="左右拖拽调整面板宽度"
      data-slot="panel-resize-handle"
      onPointerDown={onResizeStart}
      onKeyDown={(e) => {
        if (!onStep) return;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onStep(24);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          onStep(-24);
        }
      }}
      className={cn(
        'group absolute inset-y-0 -left-1.5 z-40 flex w-3 cursor-col-resize items-center justify-center outline-none select-none touch-none',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 transition-colors',
          dragging ? 'bg-primary' : 'bg-transparent group-hover:bg-primary/45 group-focus-visible:bg-primary/60',
        )}
      />
      <span
        aria-hidden
        className={cn(
          'pointer-events-none relative flex h-11 w-2 flex-col items-center justify-center gap-0.5 rounded-full border bg-card shadow-xs transition-all',
          dragging
            ? 'h-14 border-primary bg-primary/10 shadow-sm'
            : 'border-border group-hover:h-14 group-hover:border-primary/60 group-hover:bg-primary/5 group-focus-visible:border-primary',
        )}
      >
        <span
          className={cn(
            'h-0.5 w-0.5 rounded-full transition-colors',
            dragging ? 'bg-primary' : 'bg-muted-foreground/60 group-hover:bg-primary',
          )}
        />
        <span
          className={cn(
            'h-0.5 w-0.5 rounded-full transition-colors',
            dragging ? 'bg-primary' : 'bg-muted-foreground/60 group-hover:bg-primary',
          )}
        />
        <span
          className={cn(
            'h-0.5 w-0.5 rounded-full transition-colors',
            dragging ? 'bg-primary' : 'bg-muted-foreground/60 group-hover:bg-primary',
          )}
        />
      </span>
    </div>
  );
}
