import { useMemo } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { LightCodeBlock } from '@/app/shared/components/editor/LightCodeEditor';
import { LeftResizeHandle, useResizablePanelWidth } from '@/app/shared/components/ui/resize-handle';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { SelectField } from '@/app/shared/components/ui/select-field';
import {
  extractScopeIterations,
  indexRecordsByScope,
  projectReplayNodes,
} from '@/app/shared/lib/flowUtils';
import type {
  ExecutionDetailDto,
  ExecutionNodeRecordDto,
  ProjectedNodeState,
} from '@/app/shared/types/apicenter';

export function useReplayProjection(
  detail: ExecutionDetailDto | null,
  selectedNodeId: string | null,
  activeIterations: Record<string, number>,
  selectedAttemptIdx: number,
) {
  const recordIndex = useMemo(
    () => (detail ? indexRecordsByScope(detail.nodes) : new Map<string, ExecutionNodeRecordDto[]>()),
    [detail],
  );

  const projected = useMemo(
    () =>
      detail
        ? projectReplayNodes(detail, recordIndex, activeIterations)
        : new Map<string, ProjectedNodeState>(),
    [detail, recordIndex, activeIterations],
  );

  const selectedProj = selectedNodeId ? projected.get(selectedNodeId) ?? null : null;
  const activeRec =
    selectedProj && selectedProj.allAttempts.length > 0
      ? selectedProj.allAttempts[Math.min(selectedAttemptIdx, selectedProj.allAttempts.length - 1)]
      : null;

  return { projected, selectedProj, activeRec };
}

interface ReplayNodeInspectorProps {
  selectedNodeId: string | null;
  selectedProj: ProjectedNodeState | null;
  activeRec: ExecutionNodeRecordDto | null;
  selectedAttemptIdx: number;
  onSelectAttempt: (idx: number) => void;
  emptyTitle: string;
  initialWidth: number;
  minWidth?: number;
  maxWidth: number;
  viewportMargin: number;
}

export function ReplayNodeInspector({
  selectedNodeId,
  selectedProj,
  activeRec,
  selectedAttemptIdx,
  onSelectAttempt,
  emptyTitle,
  initialWidth,
  minWidth = 380,
  maxWidth,
  viewportMargin,
}: ReplayNodeInspectorProps) {
  const { width, dragging, handleResizeStart, stepWidth } = useResizablePanelWidth({
    initialWidth,
    minWidth,
    maxWidth,
    viewportMargin,
  });

  return (
    <aside
      style={{ width: `${width}px`, minWidth: `${minWidth}px` }}
      className="relative flex shrink-0 flex-col border-l border-border bg-card"
    >
      <LeftResizeHandle
        onResizeStart={handleResizeStart}
        onStep={stepWidth}
        dragging={dragging}
        currentWidth={width}
        minWidth={minWidth}
        maxWidth={maxWidth}
      />
      <div className="shrink-0 border-b border-border bg-muted/30 px-4 py-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="truncate font-semibold text-foreground">
            {activeRec?.nodeName ?? selectedNodeId ?? emptyTitle}
          </div>
          {selectedProj && selectedProj.allAttempts.length > 1 && (
            <SelectField
              size="sm"
              value={String(selectedAttemptIdx)}
              onValueChange={(v) => onSelectAttempt(Number(v))}
              options={selectedProj.allAttempts.map((a, idx) => ({
                value: String(idx),
                label: `第 ${a.attempt} 次尝试`,
              }))}
              className="w-28 shrink-0"
            />
          )}
        </div>
        {selectedProj && (
          <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums">
            <span
              className={`inline-flex items-center gap-1.5 font-medium ${
                selectedProj.status === 'failed'
                  ? 'text-destructive'
                  : selectedProj.status === 'succeeded'
                    ? 'text-emerald-600'
                    : 'text-muted-foreground'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  selectedProj.status === 'failed'
                    ? 'bg-destructive'
                    : selectedProj.status === 'succeeded'
                      ? 'bg-emerald-500'
                      : 'bg-muted-foreground'
                }`}
              />
              {selectedProj.status === 'succeeded'
                ? '执行成功'
                : selectedProj.status === 'failed'
                  ? '执行失败'
                  : selectedProj.status === 'skipped'
                    ? '已跳过'
                    : selectedProj.status}
            </span>
            <span className="font-mono text-muted-foreground">
              耗时 {selectedProj.durationMs ?? '-'} ms
            </span>
          </div>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3.5 text-xs">
        {!activeRec ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground">
            该步骤在本次执行中未触发或已跳过
          </div>
        ) : (
          <>
            {activeRec.error && (
              <div className="flex min-h-0 flex-1 flex-col">
                <LightCodeBlock
                  title="错误信息"
                  tone="error"
                  language="JSON"
                  code={JSON.stringify(activeRec.error, null, 2)}
                  fillHeight
                />
              </div>
            )}
            <div className="flex min-h-0 flex-1 flex-col">
              <LightCodeBlock
                title="步骤入参"
                language="JSON"
                code={JSON.stringify(activeRec.input ?? null, null, 2)}
                fillHeight
              />
            </div>
            <div className="flex min-h-0 flex-1 flex-col">
              <LightCodeBlock
                title="步骤出参"
                tone={activeRec.status === 'failed' ? 'error' : 'neutral'}
                language="JSON"
                code={JSON.stringify(activeRec.output ?? null, null, 2)}
                fillHeight
              />
            </div>
          </>
        )}
      </div>
    </aside>
  );
}

interface ReplayWaterfallFooterProps {
  nodes: ExecutionNodeRecordDto[];
  durationMs: number;
  selectedNodeId: string | null;
  expanded: boolean;
  onToggleExpanded: () => void;
  onSelectRecord: (nodeId: string, iterations: Record<string, number>) => void;
  title: string;
  compact?: boolean;
}

export function ReplayWaterfallFooter({
  nodes,
  durationMs,
  selectedNodeId,
  expanded,
  onToggleExpanded,
  onSelectRecord,
  title,
  compact = false,
}: ReplayWaterfallFooterProps) {
  const totalMs = Math.max(1, durationMs);

  return (
    <footer
      className={`flex shrink-0 flex-col border-t border-border bg-card transition-all ${
        expanded ? (compact ? 'h-36' : 'h-40') : 'h-9'
      }`}
    >
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-border/60 bg-muted/30 px-4 text-[11px] font-semibold text-muted-foreground">
        <button
          type="button"
          onClick={onToggleExpanded}
          className="inline-flex items-center gap-1.5 text-foreground hover:text-primary"
        >
          {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          <span>{title}</span>
        </button>
        <span className="font-mono tabular-nums">0ms ──────── {durationMs}ms</span>
      </div>
      {expanded && (
        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-1 px-4 py-2">
            {nodes.map((rec) => {
              const widthPct = Math.max(2, Math.min(100, (rec.durationMs / totalMs) * 100));
              const selected = rec.nodeId === selectedNodeId;
              return (
                <div
                  key={rec.seqNo}
                  onClick={() => onSelectRecord(rec.nodeId, extractScopeIterations(rec.scopePath))}
                  className={`flex cursor-pointer items-center gap-3 rounded px-2 py-1 ${
                    selected ? 'bg-primary/10' : 'hover:bg-muted/50'
                  }`}
                >
                  <span
                    className={`${compact ? 'w-40' : 'w-44'} shrink-0 truncate font-mono text-[11px] text-foreground`}
                  >
                    {rec.seqNo}. {rec.nodeName}
                  </span>
                  <div className={`relative ${compact ? 'h-2.5' : 'h-3'} flex-1 rounded bg-muted`}>
                    <div
                      className={`h-full rounded ${
                        rec.status === 'failed'
                          ? 'bg-destructive'
                          : rec.status === 'degraded'
                            ? 'bg-amber-500'
                            : 'bg-primary'
                      }`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span
                    className={`${compact ? 'w-14' : 'w-16'} shrink-0 text-right font-mono text-[11px] text-muted-foreground tabular-nums`}
                  >
                    {rec.durationMs}ms
                  </span>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      )}
    </footer>
  );
}
