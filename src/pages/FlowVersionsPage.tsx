import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, GitCompare, RotateCcw } from 'lucide-react';
import { apiRequest } from '../api/client';
import { LightCodeBlock } from '../components/common/LightCodeEditor';
import type {
  FlowDetailDto,
  FlowVersionDiffDto,
  FlowVersionDto,
  FlowVersionNodeDiffDto,
} from '../types/apicenter';

export function FlowVersionsPage() {
  const { id } = useParams<{ id: string }>();
  const [flow, setFlow] = useState<FlowDetailDto | null>(null);
  const [versions, setVersions] = useState<FlowVersionDto[]>([]);
  const [fromVer, setFromVer] = useState<string>('');
  const [toVer, setToVer] = useState<string>('draft');
  const [diffItems, setDiffItems] = useState<FlowVersionNodeDiffDto[]>([]);
  const [rollbackMode, setRollbackMode] = useState<'runtime_only' | 'restore_draft' | 'both'>('both');
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    if (!id) return;
    const [f, vRes] = await Promise.all([
      apiRequest<FlowDetailDto>(`/flows/${id}`),
      apiRequest<{ items: FlowVersionDto[] }>(`/flows/${id}/versions?pageSize=100`),
    ]);
    setFlow(f);
    setVersions(vRes.items);
    if (vRes.items.length > 0 && !fromVer) {
      setFromVer(String(vRes.items[0].version));
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const runDiff = async () => {
    if (!id || !fromVer) return;
    const res = await apiRequest<FlowVersionDiffDto>(
      `/flows/${id}/versions/diff?from=${encodeURIComponent(fromVer)}&to=${encodeURIComponent(toVer)}`,
    );
    setDiffItems(res.nodes);
  };

  const handleRollback = async (version: number) => {
    if (!id) return;
    await apiRequest(`/flows/${id}/rollback`, {
      method: 'POST',
      body: { targetVersion: version, mode: rollbackMode },
    });
    setNotice(`已按模式「${rollbackMode}」回滚至 v${version}`);
    load();
  };

  return (
    <div className="flex h-full w-full flex-col bg-white">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link to="/flows" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="truncate text-sm font-semibold text-slate-900">
              {flow?.name ?? '编排历史版本'}
            </h1>
            <span className="font-mono text-xs text-slate-400">{flow?.code}</span>
          </div>
        </div>
        {id && (
          <Link
            to={`/flows/${id}/editor`}
            className="rounded-md bg-[#2563eb] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            返回画布编辑器
          </Link>
        )}
      </header>

      {notice && (
        <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-700">
          {notice}
        </div>
      )}

      {/* Full-bleed Split Pane: Left Versions + Right Node Diff */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <section className="flex w-[440px] shrink-0 flex-col border-r border-slate-200 bg-[#fbfcfe]">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 text-xs">
            <span className="font-semibold text-slate-800">历史发布版本 ({versions.length})</span>
            <select
              value={rollbackMode}
              onChange={(e) => setRollbackMode(e.target.value as typeof rollbackMode)}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px]"
              title="回滚模式"
            >
              <option value="both">回滚线上与草稿</option>
              <option value="runtime_only">仅回滚线上路由</option>
              <option value="restore_draft">仅恢复至草稿</option>
            </select>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-slate-100">
            {versions.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">尚未发布过版本</div>
            ) : (
              versions.map((v) => (
                <div key={v.version} className="flex items-center justify-between gap-2 bg-white px-4 py-3 text-xs hover:bg-[#f8fbff]">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900">v{v.version}</span>
                      {flow?.isPublished && flow.publishedVersion === v.version && (
                        <span className="text-[11px] font-medium text-emerald-600">· 线上生效中</span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-slate-600">{v.changeComment}</div>
                    <div className="mt-0.5 font-mono text-[10.5px] text-slate-400 tabular-nums">
                      {new Date(v.publishedAt).toLocaleString('zh-CN', { hour12: false })}
                    </div>
                  </div>
                  <button
                    onClick={() => handleRollback(v.version)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    回滚
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="flex min-w-0 flex-1 flex-col bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#fbfcfe] px-4 py-2.5 text-xs">
            <span className="flex items-center gap-1.5 font-semibold text-slate-800">
              <GitCompare className="h-3.5 w-3.5 text-[#2563eb]" />
              节点级结构化 Diff
            </span>
            <div className="flex items-center gap-2">
              <select
                value={fromVer}
                onChange={(e) => setFromVer(e.target.value)}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1"
              >
                {versions.map((v) => (
                  <option key={v.version} value={String(v.version)}>
                    基准: v{v.version}
                  </option>
                ))}
              </select>
              <span className="text-slate-400">→</span>
              <select
                value={toVer}
                onChange={(e) => setToVer(e.target.value)}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1"
              >
                <option value="draft">目标: 当前草稿 (draft)</option>
                {versions.map((v) => (
                  <option key={v.version} value={String(v.version)}>
                    目标: v{v.version}
                  </option>
                ))}
              </select>
              <button
                onClick={runDiff}
                className="rounded-md bg-[#2563eb] px-3 py-1 font-medium text-white hover:bg-blue-700"
              >
                执行对比
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {diffItems.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                两个版本节点结构完全一致，或点击右上角「执行对比」查看差异
              </div>
            ) : (
              <div className="space-y-3">
                {diffItems.map((d) => (
                  <div key={d.nodeId} className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs">
                    <div className="mb-2 flex items-center justify-between">
                      <div className="font-semibold text-slate-900">
                        {d.nodeName} <span className="font-mono font-normal text-slate-500">({d.nodeId} · {d.nodeType})</span>
                      </div>
                      <span
                        className={`font-mono text-[11px] font-semibold uppercase ${
                          d.changeKind === 'added'
                            ? 'text-emerald-600'
                            : d.changeKind === 'removed'
                              ? 'text-rose-600'
                              : 'text-amber-600'
                        }`}
                      >
                        {d.changeKind}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {d.beforeNode && (
                        <LightCodeBlock
                          title="变更前 (Before)"
                          tone="error"
                          code={JSON.stringify(d.beforeNode, null, 2)}
                          maxHeightClass="max-h-60"
                        />
                      )}
                      {d.afterNode && (
                        <LightCodeBlock
                          title="变更后 (After)"
                          tone="success"
                          code={JSON.stringify(d.afterNode, null, 2)}
                          maxHeightClass="max-h-60"
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
