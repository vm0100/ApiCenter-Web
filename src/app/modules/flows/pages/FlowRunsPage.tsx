import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams } from 'react-router';
import { ExternalLink, Loader2, Pause, Play, Search, Workflow, XCircle } from 'lucide-react';
import { getExecution, listExecutions } from '@/app/modules/executions/api';
import {
  ReplayNodeInspector,
  ReplayWaterfallFooter,
  useReplayProjection,
} from '@/app/modules/executions/components/ExecutionReplayPanels';
import { cancelCronExecution, pauseCronJob, resumeCronJob, triggerCronJob } from '../api';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { findFirstFailureFocus } from '@/app/shared/lib/flowUtils';
import { toast } from '@/app/shared/lib/toast';
import type { ExecutionDetailDto, ExecutionSummaryDto } from '@/app/shared/types/apicenter';
import { FlowCanvas } from '../components/canvas/FlowCanvas';
import { useFlowWorkspaceContext } from '../components/workspace/FlowWorkspaceLayout';

const RUN_STATUS_OPTIONS = [
  { value: '', label: '全部' },
  { value: 'succeeded', label: '成功' },
  { value: 'failed', label: '失败' },
  { value: 'timed_out', label: '超时' },
];

function statusMeta(status: ExecutionSummaryDto['status']): {
  label: string;
  dotClass: string;
  badgeVariant: 'success' | 'destructive' | 'warning' | 'info' | 'secondary';
} {
  switch (status) {
    case 'succeeded':
      return { label: '成功', dotClass: 'bg-emerald-500', badgeVariant: 'success' };
    case 'failed':
      return { label: '失败', dotClass: 'bg-destructive', badgeVariant: 'destructive' };
    case 'timed_out':
      return { label: '超时', dotClass: 'bg-amber-500', badgeVariant: 'warning' };
    case 'running':
      return { label: '运行中', dotClass: 'bg-primary', badgeVariant: 'info' };
    case 'queued':
      return { label: '排队中', dotClass: 'bg-amber-500', badgeVariant: 'secondary' };
    case 'cancelled':
      return { label: '已取消', dotClass: 'bg-muted-foreground', badgeVariant: 'secondary' };
    default:
      return { label: '已跳过', dotClass: 'bg-muted-foreground', badgeVariant: 'secondary' };
  }
}

export function FlowRunsPage() {
  const { id } = useParams<{ id: string }>();
  const workspace = useFlowWorkspaceContext()!;

  const [runs, setRuns] = useState<ExecutionSummaryDto[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(true);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ExecutionDetailDto | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [triggering, setTriggering] = useState(false);
  const [togglingCron, setTogglingCron] = useState(false);
  const [cancellingExecution, setCancellingExecution] = useState(false);

  const [statusFilter, setStatusFilter] = useState<string>('');
  const [searchText, setSearchText] = useState('');
  const [timelineExpanded, setTimelineExpanded] = useState(true);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeIterations, setActiveIterations] = useState<Record<string, number>>({});
  const [selectedAttemptIdx, setSelectedAttemptIdx] = useState(0);

  const loadRuns = useCallback(
    async (
      preferredRunId?: string | null,
      status = statusFilter,
      kw = searchText,
      isActive: () => boolean = () => true,
    ) => {
      if (!id) return;
      setLoadingRuns(true);
      try {
        const execRes = await listExecutions({
          flowId: id,
          pageSize: 100,
          status: status || undefined,
          keyword: kw.trim() || undefined,
        });
        if (!isActive()) return;
        setRuns(execRes.items);
        setSelectedRunId((prevSelected) =>
          preferredRunId && execRes.items.some((r) => r.executionId === preferredRunId)
            ? preferredRunId
            : prevSelected && execRes.items.some((r) => r.executionId === prevSelected)
              ? prevSelected
              : execRes.items[0]?.executionId ?? null,
        );
      } catch (e) {
        if (isActive()) toast.error(e instanceof Error ? e.message : String(e));
      } finally {
        if (isActive()) setLoadingRuns(false);
      }
    },
    [id, statusFilter, searchText],
  );

  useEffect(() => {
    setRuns([]);
    setSelectedRunId(null);
    setDetail(null);
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    const delay = searchText ? 150 : 0;
    const timer = setTimeout(() => {
      void loadRuns(null, statusFilter, searchText, () => active);
    }, delay);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, statusFilter, searchText, loadRuns]);

  useEffect(() => {
    if (!selectedRunId) {
      setDetail(null);
      return;
    }
    let active = true;
    setLoadingDetail(true);
    getExecution(selectedRunId)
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
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [selectedRunId]);

  const handleManualTrigger = async () => {
    if (!id) return;
    setTriggering(true);
    try {
      const res = await triggerCronJob(id);
      await loadRuns(res.executionId ?? null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setTriggering(false);
    }
  };

  const handleToggleCron = async () => {
    if (!id || !workspace.flow) return;
    setTogglingCron(true);
    try {
      if (workspace.flow.cronEnabled) {
        await pauseCronJob(id);
        toast.success('定时调度已暂停');
      } else {
        await resumeCronJob(id);
        toast.success('定时调度已恢复');
      }
      await workspace.refreshFlow();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setTogglingCron(false);
    }
  };

  const handleCancelExecution = async () => {
    if (!id || !detail) return;
    setCancellingExecution(true);
    try {
      await cancelCronExecution(id, detail.executionId);
      const nextDetail = await getExecution(detail.executionId);
      setDetail(nextDetail);
      await loadRuns(detail.executionId);
      toast.success('执行已取消');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setCancellingExecution(false);
    }
  };

  const { projected, selectedProj, activeRec } = useReplayProjection(
    detail,
    selectedNodeId,
    activeIterations,
    selectedAttemptIdx,
  );

  const isCronFlow = workspace.triggerType === 'cron';

  return (
    <>
      {workspace.actionsPortalEl && isCronFlow
        ? createPortal(
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={togglingCron || !workspace.flow}
                onClick={handleToggleCron}
              >
                {workspace.flow?.cronEnabled ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                {togglingCron
                  ? '处理中...'
                  : workspace.flow?.cronEnabled
                    ? '暂停调度'
                    : '恢复调度'}
              </Button>
              <Button type="button" size="sm" disabled={triggering} onClick={handleManualTrigger}>
                <Play className="h-3.5 w-3.5" />
                {triggering ? '触发中...' : '立即触发'}
              </Button>
            </>,
            workspace.actionsPortalEl,
          )
        : null}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="flex w-[320px] shrink-0 flex-col border-r border-border bg-card">
          <div className="space-y-2 border-b border-border bg-muted/30 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground">执行历史</span>
              <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                {loadingRuns && runs.length === 0 ? '加载中...' : `共 ${runs.length} 条`}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  size="sm"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="搜索 traceId..."
                  className="pl-8"
                />
              </div>
              <SelectField
                size="sm"
                value={statusFilter}
                onValueChange={setStatusFilter}
                options={RUN_STATUS_OPTIONS}
                ariaLabel="按执行状态筛选"
                className="w-20 shrink-0"
              />
            </div>
          </div>

          <ScrollArea className="min-h-0 flex-1">
            <div className="divide-y divide-border/60">
              {loadingRuns && runs.length === 0 ? (
                <div className="flex items-center justify-center gap-1.5 px-4 py-12 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>正在加载执行记录...</span>
                </div>
              ) : runs.length === 0 ? (
                <div className="px-4 py-12 text-center text-xs text-muted-foreground">
                  {statusFilter || searchText.trim() ? '无匹配的运行记录' : '该编排尚无执行轨迹'}
                </div>
              ) : (
                runs.map((run) => {
                  const meta = statusMeta(run.status);
                  const selected = run.executionId === selectedRunId;
                  return (
                    <button
                      key={run.executionId}
                      type="button"
                      onClick={() => setSelectedRunId(run.executionId)}
                      className={`w-full px-3.5 py-3 text-left transition-colors ${
                        selected ? 'bg-primary/8' : 'bg-card hover:bg-muted/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <Badge variant={meta.badgeVariant} className="gap-1.5">
                          <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                          {meta.label}
                        </Badge>
                        <span className="font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
                          {run.durationMs}ms
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[11px] text-muted-foreground">
                        <span className="truncate">{run.triggerSource}</span>
                        <span className="shrink-0 text-[10.5px] text-muted-foreground/80 tabular-nums">
                          {new Date(run.startedAt).toLocaleString('zh-CN', {
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                            hour12: false,
                          })}
                        </span>
                      </div>
                      <div className="mt-1 truncate font-mono text-[10.5px] text-muted-foreground/80">
                        {run.traceId}
                      </div>
                      {run.errorSummary && (
                        <div className="mt-1.5 truncate text-[11px] text-destructive">
                          {run.errorSummary.code}: {run.errorSummary.message}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </ScrollArea>
        </aside>

        {loadingRuns && !detail ? (
          <div className="flex flex-1 items-center justify-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>正在加载运行轨迹...</span>
          </div>
        ) : !selectedRunId || (!detail && !loadingDetail) ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground">
              <Workflow className="h-5 w-5" />
            </div>
            <div className="text-sm font-semibold text-foreground">暂无可回放的执行轨迹</div>
            <p className="max-w-sm text-xs text-muted-foreground">
              发布并调用该编排后，每次执行的节点路径、耗时瀑布与入出参快照都会实时沉淀在此处。
            </p>
            <div className="mt-1 flex items-center gap-2">
              <Button size="sm" nativeButton={false} render={<Link to={`/flows/${id}/editor`} />}>
                <Workflow className="h-3.5 w-3.5" />
                返回编排画布
              </Button>
              {isCronFlow && (
                <Button type="button" variant="outline" size="sm" disabled={triggering} onClick={handleManualTrigger}>
                  <Play className="h-3.5 w-3.5" />
                  立即手动触发
                </Button>
              )}
            </div>
          </div>
        ) : loadingDetail || !detail ? (
          <div className="flex flex-1 items-center justify-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>正在加载执行详情...</span>
          </div>
        ) : (
          <>
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              <div className="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <Badge variant={statusMeta(detail.status).badgeVariant}>
                    {statusMeta(detail.status).label}
                  </Badge>
                  <span className="text-border">·</span>
                  <span className="font-mono text-muted-foreground tabular-nums">{detail.durationMs}ms</span>
                  <span className="text-border">·</span>
                  <span className="truncate font-mono text-[11px] text-muted-foreground/80">
                    traceId: {detail.traceId}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {isCronFlow && (detail.status === 'running' || detail.status === 'queued') && (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={cancellingExecution}
                      onClick={handleCancelExecution}
                    >
                      <XCircle className="h-3 w-3" />
                      {cancellingExecution ? '取消中...' : '取消执行'}
                    </Button>
                  )}
                  <Link
                    to={`/executions/${detail.executionId}`}
                    className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium whitespace-nowrap text-primary hover:underline"
                  >
                    独立回放页
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-hidden">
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
                title={`执行瀑布 (${detail.nodes.length} 步)`}
                compact
              />
            </div>

            <ReplayNodeInspector
              selectedNodeId={selectedNodeId}
              selectedProj={selectedProj}
              activeRec={activeRec}
              selectedAttemptIdx={selectedAttemptIdx}
              onSelectAttempt={setSelectedAttemptIdx}
              emptyTitle="点击左侧步骤查看详情"
              initialWidth={420}
              maxWidth={960}
              viewportMargin={420}
            />
          </>
        )}
      </div>
    </>
  );
}
