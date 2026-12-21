import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, RotateCcw, Workflow } from 'lucide-react';
import { getExecution } from '@/app/modules/executions/api';
import {
  ReplayNodeInspector,
  ReplayWaterfallFooter,
  useReplayProjection,
} from '@/app/modules/executions/components/ExecutionReplayPanels';
import { debugFlow } from '@/app/modules/flows/api';
import { FlowCanvas } from '@/app/modules/flows/components/canvas/FlowCanvas';
import { FlowDebugDialog } from '@/app/modules/flows/components/dialogs/FlowDebugDialog';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Separator } from '@/app/shared/components/ui/separator';
import { findFirstFailureFocus } from '@/app/shared/lib/flowUtils';
import type { FlowDebugPayload } from '@/app/shared/lib/debugParams';
import { toast } from '@/app/shared/lib/toast';
import type { ExecutionDetailDto } from '@/app/shared/types/apicenter';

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

  useEffect(() => {
    if (!executionId) return;
    let active = true;
    getExecution(executionId)
      .then((d) => {
        if (!active) return;
        setDetail(d);
        setSelectedAttemptIdx(0);
        const failure = findFirstFailureFocus(d.nodes);
        if (failure) {
          setSelectedNodeId(failure.nodeId);
          setActiveIterations(failure.iterations);
        } else {
          setSelectedNodeId(d.flowDsl?.trigger?.name ?? null);
          setActiveIterations({});
        }
      })
      .catch((e) => {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, [executionId]);

  const { projected, selectedProj, activeRec } = useReplayProjection(
    detail,
    selectedNodeId,
    activeIterations,
    selectedAttemptIdx,
  );

  if (!detail) {
    return (
      <div className="flex h-screen items-center justify-center bg-background text-xs text-muted-foreground">
        正在加载执行回放轨迹...
      </div>
    );
  }

  const handleConfirmRetry = async (payload: FlowDebugPayload) => {
    if (!detail || !detail.flowDsl) return;
    setRetrying(true);
    try {
      const { scheduledTime, ...debugInput } = payload;
      const res = await debugFlow(detail.flowId, {
        draftDsl: detail.flowDsl,
        ...(scheduledTime ? { triggerTime: scheduledTime } : {}),
        input: debugInput,
      });
      setRetryOpen(false);
      navigate(`/executions/${res.executionId}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '重试执行失败');
    } finally {
      setRetrying(false);
    }
  };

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
          {detail.flowDsl ? (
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
          ) : null}
        </div>

        <ReplayNodeInspector
          selectedNodeId={selectedNodeId}
          selectedProj={selectedProj}
          activeRec={activeRec}
          selectedAttemptIdx={selectedAttemptIdx}
          onSelectAttempt={setSelectedAttemptIdx}
          emptyTitle="点击画布步骤查看详情"
          initialWidth={440}
          maxWidth={1020}
          viewportMargin={280}
        />
      </div>

      <ReplayWaterfallFooter
        nodes={detail.nodes}
        durationMs={detail.durationMs}
        selectedNodeId={selectedNodeId}
        expanded={timelineExpanded}
        onToggleExpanded={() => setTimelineExpanded((e) => !e)}
        onSelectRecord={(nodeId, nextIters) => {
          setSelectedNodeId(nodeId);
          setSelectedAttemptIdx(0);
          if (Object.keys(nextIters).length > 0) setActiveIterations(nextIters);
        }}
        title={`瀑布执行时间轴 (${detail.nodes.length} 条记录)`}
      />

      {detail.flowDsl && (
        <FlowDebugDialog
          open={retryOpen}
          onOpenChange={setRetryOpen}
          trigger={detail.flowDsl.trigger}
          initialEntryInput={detail.entryInput}
          mode="retry"
          running={retrying}
          onConfirm={handleConfirmRetry}
        />
      )}
    </div>
  );
}
