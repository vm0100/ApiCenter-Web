import { Crosshair, Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/app/shared/components/ui/button';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { Separator } from '@/app/shared/components/ui/separator';
import type { FlowNodeType } from '@/app/shared/types/apicenter';

export interface FlatFlowNode {
  id: string;
  name: string;
  type: FlowNodeType;
}

export interface FlowCanvasZoomBarProps {
  zoom: number;
  pendingTrigger: boolean;
  selectedNodeId: string | null;
  flatNodes: FlatFlowNode[];
  locatorOpen: boolean;
  onZoomChange: (zoom: number) => void;
  onToggleLocator: () => void;
  onJumpToNode: (nodeId: string) => void;
}

export function FlowCanvasZoomBar({
  zoom,
  pendingTrigger,
  selectedNodeId,
  flatNodes,
  locatorOpen,
  onZoomChange,
  onToggleLocator,
  onJumpToNode,
}: FlowCanvasZoomBarProps) {
  return (
    <div className="pointer-events-auto absolute bottom-3.5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-border bg-card/95 px-1.5 py-1 text-xs shadow-sm backdrop-blur">
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        onClick={() => onZoomChange(zoom - 0.15)}
        title="缩小"
      >
        <ZoomOut className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="xs"
        onClick={() => onZoomChange(1)}
        className="w-11 font-mono text-[11px] tabular-nums"
        title="重置 100%"
      >
        {Math.round(zoom * 100)}%
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        onClick={() => onZoomChange(zoom + 0.15)}
        title="放大"
      >
        <ZoomIn className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        onClick={() => onZoomChange(1)}
        title="适配 100%"
      >
        <Maximize className="h-3.5 w-3.5" />
      </Button>

      {!pendingTrigger && (
        <>
          <Separator orientation="vertical" className="mx-1 h-4" />
          <div className="relative">
            <Button
              type="button"
              variant={locatorOpen ? 'secondary' : 'ghost'}
              size="xs"
              onClick={onToggleLocator}
              className={locatorOpen ? 'bg-primary/10 text-primary' : ''}
            >
              <Crosshair className="h-3.5 w-3.5" />
              定位 ({flatNodes.length})
            </Button>
            {locatorOpen && (
              <div className="absolute right-0 bottom-full mb-2 w-60 rounded-lg border border-border bg-popover p-1.5 shadow-lg">
                <ScrollArea className="max-h-56">
                  <div className="space-y-0.5">
                    {flatNodes.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => onJumpToNode(n.id)}
                        className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs transition-colors hover:bg-primary/5 ${
                          selectedNodeId === n.id
                            ? 'bg-primary/10 font-semibold text-primary'
                            : 'text-foreground'
                        }`}
                      >
                        <span className="truncate">{n.name}</span>
                        <span className="ml-2 shrink-0 font-mono text-[10px] text-muted-foreground">
                          {n.id}
                        </span>
                      </button>
                    ))}
                  </div>
                </ScrollArea>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
