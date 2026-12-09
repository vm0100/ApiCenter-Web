import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GitFork,
  Pencil,
  Play,
  Plus,
  Save,
  Table2,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { LightCodeBlock, LightCodeEditor } from '../components/common/LightCodeEditor';
import { CONFIG_FIELD_LABELS, getConnectionProviderVisual } from '../lib/connectionVisuals';
import type {
  AssetReferenceDto,
  ConnectionActionDto,
  ConnectionDto,
  ConnectionTestResultDto,
  DbTableSchemaDto,
  SecretFieldPatch,
} from '../types/apicenter';

export function ConnectionDetailPage() {
  const { connectionId } = useParams<{ connectionId: string }>();
  const navigate = useNavigate();

  const [conn, setConn] = useState<ConnectionDto | null>(null);
  const [draftConfig, setDraftConfig] = useState<Record<string, unknown>>({});
  const [secretPatchMode, setSecretPatchMode] = useState<Record<string, SecretFieldPatch>>({});
  const [actions, setActions] = useState<ConnectionActionDto[]>([]);
  const [dbTables, setDbTables] = useState<DbTableSchemaDto[]>([]);
  const [references, setReferences] = useState<AssetReferenceDto[]>([]);

  const [activeTab, setActiveTab] = useState<'service' | 'actions' | 'schema'>('service');
  const [editingService, setEditingService] = useState(false);
  const [secAddrOpen, setSecAddrOpen] = useState(true);
  const [secCredOpen, setSecCredOpen] = useState(true);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showBasicModal, setShowBasicModal] = useState(false);
  const [basicForm, setBasicForm] = useState({ name: '', groupName: '', description: '' });

  const [showRefsModal, setShowRefsModal] = useState(false);
  const [showAddAction, setShowAddAction] = useState(false);
  const [actionForm, setActionForm] = useState({
    actionCode: '',
    name: '',
    actionKind: 'db_query' as ConnectionActionDto['actionKind'],
    sqlOrPath: '',
    resultMode: 'list',
  });
  const [actionTestOut, setActionTestOut] = useState<string | null>(null);

  const loadDetail = async () => {
    if (!connectionId) return;
    setErrorMsg(null);
    try {
      const detail = await apiRequest<ConnectionDto>(`/connections/${connectionId}`);
      setConn(detail);
      setDraftConfig({ ...(detail.config ?? {}) });
      setBasicForm({
        name: detail.name,
        groupName: detail.groupName,
        description: detail.description ?? '',
      });
      const actList = await apiRequest<ConnectionActionDto[]>(`/connections/${connectionId}/actions`);
      setActions(actList);
      if (detail.kind === 'database') {
        apiRequest<DbTableSchemaDto[]>(`/connections/${connectionId}/db-schema`)
          .then(setDbTables)
          .catch(() => setDbTables([]));
      } else {
        setDbTables([]);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    loadDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionId]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 2600);
  };

  const handleProbe = async () => {
    if (!conn) return;
    setErrorMsg(null);
    const res = await apiRequest<ConnectionTestResultDto>(`/connections/${conn.connectionId}/test`, {
      method: 'POST',
    });
    showNotice(res.succeeded ? `探活成功 (${res.latencyMs}ms)` : `探活失败：${res.message || '未知错误'}`);
    loadDetail();
  };

  const handleOpenRefs = async () => {
    if (!conn) return;
    const refs = await apiRequest<AssetReferenceDto[]>(`/connections/${conn.connectionId}/references`);
    setReferences(refs);
    setShowRefsModal(true);
  };

  const handleSaveBasic = async () => {
    if (!conn || !basicForm.name.trim()) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/connections/${conn.connectionId}`, {
        method: 'PUT',
        ifMatch: conn.rowVersion,
        body: {
          name: basicForm.name.trim(),
          groupName: basicForm.groupName.trim(),
          tags: conn.tags,
          config: conn.config ?? {},
          description: basicForm.description.trim(),
          enabled: conn.enabled,
        },
      });
      setShowBasicModal(false);
      showNotice('基础信息已更新');
      loadDetail();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSaveServiceConfig = async () => {
    if (!conn) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/connections/${conn.connectionId}`, {
        method: 'PUT',
        ifMatch: conn.rowVersion,
        body: {
          name: conn.name,
          groupName: conn.groupName,
          tags: conn.tags,
          config: draftConfig,
          secrets: secretPatchMode,
          description: conn.description ?? '',
          enabled: conn.enabled,
        },
      });
      setEditingService(false);
      setSecretPatchMode({});
      showNotice('服务配置已保存');
      loadDetail();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleDelete = async () => {
    if (!conn) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/connections/${conn.connectionId}`, { method: 'DELETE' });
      navigate('/connections');
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleAddAction = async () => {
    if (!conn || !actionForm.actionCode.trim() || !actionForm.name.trim()) return;
    const spec =
      conn.kind === 'http'
        ? { method: 'POST', path: actionForm.sqlOrPath || '/api/action' }
        : { sql: actionForm.sqlOrPath || 'SELECT 1', resultMode: actionForm.resultMode };
    await apiRequest(`/connections/${conn.connectionId}/actions`, {
      method: 'POST',
      body: {
        actionCode: actionForm.actionCode.trim(),
        name: actionForm.name.trim(),
        actionKind: conn.kind === 'http' ? 'http_api' : actionForm.actionKind,
        spec,
        inputSchema: { type: 'object', properties: {} },
        outputSchema: { type: 'object', properties: {} },
      },
    });
    setShowAddAction(false);
    setActionForm({ actionCode: '', name: '', actionKind: 'db_query', sqlOrPath: '', resultMode: 'list' });
    loadDetail();
  };

  const handleDeleteAction = async (act: ConnectionActionDto) => {
    if (!conn) return;
    await apiRequest(`/connections/${conn.connectionId}/actions/${act.actionId}`, { method: 'DELETE' });
    loadDetail();
  };

  const handleTestAction = async (act: ConnectionActionDto) => {
    if (!conn) return;
    const res = await apiRequest(`/connections/${conn.connectionId}/actions/${act.actionId}/test`, {
      method: 'POST',
      body: { inputs: {} },
    });
    setActionTestOut(JSON.stringify(res, null, 2));
  };

  if (!conn) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#f4f6f9] text-xs text-slate-400">
        {errorMsg || '正在加载连接详情...'}
      </div>
    );
  }

  const visual = getConnectionProviderVisual(conn.providerType);
  const Icon = visual.Icon;
  const healthy = Boolean(conn.health?.healthy);
  const latencyMs = conn.health?.lastLatencyMs;
  const secretKeys = conn.kind === 'http' ? ['bearerToken'] : ['password'];

  return (
    <div className="flex h-full w-full flex-col bg-[#f4f6f9]">
      {/* Breadcrumb Bar matching Screenshot 1 */}
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 text-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/connections')}
            className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
            title="返回连接中心"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <Link to="/connections" className="text-slate-500 hover:text-slate-900">
            连接中心
          </Link>
          <span className="text-slate-300">/</span>
          <span className="font-semibold text-slate-900">连接详情</span>
        </div>
      </header>

      {notice && (
        <div className="shrink-0 border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-700">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="shrink-0 border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* Main Content Area: Top Basic Info Card + Bottom Config Card */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
        {/* Top Basic Info Card */}
        <section className="shrink-0 rounded-lg border border-slate-200/90 bg-white px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg ${visual.bgClass}`}
              >
                <Icon className="h-4 w-4" />
                <span className="mt-0.5 text-[9px] font-semibold leading-none opacity-90">
                  {visual.shortTag}
                </span>
              </div>
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">连接名称</div>
                <div className="truncate text-base font-semibold text-slate-900">{conn.name}</div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleProbe}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Activity className="h-3.5 w-3.5 text-emerald-600" />
                实时探活
              </button>
              <button
                type="button"
                onClick={handleOpenRefs}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <GitFork className="h-3.5 w-3.5 text-slate-500" />
                查看依赖关系
              </button>
              <button
                type="button"
                onClick={() => setShowBasicModal(true)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="h-3.5 w-3.5 text-slate-500" />
                修改基础信息
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                删除
              </button>
            </div>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center gap-x-6 gap-y-1.5 border-t border-slate-100 pt-3 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">连接器类型：</span>
              <span className="text-slate-800">{visual.label}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">连接编码：</span>
              <span className="font-mono text-slate-800">{conn.code}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">状态：</span>
              <span className={`font-medium ${healthy ? 'text-emerald-600' : 'text-slate-500'}`}>
                {healthy ? `已连接${latencyMs ? ` (${latencyMs}ms)` : ''}` : '未探活'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">更新时间：</span>
              <span className="font-mono text-slate-700 tabular-nums">
                {new Date(conn.updatedAt).toLocaleString('zh-CN', { hour12: false })}
              </span>
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-slate-400 shrink-0">备注：</span>
              <span className="truncate text-slate-700">{conn.description || '--'}</span>
            </div>
          </div>
        </section>

        {/* Bottom Tabbed Configuration Card */}
        <section className="flex min-h-0 flex-1 flex-col rounded-lg border border-slate-200/90 bg-white">
          <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5">
            <div className="flex items-center gap-5 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('service')}
                className={`border-b-2 py-3 font-medium transition-colors ${
                  activeTab === 'service'
                    ? 'border-[#2563eb] text-[#2563eb]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                服务信息
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('actions')}
                className={`border-b-2 py-3 font-medium transition-colors ${
                  activeTab === 'actions'
                    ? 'border-[#2563eb] text-[#2563eb]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                动作目录 ({actions.length})
              </button>
              {conn.kind === 'database' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('schema')}
                  className={`border-b-2 py-3 font-medium transition-colors ${
                    activeTab === 'schema'
                      ? 'border-[#2563eb] text-[#2563eb]'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  库表结构
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 py-2">
              {activeTab === 'service' &&
                (!editingService ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftConfig({ ...(conn.config ?? {}) });
                      setSecretPatchMode({});
                      setEditingService(true);
                    }}
                    className="rounded-md border border-[#2563eb] bg-white px-3.5 py-1 text-xs font-medium text-[#2563eb] hover:bg-blue-50"
                  >
                    编辑
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftConfig({ ...(conn.config ?? {}) });
                        setSecretPatchMode({});
                        setEditingService(false);
                      }}
                      className="rounded-md border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600 hover:bg-slate-50"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveServiceConfig}
                      className="inline-flex items-center gap-1 rounded-md bg-[#2563eb] px-3.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
                    >
                      <Save className="h-3.5 w-3.5" />
                      保存
                    </button>
                  </>
                ))}

              {activeTab === 'actions' && (
                <button
                  type="button"
                  onClick={() => setShowAddAction(true)}
                  className="inline-flex items-center gap-1 rounded-md bg-[#2563eb] px-3 py-1 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  新增动作
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 p-5">
            {activeTab === 'service' && (
              <div className="space-y-4 text-xs">
                {/* Collapsible Section 1: Address & Config */}
                <div>
                  <button
                    type="button"
                    onClick={() => setSecAddrOpen((o) => !o)}
                    className="flex w-full items-center gap-2 rounded-md bg-[#f5f7fa] px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    {secAddrOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    <span>服务地址与安全</span>
                  </button>

                  {secAddrOpen && (
                    <div className="grid grid-cols-1 gap-x-8 gap-y-4 px-3.5 py-4 md:grid-cols-2">
                      {Object.entries(draftConfig).map(([k, v]) => {
                        const label = CONFIG_FIELD_LABELS[k] || k;
                        return (
                          <div key={k} className="flex items-center gap-3">
                            <span className="w-32 shrink-0 text-slate-500">{label}：</span>
                            {!editingService ? (
                              <span className="min-w-0 flex-1 truncate font-mono text-slate-900">
                                {typeof v === 'boolean' ? (v ? '启用' : '关闭') : String(v ?? '--')}
                              </span>
                            ) : typeof v === 'boolean' ? (
                              <label className="inline-flex items-center gap-2 text-slate-700">
                                <input
                                  type="checkbox"
                                  checked={v}
                                  onChange={(e) =>
                                    setDraftConfig((prev) => ({ ...prev, [k]: e.target.checked }))
                                  }
                                />
                                {v ? '启用' : '关闭'}
                              </label>
                            ) : (
                              <input
                                value={String(v ?? '')}
                                onChange={(e) =>
                                  setDraftConfig((prev) => ({
                                    ...prev,
                                    [k]: typeof v === 'number' ? Number(e.target.value) : e.target.value,
                                  }))
                                }
                                className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-[#3b82f6] focus:outline-none"
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Collapsible Section 2: Credentials */}
                <div>
                  <button
                    type="button"
                    onClick={() => setSecCredOpen((o) => !o)}
                    className="flex w-full items-center gap-2 rounded-md bg-[#f5f7fa] px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    {secCredOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    <span>敏感凭证</span>
                  </button>

                  {secCredOpen && (
                    <div className="space-y-3 px-3.5 py-4">
                      {secretKeys.map((sk) => {
                        const echo = conn.secrets?.[sk];
                        const patch = secretPatchMode[sk] ?? { mode: 'keep' };
                        return (
                          <div key={sk} className="flex flex-wrap items-center gap-3">
                            <span className="w-32 shrink-0 font-mono text-slate-500">{sk}：</span>
                            {!editingService ? (
                              <span className="font-mono text-slate-700">
                                {echo?.hasValue ? '••••••••（已配置）' : '未配置'}
                              </span>
                            ) : patch.mode === 'keep' ? (
                              <div className="flex items-center gap-2">
                                <span className="rounded bg-[#f6f8fb] px-2.5 py-1 font-mono text-slate-600">
                                  {echo?.hasValue ? '••••••••（已配置）' : '未配置'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSecretPatchMode((p) => ({ ...p, [sk]: { mode: 'set', value: '' } }))
                                  }
                                  className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
                                >
                                  修改
                                </button>
                                {echo?.hasValue && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSecretPatchMode((p) => ({ ...p, [sk]: { mode: 'clear' } }))
                                    }
                                    className="rounded-md border border-rose-200 px-2.5 py-1 text-[11px] text-rose-600 hover:bg-rose-50"
                                  >
                                    清除
                                  </button>
                                )}
                              </div>
                            ) : patch.mode === 'set' ? (
                              <div className="flex items-center gap-2">
                                <input
                                  type="password"
                                  value={patch.value}
                                  onChange={(e) =>
                                    setSecretPatchMode((p) => ({
                                      ...p,
                                      [sk]: { mode: 'set', value: e.target.value },
                                    }))
                                  }
                                  placeholder="输入新凭证值"
                                  className="w-64 rounded-md border border-blue-400 px-2.5 py-1 text-xs focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSecretPatchMode((p) => ({ ...p, [sk]: { mode: 'keep' } }))
                                  }
                                  className="text-[11px] text-slate-500 hover:underline"
                                >
                                  取消
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2">
                                <span className="text-rose-600">保存时清除</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSecretPatchMode((p) => ({ ...p, [sk]: { mode: 'keep' } }))
                                  }
                                  className="text-[11px] text-slate-500 hover:underline"
                                >
                                  撤销
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'actions' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  {actions.length === 0 ? (
                    <div className="col-span-full rounded-lg border border-dashed border-slate-200 p-10 text-center text-xs text-slate-400">
                      暂无动作
                    </div>
                  ) : (
                    actions.map((a) => (
                      <div key={a.actionId} className="rounded-lg border border-slate-200 bg-white p-3.5 text-xs">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900">{a.name}</span>
                            <span className="ml-2 font-mono text-[11px] text-slate-500">{a.actionCode}</span>
                            <span className="ml-2 font-mono text-[10.5px] text-blue-600">{a.actionKind}</span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleTestAction(a)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Play className="h-3 w-3 text-emerald-600" />
                              试跑
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAction(a)}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="删除动作"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <LightCodeBlock
                          title={conn.kind === 'http' ? 'HTTP Endpoint' : 'SQL'}
                          language={conn.kind === 'http' ? 'HTTP' : 'SQL'}
                          code={String(a.spec.sql ?? `${a.spec.method ?? 'GET'} ${a.spec.path ?? ''}`)}
                          maxHeightClass="max-h-36"
                        />
                      </div>
                    ))
                  )}
                </div>

                {actionTestOut && (
                  <LightCodeBlock
                    title="试跑输出"
                    tone="success"
                    language="JSON"
                    code={actionTestOut}
                    maxHeightClass="max-h-72"
                  />
                )}
              </div>
            )}

            {activeTab === 'schema' && (
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {dbTables.map((t) => (
                  <div key={t.tableName} className="overflow-hidden rounded-lg border border-slate-200 bg-white text-xs">
                    <div className="flex items-center gap-2 border-b border-slate-200 bg-[#f8fafc] px-3.5 py-2 font-semibold text-slate-900">
                      <Table2 className="h-3.5 w-3.5 text-[#2563eb]" />
                      <span className="font-mono">{t.tableName}</span>
                      <span className="font-normal text-slate-500">({t.comment})</span>
                    </div>
                    <table className="w-full text-left">
                      <thead className="border-b border-slate-100 text-[11px] text-slate-500">
                        <tr>
                          <th className="px-3.5 py-1.5">字段名</th>
                          <th className="px-3.5 py-1.5">类型</th>
                          <th className="px-3.5 py-1.5">主键</th>
                          <th className="px-3.5 py-1.5">注释</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                        {t.columns.map((col) => (
                          <tr key={col.columnName} className="hover:bg-[#f8fbff]">
                            <td className="px-3.5 py-1.5 font-medium text-slate-800">{col.columnName}</td>
                            <td className="px-3.5 py-1.5 text-slate-600">{col.dataType}</td>
                            <td className="px-3.5 py-1.5 text-blue-600">{col.isPrimaryKey ? 'PK' : ''}</td>
                            <td className="px-3.5 py-1.5 font-sans text-slate-500">{col.comment ?? ''}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Edit Basic Info Modal */}
      {showBasicModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-lg text-xs">
            <h2 className="text-sm font-semibold text-slate-900">修改基础信息</h2>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block font-medium text-slate-700">连接名称 *</label>
                <input
                  value={basicForm.name}
                  onChange={(e) => setBasicForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 focus:border-[#3b82f6] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">分组</label>
                <input
                  value={basicForm.groupName}
                  onChange={(e) => setBasicForm((p) => ({ ...p, groupName: e.target.value }))}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 focus:border-[#3b82f6] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">备注</label>
                <textarea
                  value={basicForm.description}
                  onChange={(e) => setBasicForm((p) => ({ ...p, description: e.target.value }))}
                  rows={3}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 focus:border-[#3b82f6] focus:outline-none"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBasicModal(false)}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveBasic}
                className="rounded-md bg-[#2563eb] px-3.5 py-1.5 font-medium text-white hover:bg-blue-700"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      {/* References Modal */}
      {showRefsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-lg text-xs">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">依赖关系 ({references.length})</h2>
              <button
                type="button"
                onClick={() => setShowRefsModal(false)}
                className="rounded-md border border-slate-200 px-2.5 py-1 text-slate-600 hover:bg-slate-50"
              >
                关闭
              </button>
            </div>
            {references.length === 0 ? (
              <div className="py-8 text-center text-slate-400">当前连接未被任何服务编排引用</div>
            ) : (
              <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {references.map((r, idx) => (
                  <div key={`${r.sourceId}-${r.targetKey}-${idx}`} className="flex items-center justify-between px-3 py-2.5">
                    <div className="min-w-0">
                      <Link
                        to={`/flows/${r.sourceId}/editor`}
                        className="font-semibold text-[#2563eb] hover:underline"
                      >
                        {r.sourceName}
                      </Link>
                      <div className="font-mono text-[11px] text-slate-400">
                        {r.sourceCode} · {r.targetType} ({r.targetKey})
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500">{r.scope}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add Action Modal */}
      {showAddAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-lg text-xs">
            <h2 className="text-sm font-semibold text-slate-900">新增动作</h2>
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">动作编码 *</label>
                  <input
                    value={actionForm.actionCode}
                    onChange={(e) => setActionForm((p) => ({ ...p, actionCode: e.target.value }))}
                    placeholder="list_orders"
                    className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono focus:border-[#3b82f6] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">动作名称 *</label>
                  <input
                    value={actionForm.name}
                    onChange={(e) => setActionForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="查询订单列表"
                    className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 focus:border-[#3b82f6] focus:outline-none"
                  />
                </div>
              </div>
              <LightCodeEditor
                value={actionForm.sqlOrPath}
                onChange={(v) => setActionForm((p) => ({ ...p, sqlOrPath: v }))}
                headerTitle={conn.kind === 'http' ? '相对路径' : 'SQL'}
                language={conn.kind === 'http' ? 'HTTP' : 'SQL'}
                placeholder={conn.kind === 'http' ? '/api/v1/items' : 'SELECT * FROM erp_orders WHERE order_no = @orderNo'}
                rows={5}
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddAction(false)}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleAddAction}
                className="rounded-md bg-[#2563eb] px-3.5 py-1.5 font-medium text-white hover:bg-blue-700"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
