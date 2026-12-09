import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronDown, ChevronUp, Columns2, Rows2, Workflow } from 'lucide-react';
import { apiRequest } from '../api/client';
import { FlowCanvas } from '../components/canvas/FlowCanvas';
import { LightCodeBlock } from '../components/common/LightCodeEditor';
import {
  findFirstFailureFocus,
  indexRecordsByScope,
  projectReplayNodes,
} from '../lib/flowUtils';
import type {
  ExecutionDetailDto,
  ExecutionNodeRecordDto,
  ProjectedNodeState,
} from '../types/apicenter';

export function ExecutionReplayPage() {
  const { executionId } = useParams<{ executionId: string }>();
  const navigate = useNavigate();

  const [detail, setDetail] = useState<ExecutionDetailDto | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeIterations, setActiveIterations] = useState<Record<string, number>>({});
  const [selectedAttemptIdx, setSelectedAttemptIdx] = useState(0);
  const [drawerTab, setDrawerTab] = useState<'input' | 'output' | 'meta' | 'logs' | 'error'>('output');
  const [layoutMode, setLayoutMode] = useState<'vertical' | 'horizontal'>('vertical');
  const [timelineExpanded, setTimelineExpanded] = useState(true);

  useEffect(() => {
    if (!executionId) return;
    apiRequest<ExecutionDetailDto>(`/executions/${executionId}`).then((d) => {
      setDetail(d);
      const failure = findFirstFailureFocus(d.nodes);
      if (failure) {
        setSelectedNodeId(failure.nodeId);
        setActiveIterations(failure.iterations);
        setDrawerTab('error');
      } else {
        setSelectedNodeId(d.flowDsl.trigger.id);
      }
    });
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
      <div className="flex h-screen items-center justify-center bg-[#f8fafc] text-xs text-slate-500">
        正在加载执行回放轨迹...
      </div>
    );
  }

  const totalMs = Math.max(1, detail.durationMs);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#f8fafc] text-slate-800">
      {/* Replay Topbar */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={() => navigate('/executions')}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回
          </button>
          <div className="h-4 w-px bg-slate-200" />
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <span className="truncate text-sm font-semibold text-slate-900">{detail.flowName}</span>
            <span className="font-mono text-slate-400">
              {detail.flowVersion === 0 ? '草稿' : `v${detail.flowVersion}`} · {detail.triggerSource}
            </span>
            <span className="text-slate-300">·</span>
            <span
              className={`font-mono font-semibold tabular-nums ${
                detail.status === 'succeeded' ? 'text-emerald-600' : 'text-rose-600'
              }`}
            >
              {detail.status} ({detail.durationMs}ms)
            </span>
            <span className="hidden font-mono text-[11px] text-slate-400 md:inline">
              · traceId {detail.traceId.slice(0, 14)}...
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setLayoutMode(layoutMode === 'vertical' ? 'horizontal' : 'vertical')}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
          >
            {layoutMode === 'vertical' ? <Columns2 className="h-3.5 w-3.5" /> : <Rows2 className="h-3.5 w-3.5" />}
            {layoutMode === 'vertical' ? '水平视图' : '垂直视图'}
          </button>
          <Link
            to={`/flows/${detail.flowId}/editor`}
            className="inline-flex items-center gap-1 rounded-md bg-[#2563eb] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Workflow className="h-3.5 w-3.5" />
            打开编排画布 ↗
          </Link>
        </div>
      </header>

      {/* Main Canvas + Right Light Diagnostic Inspector */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="min-w-0 flex-1 overflow-hidden">
          <FlowCanvas
            dsl={detail.flowDsl}
            selectedNodeId={selectedNodeId}
            layoutMode={layoutMode}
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

        <aside className="flex w-[440px] shrink-0 flex-col border-l border-slate-200 bg-white">
          <div className="border-b border-slate-200 bg-[#fbfcfe] px-4 py-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="truncate font-semibold text-slate-900">
                {activeRec?.nodeName ?? selectedNodeId ?? '选择节点查看诊断'}
              </div>
              {selectedProj && selectedProj.allAttempts.length > 1 && (
                <select
                  value={selectedAttemptIdx}
                  onChange={(e) => setSelectedAttemptIdx(Number(e.target.value))}
                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px]"
                >
                  {selectedProj.allAttempts.map((a, idx) => (
                    <option key={a.seqNo} value={idx}>
                      第 {a.attempt} 次尝试
                    </option>
                  ))}
                </select>
              )}
            </div>
            {selectedProj && (
              <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-slate-500 tabular-nums">
                <span className="truncate">{selectedProj.scopePath}</span>
                <span className="shrink-0">
                  {selectedProj.status} · {selectedProj.durationMs ?? '-'}ms
                </span>
              </div>
            )}
          </div>

          <div className="flex shrink-0 border-b border-slate-200 px-2 text-xs">
            {(['input', 'output', 'meta', 'logs', 'error'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setDrawerTab(t)}
                className={`border-b-2 px-3 py-2 font-medium ${
                  drawerTab === t
                    ? 'border-[#2563eb] text-[#2563eb]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {t === 'input'
                  ? '入参'
                  : t === 'output'
                    ? '出参'
                    : t === 'meta'
                      ? 'Meta'
                      : t === 'logs'
                        ? `Logs (${activeRec?.logs.length ?? 0})`
                        : 'Error'}
              </button>
            ))}
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5 text-xs">
            {!activeRec ? (
              <div className="py-10 text-center text-slate-400">该节点在本次执行中未触发或被跳过</div>
            ) : (
              <LightCodeBlock
                title={`节点 ${drawerTab.toUpperCase()}`}
                tone={drawerTab === 'error' && activeRec.error ? 'error' : 'neutral'}
                language="JSON"
                code={JSON.stringify(
                  drawerTab === 'input'
                    ? activeRec.input
                    : drawerTab === 'output'
                      ? activeRec.output
                      : drawerTab === 'meta'
                        ? activeRec.meta
                        : drawerTab === 'logs'
                          ? activeRec.logs
                          : activeRec.error,
                  null,
                  2,
                )}
                maxHeightClass="max-h-72"
              />
            )}

            {detail.response && (
              <LightCodeBlock
                title={`整次最终响应 (HTTP ${detail.response.statusCode})`}
                tone={detail.response.statusCode < 400 ? 'success' : 'error'}
                language="JSON"
                code={JSON.stringify(detail.response.body, null, 2)}
                maxHeightClass="max-h-60"
              />
            )}
          </div>
        </aside>
      </div>

      {/* Collapsible Bottom Waterfall Timeline Gantt */}
      <footer
        className={`shrink-0 border-t border-slate-200 bg-white transition-all ${
          timelineExpanded ? 'h-40' : 'h-9'
        } flex flex-col`}
      >
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-slate-100 bg-[#fbfcfe] px-4 text-[11px] font-semibold text-slate-500">
          <button
            type="button"
            onClick={() => setTimelineExpanded((e) => !e)}
            className="inline-flex items-center gap-1.5 text-slate-700 hover:text-slate-900"
          >
            {timelineExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            <span>瀑布执行时间轴 ({detail.nodes.length} 条记录)</span>
          </button>
          <span className="font-mono tabular-nums">0ms ──────── {detail.durationMs}ms</span>
        </div>
        {timelineExpanded && (
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4 py-2">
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
                    selected ? 'bg-blue-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <span className="w-44 shrink-0 truncate font-mono text-[11px] text-slate-700">
                    {rec.seqNo}. {rec.nodeName}
                  </span>
                  <div className="relative h-3 flex-1 rounded bg-slate-100">
                    <div
                      className={`h-full rounded ${
                        rec.status === 'failed'
                          ? 'bg-rose-500'
                          : rec.status === 'degraded'
                            ? 'bg-amber-500'
                            : 'bg-[#3b82f6]'
                      }`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span className="w-16 shrink-0 text-right font-mono text-[11px] text-slate-500 tabular-nums">
                    {rec.durationMs}ms
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </footer>
    </div>
  );
}
