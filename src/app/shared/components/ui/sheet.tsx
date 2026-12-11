import * as React from 'react';
import { Dialog as SheetPrimitive } from '@base-ui/react/dialog';
import { XIcon } from 'lucide-react';
import { Button } from '@/app/shared/components/ui/button';
import { LeftResizeHandle, useResizablePanelWidth } from '@/app/shared/components/ui/resize-handle';
import { cn } from '@/app/shared/lib/utils';

function Sheet({ ...props }: SheetPrimitive.Root.Props) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />;
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetPortal({ ...props }: SheetPrimitive.Portal.Props) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />;
}

function SheetOverlay({ className, ...props }: SheetPrimitive.Backdrop.Props) {
  return (
    <SheetPrimitive.Backdrop
      data-slot="sheet-overlay"
      className={cn(
        'fixed inset-0 z-50 bg-foreground/20 backdrop-blur-[1px] transition-opacity duration-150 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0',
        className,
      )}
      {...props}
    />
  );
}

const SHEET_SIDE_DEFAULT_WIDTHS = {
  sm: 400,
  md: 480,
  lg: 660,
  xl: 780,
  '2xl': 880,
} as const;

const SHEET_SIDE_MIN_WIDTHS = {
  sm: 360,
  md: 420,
  lg: 520,
  xl: 580,
  '2xl': 640,
} as const;

const SHEET_LEFT_SIZE_CLASSES = {
  sm: 'w-full sm:w-[400px]',
  md: 'w-full sm:w-[480px]',
  lg: 'w-full sm:w-[660px]',
  xl: 'w-full sm:w-[780px]',
  '2xl': 'w-full sm:w-[880px]',
} as const;

function SheetContent({
  className,
  children,
  side = 'right',
  size = 'md',
  showCloseButton = true,
  modalOverlay = true,
  resizable = true,
  minWidth,
  style,
  ...props
}: SheetPrimitive.Popup.Props & {
  side?: 'top' | 'right' | 'bottom' | 'left';
  size?: keyof typeof SHEET_SIDE_DEFAULT_WIDTHS;
  showCloseButton?: boolean;
  modalOverlay?: boolean;
  resizable?: boolean;
  minWidth?: number;
}) {
  const isRightResizable = side === 'right' && resizable;
  const resolvedMinWidth = minWidth ?? SHEET_SIDE_MIN_WIDTHS[size];
  const resolvedMaxWidth = 1360;
  const { width, dragging, handleResizeStart, stepWidth } = useResizablePanelWidth({
    initialWidth: Math.max(resolvedMinWidth, SHEET_SIDE_DEFAULT_WIDTHS[size]),
    minWidth: resolvedMinWidth,
    maxWidth: resolvedMaxWidth,
    viewportMargin: 48,
  });

  const mergedStyle: SheetPrimitive.Popup.Props['style'] = isRightResizable
    ? typeof style === 'function'
      ? (state) => ({
          width: `${width}px`,
          minWidth: `${resolvedMinWidth}px`,
          maxWidth: '100vw',
          ...style(state),
        })
      : {
          width: `${width}px`,
          minWidth: `${resolvedMinWidth}px`,
          maxWidth: '100vw',
          ...style,
        }
    : style;

  return (
    <SheetPortal>
      {modalOverlay && <SheetOverlay />}
      <SheetPrimitive.Popup
        data-slot="sheet-content"
        data-side={side}
        style={mergedStyle}
        className={cn(
          'fixed z-50 flex flex-col bg-card text-xs text-card-foreground shadow-xl outline-none data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:border-l data-[side=right]:border-border data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:border-r data-[side=left]:border-border data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-[side=top]:border-border data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=bottom]:border-border data-open:animate-in data-open:fade-in-0 data-[side=right]:data-open:slide-in-from-right data-[side=left]:data-open:slide-in-from-left data-[side=top]:data-open:slide-in-from-top data-[side=bottom]:data-open:slide-in-from-bottom data-closed:animate-out data-closed:fade-out-0 data-[side=right]:data-closed:slide-out-to-right data-[side=left]:data-closed:slide-out-to-left data-[side=top]:data-closed:slide-out-to-top data-[side=bottom]:data-closed:slide-out-to-bottom',
          dragging ? 'transition-none' : 'transition duration-200 ease-in-out',
          side === 'left' && SHEET_LEFT_SIZE_CLASSES[size],
          side === 'right' && !resizable && SHEET_LEFT_SIZE_CLASSES[size],
          className,
        )}
        {...props}
      >
        {isRightResizable && (
          <LeftResizeHandle
            onResizeStart={handleResizeStart}
            onStep={stepWidth}
            dragging={dragging}
            currentWidth={width}
            minWidth={resolvedMinWidth}
            maxWidth={resolvedMaxWidth}
          />
        )}
        {children}
        {showCloseButton && (
          <SheetPrimitive.Close
            data-slot="sheet-close"
            render={
              <Button
                variant="ghost"
                className="absolute top-3 right-3 text-muted-foreground hover:text-foreground"
                size="icon-sm"
              />
            }
          >
            <XIcon />
            <span className="sr-only">关闭</span>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Popup>
    </SheetPortal>
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-header"
      className={cn('flex flex-col gap-1 border-b border-border px-4 py-3', className)}
      {...props}
    />
  );
}

function SheetFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn(
        'mt-auto flex flex-col gap-2 border-t border-border bg-muted/40 px-4 py-3 sm:flex-row sm:justify-end',
        className,
      )}
      {...props}
    />
  );
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn('text-sm font-semibold text-foreground', className)}
      {...props}
    />
  );
}

function SheetDescription({ className, ...props }: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn('text-xs text-muted-foreground', className)}
      {...props}
    />
  );
}

export {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
};
