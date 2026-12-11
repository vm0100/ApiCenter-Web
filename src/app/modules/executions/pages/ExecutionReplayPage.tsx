import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, ChevronDown, ChevronUp, RotateCcw, Workflow } from 'lucide-react';
import { apiRequest } from '@/app/core/http/client';
import { FlowCanvas } from '@/app/modules/flows/components/canvas/FlowCanvas';
import { FlowDebugDialog } from '@/app/modules/flows/components/dialogs/FlowDebugDialog';
import { LightCodeBlock } from '@/app/shared/components/editor/LightCodeEditor';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { LeftResizeHandle, useResizablePanelWidth } from '@/app/shared/components/ui/resize-handle';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { Separator } from '@/app/shared/components/ui/separator';
import {
  findFirstFailureFocus,
  indexRecordsByScope,
  projectReplayNodes,
} from '@/app/shared/lib/flowUtils';
import type { FlowDebugPayload } from '@/app/shared/lib/debugParams';
import { toast } from '@/app/shared/lib/toast';
import type {
  ExecutionDetailDto,
  ExecutionNodeRecordDto,
  ProjectedNodeState,
} from '@/app/shared/types/apicenter';

export function ExecutionReplayPage() {
  const { executionId } = useParams<{ executionId: string }>();
  const navigate = useNavigate();

  const [detail, setDetail] = useState<ExecutionDetailDto | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeIterations, setActiveIterations] = useState<Record<string, number>>({});
  const [selectedAttemptIdx, setSelectedAttemptIdx] = useState(0);
  const [timelineExpanded, setTimelineExpanded] = useState(true);
  const [retryOpen, setRetryOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const {
    width: inspectorWidth,
    dragging: inspectorDragging,
    handleResizeStart: startResizeInspector,
    stepWidth: stepInspectorWidth,
  } = useResizablePanelWidth({
    initialWidth: 440,
    minWidth: 380,
    maxWidth: 1020,
    viewportMargin: 280,
  });

  useEffect(() => {
    if (!executionId) return;
    let active = true;
    apiRequest<ExecutionDetailDto>(`/executions/${executionId}`)
      .then((d) => {
        if (!active) return;
        setDetail(d);
        const failure = findFirstFailureFocus(d.nodes);
        if (failure) {
          setSelectedNodeId(failure.nodeId);
          setActiveIterations(failure.iterations);
        } else {
          setSelectedNodeId(d.flowDsl.trigger.id);
        }
      })
      .catch((e) => {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, [executionId]);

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

  if (!detail) {
    return (
      <div className="flex h-screen items-center justify-center bg-background text-xs text-muted-foreground">
        正在加载执行回放轨迹...
      </div>
    );
  }

  const handleConfirmRetry = async (payload: FlowDebugPayload) => {
    if (!detail) return;
    setRetrying(true);
    try {
      const res = await apiRequest<{ executionId: string; traceId: string; status: string }>(
        `/flows/${detail.flowId}/debug`,
        {
          method: 'POST',
          body: {
            dsl: detail.flowDsl,
            input: payload,
          },
        },
      );
      setRetryOpen(false);
      navigate(`/executions/${res.executionId}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '重试执行失败');
    } finally {
      setRetrying(false);
    }
  };

  const totalMs = Math.max(1, detail.durationMs);

  return (
    <div className="flex h-screen w-full min-w-[1024px] flex-col overflow-hidden bg-background text-foreground">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border bg-card px-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => navigate('/executions')}
            className="text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回
          </Button>
          <Separator orientation="vertical" className="h-4" />
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="truncate text-sm font-semibold text-foreground">{detail.flowName}</span>
            <span className="font-mono text-muted-foreground">{detail.triggerSource}</span>
            <span className="text-border">·</span>
            <Badge
              variant={detail.status === 'succeeded' ? 'success' : 'destructive'}
              className="font-mono tabular-nums"
            >
              {detail.status} ({detail.durationMs}ms)
            </Badge>
            <span className="hidden font-mono text-[11px] text-muted-foreground md:inline">
              · traceId {detail.traceId.slice(0, 14)}...
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setRetryOpen(true)}>
            <RotateCcw className="h-3.5 w-3.5" />
            重试
          </Button>
          <Button size="sm" nativeButton={false} render={<Link to={`/flows/${detail.flowId}/editor`} />}>
            <Workflow className="h-3.5 w-3.5" />
            打开编排画布 ↗
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="min-w-0 flex-1 overflow-hidden">
          <FlowCanvas
            dsl={detail.flowDsl}
            selectedNodeId={selectedNodeId}
            zoom={1}
            readOnly
            projectedStates={projected}
            replayNodes={detail.nodes}
            activeIterations={activeIterations}
            onSelectNode={(nodeId) => {
              setSelectedNodeId(nodeId);
              setSelectedAttemptIdx(0);
            }}
            onChangeLoopIteration={(loopNodeId, iter) =>
              setActiveIterations((prev) => ({ ...prev, [loopNodeId]: iter }))
            }
          />
        </div>

        <aside
          style={{ width: `${inspectorWidth}px`, minWidth: '380px' }}
          className="relative flex shrink-0 flex-col border-l border-border bg-card"
        >
          <LeftResizeHandle
            onResizeStart={startResizeInspector}
            onStep={stepInspectorWidth}
            dragging={inspectorDragging}
            currentWidth={inspectorWidth}
            minWidth={380}
            maxWidth={1020}
          />
          <div className="shrink-0 border-b border-border bg-muted/30 px-4 py-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="truncate font-semibold text-foreground">
                {activeRec?.nodeName ?? selectedNodeId ?? '点击画布步骤查看详情'}
              </div>
              {selectedProj && selectedProj.allAttempts.length > 1 && (
                <SelectField
                  size="sm"
                  value={String(selectedAttemptIdx)}
                  onValueChange={(v) => setSelectedAttemptIdx(Number(v))}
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
                <span className="font-mono text-muted-foreground">耗时 {selectedProj.durationMs ?? '-'} ms</span>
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
      </div>

      <footer
        className={`flex shrink-0 flex-col border-t border-border bg-card transition-all ${
          timelineExpanded ? 'h-40' : 'h-9'
        }`}
      >
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-border/60 bg-muted/30 px-4 text-[11px] font-semibold text-muted-foreground">
          <button
            type="button"
            onClick={() => setTimelineExpanded((e) => !e)}
            className="inline-flex items-center gap-1.5 text-foreground hover:text-primary"
          >
            {timelineExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            <span>瀑布执行时间轴 ({detail.nodes.length} 条记录)</span>
          </button>
          <span className="font-mono tabular-nums">0ms ──────── {detail.durationMs}ms</span>
        </div>
        {timelineExpanded && (
          <ScrollArea className="min-h-0 flex-1">
            <div className="space-y-1 px-4 py-2">
              {detail.nodes.map((rec) => {
                const widthPct = Math.max(2, Math.min(100, (rec.durationMs / totalMs) * 100));
                const selected = rec.nodeId === selectedNodeId;
                return (
                  <div
                    key={rec.seqNo}
                    onClick={() => {
                      setSelectedNodeId(rec.nodeId);
                      const iterRe = /\/([^/[]+)\[(\d+)\]/g;
                      const nextIters: Record<string, number> = {};
                      let m: RegExpExecArray | null;
                      while ((m = iterRe.exec(rec.scopePath)) !== null) {
                        nextIters[m[1]] = Number(m[2]);
                      }
                      if (Object.keys(nextIters).length > 0) setActiveIterations(nextIters);
                    }}
                    className={`flex cursor-pointer items-center gap-3 rounded px-2 py-1 ${
                      selected ? 'bg-primary/10' : 'hover:bg-muted/50'
                    }`}
                  >
                    <span className="w-44 shrink-0 truncate font-mono text-[11px] text-foreground">
                      {rec.seqNo}. {rec.nodeName}
                    </span>
                    <div className="relative h-3 flex-1 rounded bg-muted">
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
                    <span className="w-16 shrink-0 text-right font-mono text-[11px] text-muted-foreground tabular-nums">
                      {rec.durationMs}ms
                    </span>
                  </div>
                );
              })}
            </div>
          </ScrollArea>
        )}
      </footer>

      <FlowDebugDialog
        open={retryOpen}
        onOpenChange={setRetryOpen}
        trigger={detail.flowDsl.trigger}
        initialEntryInput={detail.entryInput}
        mode="retry"
        running={retrying}
        onConfirm={handleConfirmRetry}
      />
    </div>
  );
}
