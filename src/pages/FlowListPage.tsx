import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Clock,
  Copy,
  Download,
  FileCode2,
  Folder,
  FolderPlus,
  Globe,
  History,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { LightCodeBlock, LightCodeEditor } from '../components/common/LightCodeEditor';
import type { FlowGroupDto, FlowSummaryDto } from '../types/apicenter';

export function FlowListPage() {
  const navigate = useNavigate();
  const [groups, setGroups] = useState<FlowGroupDto[]>([]);
  const [flows, setFlows] = useState<FlowSummaryDto[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [triggerFilter, setTriggerFilter] = useState<string>('');
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newFlow, setNewFlow] = useState({
    code: '',
    name: '',
    triggerType: 'api' as 'api' | 'cron',
    groupId: '',
    description: '',
  });
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [showImportModal, setShowImportModal] = useState(false);
  const [importText, setImportText] = useState('');
  const [showOpenApiModal, setShowOpenApiModal] = useState(false);
  const [openApiJson, setOpenApiJson] = useState('');

  const loadData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams();
      qs.set('pageSize', '100');
      if (selectedGroupId) qs.set('groupId', selectedGroupId);
      if (triggerFilter) qs.set('triggerType', triggerFilter);
      if (keyword.trim()) qs.set('keyword', keyword.trim());
      const [gList, fRes] = await Promise.all([
        apiRequest<FlowGroupDto[]>('/flow-groups'),
        apiRequest<{ items: FlowSummaryDto[] }>(`/flows?${qs.toString()}`),
      ]);
      setGroups(gList);
      setFlows(fRes.items);
      if (!newFlow.groupId && gList.length > 0) {
        setNewFlow((prev) => ({ ...prev, groupId: gList[0].groupId }));
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGroupId, triggerFilter]);

  const handleCreateFlow = async () => {
    if (!newFlow.code.trim() || !newFlow.name.trim()) return;
    try {
      const created = await apiRequest<{ flowId: string }>('/flows', {
        method: 'POST',
        body: JSON.stringify(newFlow),
      });
      setShowCreateModal(false);
      navigate(`/flows/${created.flowId}/editor`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) return;
    await apiRequest('/flow-groups', {
      method: 'POST',
      body: JSON.stringify({ name: newGroupName.trim() }),
    });
    setNewGroupName('');
    setShowGroupModal(false);
    loadData();
  };

  const handleClone = async (flow: FlowSummaryDto) => {
    const suffix = Date.now().toString().slice(-4);
    const cloned = await apiRequest<{ flowId: string }>(`/flows/${flow.flowId}/clone`, {
      method: 'POST',
      body: {
        newCode: `${flow.code}_copy_${suffix}`,
        newName: `${flow.name} 副本`,
        groupId: flow.groupId,
      },
    });
    navigate(`/flows/${cloned.flowId}/editor`);
  };

  const handleWithdraw = async (flow: FlowSummaryDto) => {
    await apiRequest(`/flows/${flow.flowId}/withdraw`, { method: 'POST' });
    loadData();
  };

  const handleDelete = async (flow: FlowSummaryDto) => {
    try {
      await apiRequest(`/flows/${flow.flowId}`, { method: 'DELETE' });
      loadData();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleExport = async (flow: FlowSummaryDto) => {
    const dsl = await apiRequest(`/flows/${flow.flowId}/export-json`);
    const blob = new Blob([JSON.stringify(dsl, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${flow.code}.flow.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async () => {
    try {
      const parsed = JSON.parse(importText);
      const dslObj = parsed && typeof parsed === 'object' && 'dsl' in parsed ? parsed.dsl : parsed;
      const baseCode = (parsed?.flowCode || dslObj?.flowCode || 'imported_flow') as string;
      const res = await apiRequest<{ flow: { flowId: string } }>('/flows/import-json', {
        method: 'POST',
        body: {
          groupId: selectedGroupId || groups[0]?.groupId,
          code: `${baseCode}_${Date.now().toString().slice(-3)}`,
          name: parsed?.name || dslObj?.name || undefined,
          dsl: dslObj,
        },
      });
      setShowImportModal(false);
      setImportText('');
      navigate(`/flows/${res.flow.flowId}/editor`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'JSON 解析或导入失败');
    }
  };

  const handlePreviewOpenApi = async () => {
    const doc = await apiRequest('/openapi.json');
    setOpenApiJson(JSON.stringify(doc, null, 2));
    setShowOpenApiModal(true);
  };

  return (
    <div className="flex h-full w-full flex-col bg-white">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 px-4">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-sm font-semibold text-slate-900">服务编排</h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handlePreviewOpenApi}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            OpenAPI 3.0
          </button>
          <button
            onClick={() => setShowImportModal(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Upload className="h-3.5 w-3.5" />
            导入 JSON
          </button>
          <button
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#2563eb] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            新建编排
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Flush Left Group Tree */}
        <aside className="flex w-52 shrink-0 flex-col border-r border-slate-200 bg-[#fbfcfe] p-2.5">
          <div className="mb-1.5 flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">编排分组</span>
            <button
              onClick={() => setShowGroupModal(true)}
              className="rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-800"
              title="新建分组"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            onClick={() => setSelectedGroupId('')}
            className={`flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium ${
              selectedGroupId === '' ? 'bg-blue-50 text-[#2563eb]' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span className="flex items-center gap-2">
              <Folder className="h-3.5 w-3.5" />
              全部分组
            </span>
            <span className="font-mono text-[11px] opacity-70 tabular-nums">
              {groups.reduce((s, g) => s + g.flowCount, 0)}
            </span>
          </button>
          <div className="mt-0.5 flex-1 space-y-0.5 overflow-y-auto">
            {groups.map((g) => (
              <button
                key={g.groupId}
                onClick={() => setSelectedGroupId(g.groupId)}
                className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium ${
                  selectedGroupId === g.groupId ? 'bg-blue-50 text-[#2563eb]' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Folder className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{g.name}</span>
                </span>
                <span className="font-mono text-[11px] opacity-70 tabular-nums">{g.flowCount}</span>
              </button>
            ))}
          </div>
        </aside>

        {/* Full-Bleed Right Table Pane */}
        <section className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#fbfcfe] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadData()}
                  placeholder="搜索名称、编码或标签..."
                  className="w-64 rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-[#3b82f6] focus:outline-none"
                />
              </div>
              <select
                value={triggerFilter}
                onChange={(e) => setTriggerFilter(e.target.value)}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="">全部触发模式</option>
                <option value="api">API 接口</option>
                <option value="cron">Cron 定时任务</option>
              </select>
              <button
                onClick={loadData}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                查询
              </button>
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">共 {flows.length} 个编排</div>
          </div>

          {errorMsg && (
            <div className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
              {errorMsg}
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-[#f8fafc] text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">编排名称 / 编码</th>
                  <th className="px-4 py-2.5 font-medium">触发入口</th>
                  <th className="px-4 py-2.5 font-medium">发布状态</th>
                  <th className="px-4 py-2.5 font-medium">更新时间</th>
                  <th className="px-4 py-2.5 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-slate-400">
                      正在加载编排列表...
                    </td>
                  </tr>
                ) : flows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-slate-400">
                      暂无编排，点击右上角「新建编排」开始
                    </td>
                  </tr>
                ) : (
                  flows.map((f) => (
                    <tr key={f.flowId} className="hover:bg-[#f8fbff]">
                      <td className="px-4 py-2.5">
                        <Link
                          to={`/flows/${f.flowId}/editor`}
                          className="font-semibold text-slate-900 hover:text-[#2563eb]"
                        >
                          {f.name}
                        </Link>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                          <span className="font-mono">{f.code}</span>
                          {f.tags.length > 0 && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="text-slate-500">{f.tags.join(' / ')}</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        {f.triggerType === 'api' ? (
                          <div className="flex items-center gap-1.5 font-mono text-[11px]">
                            <Globe className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                            <span className="font-semibold text-blue-700">{f.publishedHttpMethod ?? 'DRAFT'}</span>
                            <span className="text-slate-700">{f.publishedNormalizedPath ?? '(未发布路由)'}</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 font-mono text-[11px] text-amber-700">
                            <Clock className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                            <span>{f.publishedCronExpression ?? '(未发布定时)'}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2 text-[11px]">
                          {f.isPublished ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              已发布 v{f.publishedVersion}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-slate-500">
                              <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />
                              {f.latestVersion > 0 ? '已撤回' : '未发布'}
                            </span>
                          )}
                          {(f.publishedVersion === null || f.latestVersion > f.publishedVersion) && (
                            <span className="text-amber-600">· 草稿有变更</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 tabular-nums">
                        {new Date(f.updatedAt).toLocaleString('zh-CN', { hour12: false })}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            to={`/flows/${f.flowId}/editor`}
                            className="rounded-md bg-blue-50 px-2.5 py-1 text-xs font-medium text-[#2563eb] hover:bg-blue-100"
                          >
                            画布设计
                          </Link>
                          <Link
                            to={`/flows/${f.flowId}/versions`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                            title="历史版本与 Diff"
                          >
                            <History className="h-3.5 w-3.5" />
                          </Link>
                          <button
                            onClick={() => handleClone(f)}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                            title="克隆"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => handleExport(f)}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                            title="导出单流 JSON"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          {f.isPublished ? (
                            <button
                              onClick={() => handleWithdraw(f)}
                              className="rounded-md px-2 py-1 text-[11px] text-amber-700 hover:bg-amber-50"
                            >
                              撤回
                            </button>
                          ) : (
                            <button
                              onClick={() => handleDelete(f)}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="删除"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Create Flow Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-lg">
            <h2 className="text-sm font-semibold text-slate-900">新建服务编排</h2>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-slate-700">触发模式</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['api', 'cron'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setNewFlow((p) => ({ ...p, triggerType: t }))}
                      className={`rounded-md border px-3 py-2 text-left font-medium ${
                        newFlow.triggerType === t
                          ? 'border-[#2563eb] bg-blue-50 text-[#2563eb]'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {t === 'api' ? 'API 动态接口' : 'Cron 定时任务'}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">编排名称 *</label>
                <input
                  value={newFlow.name}
                  onChange={(e) => setNewFlow((p) => ({ ...p, name: e.target.value }))}
                  placeholder="例如：获取用户订单汇总"
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 focus:border-[#3b82f6] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">编排编码 (flowCode) *</label>
                <input
                  value={newFlow.code}
                  onChange={(e) => setNewFlow((p) => ({ ...p, code: e.target.value }))}
                  placeholder="例如：get_user_order_summary"
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono focus:border-[#3b82f6] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">所属分组</label>
                <select
                  value={newFlow.groupId}
                  onChange={(e) => setNewFlow((p) => ({ ...p, groupId: e.target.value }))}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5"
                >
                  {groups.map((g) => (
                    <option key={g.groupId} value={g.groupId}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">描述</label>
                <textarea
                  value={newFlow.description}
                  onChange={(e) => setNewFlow((p) => ({ ...p, description: e.target.value }))}
                  rows={2}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 focus:border-[#3b82f6] focus:outline-none"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setShowCreateModal(false)}
                className="rounded-md border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                onClick={handleCreateFlow}
                className="rounded-md bg-[#2563eb] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                创建并打开画布
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Group Modal */}
      {showGroupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-lg">
            <h2 className="text-sm font-semibold text-slate-900">新建编排分组</h2>
            <input
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="输入分组名称"
              className="mt-3 w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs focus:border-[#3b82f6] focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setShowGroupModal(false)}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                onClick={handleCreateGroup}
                className="rounded-md bg-[#2563eb] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                确定
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import JSON Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-5 shadow-lg">
            <h2 className="text-sm font-semibold text-slate-900">导入单编排 FlowDefinition v2.0 JSON</h2>
            <div className="mt-3">
              <LightCodeEditor
                value={importText}
                onChange={setImportText}
                headerTitle="FlowDefinition v2.0 JSON"
                language="JSON"
                placeholder='粘贴 {"schemaVersion":"2.0", ...}'
                rows={13}
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setShowImportModal(false)}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                onClick={handleImport}
                className="rounded-md bg-[#2563eb] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                校验并导入
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Light-Toned OpenAPI Modal */}
      {showOpenApiModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]">
          <div className="flex h-[80vh] w-full max-w-3xl flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-lg">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">实时 OpenAPI 3.0.3 文档</h2>
              <button
                onClick={() => setShowOpenApiModal(false)}
                className="rounded-md border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                关闭
              </button>
            </div>
            <LightCodeBlock
              title="openapi.json"
              language="JSON"
              code={openApiJson}
              fillHeight
            />
          </div>
        </div>
      )}
    </div>
  );
}
