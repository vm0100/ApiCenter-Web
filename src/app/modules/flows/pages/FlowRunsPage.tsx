import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Play,
  Search,
  Workflow,
} from 'lucide-react';
import { apiRequest } from '@/app/core/http/client';
import { LightCodeBlock } from '@/app/shared/components/editor/LightCodeEditor';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import { LeftResizeHandle, useResizablePanelWidth } from '@/app/shared/components/ui/resize-handle';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { SelectField } from '@/app/shared/components/ui/select-field';
import {
  findFirstFailureFocus,
  indexRecordsByScope,
  projectReplayNodes,
} from '@/app/shared/lib/flowUtils';
import { toast } from '@/app/shared/lib/toast';
import type {
  ExecutionDetailDto,
  ExecutionNodeRecordDto,
  ExecutionSummaryDto,
  FlowDetailDto,
  ProjectedNodeState,
} from '@/app/shared/types/apicenter';
import { FlowCanvas } from '../components/canvas/FlowCanvas';
import { FlowWorkspaceHeader } from '../components/header/FlowWorkspaceHeader';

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
    case 'cancelled':
      return { label: '已取消', dotClass: 'bg-muted-foreground', badgeVariant: 'secondary' };
    default:
      return { label: '已跳过', dotClass: 'bg-muted-foreground', badgeVariant: 'secondary' };
  }
}

export function FlowRunsPage() {
  const { id } = useParams<{ id: string }>();

  const [flow, setFlow] = useState<FlowDetailDto | null>(null);
  const [runs, setRuns] = useState<ExecutionSummaryDto[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ExecutionDetailDto | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [triggering, setTriggering] = useState(false);
  const {
    width: inspectorWidth,
    dragging: inspectorDragging,
    handleResizeStart: startResizeInspector,
    stepWidth: stepInspectorWidth,
  } = useResizablePanelWidth({
    initialWidth: 420,
    minWidth: 380,
    maxWidth: 960,
    viewportMargin: 420,
  });

  const [statusFilter, setStatusFilter] = useState<string>('');
  const [searchText, setSearchText] = useState('');
  const [timelineExpanded, setTimelineExpanded] = useState(true);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeIterations, setActiveIterations] = useState<Record<string, number>>({});
  const [selectedAttemptIdx, setSelectedAttemptIdx] = useState(0);

  const loadRuns = async (
    preferredRunId?: string | null,
    status = statusFilter,
    kw = searchText,
  ) => {
    if (!id) return;
    try {
      const qs = new URLSearchParams({ flowId: id, pageSize: '100' });
      if (status) qs.set('status', status);
      if (kw.trim()) qs.set('keyword', kw.trim());
      const execRes = await apiRequest<{ items: ExecutionSummaryDto[] }>(`/executions?${qs.toString()}`);
      setRuns(execRes.items);
      setSelectedRunId((prevSelected) =>
        preferredRunId && execRes.items.some((r) => r.executionId === preferredRunId)
          ? preferredRunId
          : prevSelected && execRes.items.some((r) => r.executionId === prevSelected)
            ? prevSelected
            : execRes.items[0]?.executionId ?? null,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    if (!id) return;
    let active = true;
    setSelectedRunId(null);
    setDetail(null);
    apiRequest<FlowDetailDto>(`/flows/${id}`)
      .then((flowRes) => {
        if (active) setFlow(flowRes);
      })
      .catch((e) => {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!id) return;
    const timer = setTimeout(() => {
      loadRuns(null, statusFilter, searchText);
    }, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, statusFilter, searchText]);

  useEffect(() => {
    if (!selectedRunId) {
      setDetail(null);
      return;
    }
    let active = true;
    setLoadingDetail(true);
    apiRequest<ExecutionDetailDto>(`/executions/${selectedRunId}`)
      .then((d) => {
        if (!active) return;
        setDetail(d);
        setSelectedAttemptIdx(0);
        const failure = findFirstFailureFocus(d.nodes);
        if (failure) {
          setSelectedNodeId(failure.nodeId);
          setActiveIterations(failure.iterations);
        } else {
          setSelectedNodeId(d.flowDsl.trigger.id);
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
      const res = await apiRequest<{ executionId?: string }>(`/cron-jobs/${id}/trigger`, {
        method: 'POST',
      });
      await loadRuns(res.executionId ?? null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setTriggering(false);
    }
  };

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

  if (!flow) {
    return (
      <div className="flex h-screen items-center justify-center bg-background text-xs text-muted-foreground">
        正在加载运行轨迹...
      </div>
    );
  }

  const totalMs = Math.max(1, detail?.durationMs ?? 1);

  return (
    <div className="flex h-screen w-full min-w-[1024px] flex-col overflow-hidden bg-background text-foreground">
      <FlowWorkspaceHeader
        flowId={flow.flowId}
        flowName={flow.name}
        flowCode={flow.code}
        triggerType={flow.triggerType}
        isPublished={flow.isPublished}
        hasDraftVersion={flow.hasDraftVersion}
        activeTab="runs"
        rightActions={
          flow.triggerType === 'cron' ? (
            <Button type="button" size="sm" disabled={triggering} onClick={handleManualTrigger}>
              <Play className="h-3.5 w-3.5" />
              {triggering ? '触发中...' : '立即触发'}
            </Button>
          ) : undefined
        }
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="flex w-[320px] shrink-0 flex-col border-r border-border bg-card">
          <div className="space-y-2 border-b border-border bg-muted/30 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground">执行历史</span>
              <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                共 {runs.length} 条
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
              {runs.length === 0 ? (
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

        {!selectedRunId || (!detail && !loadingDetail) ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground">
              <Workflow className="h-5 w-5" />
            </div>
            <div className="text-sm font-semibold text-foreground">暂无可回放的执行轨迹</div>
            <p className="max-w-sm text-xs text-muted-foreground">
              发布并调用该编排后，每次执行的节点路径、耗时瀑布与入出参快照都会实时沉淀在此处。
            </p>
            <div className="mt-1 flex items-center gap-2">
              <Button size="sm" render={<Link to={`/flows/${flow.flowId}/editor`} />}>
                <Workflow className="h-3.5 w-3.5" />
                返回编排画布
              </Button>
              {flow.triggerType === 'cron' && (
                <Button type="button" variant="outline" size="sm" disabled={triggering} onClick={handleManualTrigger}>
                  <Play className="h-3.5 w-3.5" />
                  立即手动触发
                </Button>
              )}
            </div>
          </div>
        ) : loadingDetail || !detail ? (
          <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
            正在加载执行详情...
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
                <Link
                  to={`/executions/${detail.executionId}`}
                  className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium whitespace-nowrap text-primary hover:underline"
                >
                  独立回放页
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>

              <div className="min-h-0 flex-1 overflow-hidden">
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

              <footer
                className={`flex shrink-0 flex-col border-t border-border bg-card transition-all ${
                  timelineExpanded ? 'h-36' : 'h-9'
                }`}
              >
                <div className="flex h-9 shrink-0 items-center justify-between border-b border-border/60 bg-muted/30 px-4 text-[11px] font-semibold text-muted-foreground">
                  <button
                    type="button"
                    onClick={() => setTimelineExpanded((e) => !e)}
                    className="inline-flex items-center gap-1.5 text-foreground hover:text-primary"
                  >
                    {timelineExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
                    <span>执行瀑布 ({detail.nodes.length} 步)</span>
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
                            <span className="w-40 shrink-0 truncate font-mono text-[11px] text-foreground">
                              {rec.seqNo}. {rec.nodeName}
                            </span>
                            <div className="relative h-2.5 flex-1 rounded bg-muted">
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
                            <span className="w-14 shrink-0 text-right font-mono text-[11px] text-muted-foreground tabular-nums">
                              {rec.durationMs}ms
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </ScrollArea>
                )}
              </footer>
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
                maxWidth={960}
              />
              <div className="shrink-0 border-b border-border bg-muted/30 px-4 py-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="truncate font-semibold text-foreground">
                    {activeRec?.nodeName ?? selectedNodeId ?? '点击左侧步骤查看详情'}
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
          </>
        )}
      </div>
    </div>
  );
}
