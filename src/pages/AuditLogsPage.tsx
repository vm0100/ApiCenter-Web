import { useEffect, useState } from 'react';
import { Eye, RefreshCw, Search } from 'lucide-react';
import { apiRequest } from '../api/client';
import { LightCodeBlock } from '../components/common/LightCodeEditor';
import type { AuditLogDto } from '../types/apicenter';

const ENTITY_OPTIONS = [
  { value: '', label: '全部资产类型' },
  { value: 'flow', label: '服务编排 (flow)' },
  { value: 'connection', label: '连接中心 (connection)' },
  { value: 'connection_action', label: '连接动作 (connection_action)' },
  { value: 'script_module', label: '脚本模块 (script_module)' },
  { value: 'variable', label: '全局变量 (variable)' },
  { value: 'system', label: '系统参数 (system)' },
];

export function AuditLogsPage() {
  const [audits, setAudits] = useState<AuditLogDto[]>([]);
  const [entityType, setEntityType] = useState('');
  const [keyword, setKeyword] = useState('');
  const [snapshotModal, setSnapshotModal] = useState<AuditLogDto | null>(null);

  const load = async () => {
    const qs = new URLSearchParams();
    qs.set('pageSize', '100');
    if (entityType) qs.set('entityType', entityType);
    if (keyword.trim()) qs.set('entityCode', keyword.trim());
    const res = await apiRequest<{ items: AuditLogDto[] }>(`/audit-logs?${qs.toString()}`);
    setAudits(res.items);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entityType]);

  return (
    <div className="flex h-full w-full flex-col bg-white">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 px-4">
        <h1 className="text-sm font-semibold text-slate-900">操作日志</h1>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          刷新
        </button>
      </header>

      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-[#fbfcfe] px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && load()}
              placeholder="搜索资产编码或摘要..."
              className="w-60 rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-[#3b82f6] focus:outline-none"
            />
          </div>
          <select
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
          >
            {ENTITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={load}
            className="rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            查询
          </button>
        </div>
        <span className="text-[11px] text-slate-500 tabular-nums">共 {audits.length} 条</span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 z-10 border-b border-slate-200 bg-[#f8fafc] text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">时间</th>
              <th className="px-4 py-2.5 font-medium">资产类型</th>
              <th className="px-4 py-2.5 font-medium">编码</th>
              <th className="px-4 py-2.5 font-medium">动作</th>
              <th className="px-4 py-2.5 font-medium">摘要</th>
              <th className="px-4 py-2.5 text-right font-medium">快照</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {audits.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-slate-400">
                  暂无操作记录
                </td>
              </tr>
            ) : (
              audits.map((a) => (
                <tr key={a.id} className="hover:bg-[#f8fbff]">
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 tabular-nums">
                    {new Date(a.operatedAt).toLocaleString('zh-CN', { hour12: false })}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-600">{a.entityType}</td>
                  <td className="px-4 py-2.5 font-mono font-medium text-slate-900">{a.entityCode ?? '-'}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600">{a.action}</td>
                  <td className="px-4 py-2.5 text-slate-700">
                    {a.detail ? (typeof a.detail === 'string' ? a.detail : JSON.stringify(a.detail)) : '-'}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {a.beforeSnapshot !== null && a.beforeSnapshot !== undefined && (
                      <button
                        type="button"
                        onClick={() => setSnapshotModal(a)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-[#2563eb] hover:bg-blue-50"
                      >
                        <Eye className="h-3 w-3" />
                        改前快照
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {snapshotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]">
          <div className="flex h-[75vh] w-full max-w-3xl flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-lg text-xs">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                改前快照：{snapshotModal.entityType} · {snapshotModal.entityCode}
              </h3>
              <button
                type="button"
                onClick={() => setSnapshotModal(null)}
                className="rounded-md border border-slate-200 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-50"
              >
                关闭
              </button>
            </div>
            <LightCodeBlock
              title="Before Snapshot"
              language="JSON"
              code={JSON.stringify(snapshotModal.beforeSnapshot, null, 2)}
              fillHeight
            />
          </div>
        </div>
      )}
    </div>
  );
}
