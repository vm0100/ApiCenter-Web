import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Pause, Play, RefreshCw } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { CronJobDto, ExecutionSummaryDto } from '../types/apicenter';

export function ExecutionsPage() {
  const [executions, setExecutions] = useState<ExecutionSummaryDto[]>([]);
  const [cronJobs, setCronJobs] = useState<CronJobDto[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    const qs = new URLSearchParams();
    qs.set('pageSize', '100');
    if (statusFilter) qs.set('status', statusFilter);
    if (sourceFilter) qs.set('triggerSource', sourceFilter);
    const [eRes, cRes] = await Promise.all([
      apiRequest<{ items: ExecutionSummaryDto[] }>(`/executions?${qs.toString()}`),
      apiRequest<CronJobDto[]>('/cron-jobs'),
    ]);
    setExecutions(eRes.items);
    setCronJobs(cRes);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, sourceFilter]);

  const triggerCron = async (job: CronJobDto) => {
    const res = await apiRequest<{ executionId: string; traceId: string }>(`/cron-jobs/${job.flowId}/trigger`, {
      method: 'POST',
      body: {},
    });
    setNotice(`已手动触发 Cron 任务 ${job.flowName}，执行 ID：${res.executionId}`);
    load();
  };

  const toggleCron = async (job: CronJobDto) => {
    await apiRequest(`/cron-jobs/${job.flowId}/${job.cronEnabled ? 'pause' : 'resume'}`, { method: 'POST' });
    load();
  };

  return (
    <div className="flex h-full w-full flex-col bg-white">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 px-4">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-sm font-semibold text-slate-900">运行回放与调度</h1>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          刷新
        </button>
      </header>

      {notice && (
        <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-700">
          {notice}
        </div>
      )}

      {/* Compact Cron Strip */}
      {cronJobs.length > 0 && (
        <div className="shrink-0 border-b border-slate-200 bg-[#fbfcfe] px-4 py-3">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <Clock className="h-3.5 w-3.5 text-amber-500" />
            已发布 Cron 定时任务管控 ({cronJobs.length})
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
            {cronJobs.map((job) => (
              <div
                key={job.flowId}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-900">{job.flowName}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                    {job.cronExpression} · 下次{' '}
                    {job.nextFireTime
                      ? new Date(job.nextFireTime).toLocaleTimeString('zh-CN', { hour12: false })
                      : '--'}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    onClick={() => triggerCron(job)}
                    className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-[11px] font-medium text-[#2563eb] hover:bg-blue-100"
                  >
                    <Play className="h-3 w-3" />
                    触发
                  </button>
                  <button
                    onClick={() => toggleCron(job)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
                  >
                    <Pause className="h-3 w-3" />
                    {job.cronEnabled ? '暂停' : '恢复'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-[#fbfcfe] px-4 py-2 text-xs">
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1"
          >
            <option value="">全部状态</option>
            <option value="succeeded">succeeded</option>
            <option value="failed">failed</option>
          </select>
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1"
          >
            <option value="">全部触发源</option>
            <option value="gateway">gateway</option>
            <option value="debug">debug</option>
            <option value="manual">manual</option>
            <option value="cron">cron</option>
          </select>
        </div>
        <span className="text-[11px] text-slate-500 tabular-nums">共 {executions.length} 条记录</span>
      </div>

      {/* Full-Height Executions Table */}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 z-10 border-b border-slate-200 bg-[#f8fafc] text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">编排 / 版本</th>
              <th className="px-4 py-2.5 font-medium">来源</th>
              <th className="px-4 py-2.5 font-medium">状态</th>
              <th className="px-4 py-2.5 font-medium">耗时</th>
              <th className="px-4 py-2.5 font-medium">Trace ID</th>
              <th className="px-4 py-2.5 font-medium">开始时间</th>
              <th className="px-4 py-2.5 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {executions.map((e) => (
              <tr key={e.executionId} className="hover:bg-[#f8fbff]">
                <td className="px-4 py-2.5">
                  <div className="font-semibold text-slate-900">{e.flowName}</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {e.flowCode} · {e.flowVersion === 0 ? '草稿调试' : `v${e.flowVersion}`}
                  </div>
                </td>
                <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600">{e.triggerSource}</td>
                <td className="px-4 py-2.5">
                  <span
                    className={`inline-flex items-center gap-1.5 font-medium ${
                      e.status === 'succeeded' ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        e.status === 'succeeded' ? 'bg-emerald-500' : 'bg-rose-500'
                      }`}
                    />
                    {e.status}
                  </span>
                </td>
                <td className="px-4 py-2.5 font-mono text-slate-700 tabular-nums">{e.durationMs} ms</td>
                <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">{e.traceId.slice(0, 14)}...</td>
                <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 tabular-nums">
                  {new Date(e.startedAt).toLocaleString('zh-CN', { hour12: false })}
                </td>
                <td className="px-4 py-2.5 text-right">
                  <Link
                    to={`/executions/${e.executionId}`}
                    className="rounded-md bg-blue-50 px-2.5 py-1 text-xs font-medium text-[#2563eb] hover:bg-blue-100"
                  >
                    画布回放
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
