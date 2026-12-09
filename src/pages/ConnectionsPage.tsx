import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ExternalLink,
  LayoutGrid,
  List,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { getConnectionEndpoint, getConnectionProviderVisual } from '../lib/connectionVisuals';
import type { ConnectionDto, ConnectionTestResultDto } from '../types/apicenter';

export function ConnectionsPage() {
  const navigate = useNavigate();
  const [connections, setConnections] = useState<ConnectionDto[]>([]);
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [keyword, setKeyword] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    code: '',
    name: '',
    providerType: 'http' as ConnectionDto['providerType'],
    description: '',
    baseUrl: 'https://api.example.com',
    host: '127.0.0.1',
    port: 3306,
    database: 'app_db',
    username: 'root',
    secretValue: '',
  });

  const loadList = async () => {
    const res = await apiRequest<{ items: ConnectionDto[] }>('/connections?pageSize=100');
    setConnections(res.items);
  };

  useEffect(() => {
    loadList();
  }, []);

  useEffect(() => {
    const closeMenu = () => setMenuOpenId(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  const filtered = connections.filter((c) => {
    if (providerFilter !== 'all' && c.providerType !== providerFilter) return false;
    if (keyword.trim()) {
      const kw = keyword.trim().toLowerCase();
      const endpoint = getConnectionEndpoint(c).toLowerCase();
      return (
        c.name.toLowerCase().includes(kw) ||
        c.code.toLowerCase().includes(kw) ||
        endpoint.includes(kw)
      );
    }
    return true;
  });

  const handleProbe = async (conn: ConnectionDto) => {
    setErrorMsg(null);
    const res = await apiRequest<ConnectionTestResultDto>(`/connections/${conn.connectionId}/test`, {
      method: 'POST',
    });
    setNotice(`${conn.name}：${res.succeeded ? `探活成功 (${res.latencyMs}ms)` : res.message || '探活失败'}`);
    setTimeout(() => setNotice(null), 2600);
    loadList();
  };

  const handleDelete = async (conn: ConnectionDto) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/connections/${conn.connectionId}`, { method: 'DELETE' });
      setNotice(`已删除连接 ${conn.name}`);
      setTimeout(() => setNotice(null), 2600);
      loadList();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleCreate = async () => {
    if (!createForm.code.trim() || !createForm.name.trim()) return;
    setErrorMsg(null);
    const kind =
      createForm.providerType === 'http'
        ? 'http'
        : createForm.providerType === 'redis'
          ? 'redis'
          : 'database';
    const config =
      kind === 'http'
        ? { baseUrl: createForm.baseUrl, timeoutMs: 8000, authType: 'bearer' }
        : kind === 'redis'
          ? { host: createForm.host, port: Number(createForm.port) || 6379, database: 0, keyPrefix: 'ac:' }
          : {
              host: createForm.host,
              port: Number(createForm.port) || 3306,
              database: createForm.database,
              username: createForm.username,
              readOnly: false,
            };
    const secretKey = kind === 'http' ? 'bearerToken' : 'password';
    const secrets = createForm.secretValue
      ? { [secretKey]: { mode: 'set', value: createForm.secretValue } }
      : {};
    try {
      const created = await apiRequest<ConnectionDto>('/connections', {
        method: 'POST',
        body: {
          code: createForm.code.trim(),
          name: createForm.name.trim(),
          kind,
          providerType: createForm.providerType,
          description: createForm.description.trim(),
          config,
          secrets,
        },
      });
      setShowCreate(false);
      setCreateForm({
        code: '',
        name: '',
        providerType: 'http',
        description: '',
        baseUrl: 'https://api.example.com',
        host: '127.0.0.1',
        port: 3306,
        database: 'app_db',
        username: 'root',
        secretValue: '',
      });
      navigate(`/connections/${created.connectionId}`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#f8fafc]">
      {/* Clean Top Toolbar matching reference */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-sm font-semibold text-slate-900 whitespace-nowrap">连接中心</h1>
          <div className="h-4 w-px bg-slate-200" />
          <select
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
            className="rounded-md border border-transparent bg-transparent px-1.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 focus:border-slate-200 focus:bg-white focus:outline-none"
          >
            <option value="all">全部 ({connections.length})</option>
            <option value="http">HTTP / REST</option>
            <option value="mysql">MySQL</option>
            <option value="postgresql">PostgreSQL</option>
            <option value="sqlserver">SQL Server</option>
            <option value="redis">Redis</option>
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="请输入连接名称、连接编码"
              className="w-60 rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#3b82f6] focus:outline-none"
            />
          </div>

          <div className="flex items-center rounded-md border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`rounded p-1 transition-colors ${
                viewMode === 'grid'
                  ? 'bg-blue-50 text-[#2563eb]'
                  : 'text-slate-400 hover:text-slate-700'
              }`}
              title="卡片视图"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`rounded p-1 transition-colors ${
                viewMode === 'list'
                  ? 'bg-blue-50 text-[#2563eb]'
                  : 'text-slate-400 hover:text-slate-700'
              }`}
              title="列表视图"
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1 rounded-md bg-[#2563eb] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            新建
          </button>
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

      {/* Level 1: Card Grid or List View */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {filtered.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-white text-xs text-slate-400">
            <p>暂无匹配的连接</p>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="mt-3 rounded-md bg-[#2563eb] px-3 py-1.5 font-medium text-white hover:bg-blue-700"
            >
              新建连接
            </button>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {filtered.map((conn) => {
              const visual = getConnectionProviderVisual(conn.providerType);
              const Icon = visual.Icon;
              const endpoint = getConnectionEndpoint(conn);
              const healthy = Boolean(conn.health?.healthy);
              const actionCount = conn.actionCount ?? 0;

              return (
                <div
                  key={conn.connectionId}
                  onClick={() => navigate(`/connections/${conn.connectionId}`)}
                  className="group relative flex cursor-pointer flex-col rounded-lg border border-slate-200/90 bg-white transition-all hover:border-blue-300 hover:shadow-sm"
                >
                  <div className="flex items-start gap-3 p-4">
                    <div
                      className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg ${visual.bgClass}`}
                    >
                      <Icon className="h-4 w-4" />
                      <span className="mt-0.5 text-[9px] font-semibold leading-none tracking-tight opacity-90">
                        {visual.shortTag}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-slate-900 group-hover:text-[#2563eb]">
                        {conn.name}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                        {conn.code}
                      </div>
                      <div
                        className="mt-0.5 truncate font-mono text-[11px] text-slate-500"
                        title={endpoint}
                      >
                        {endpoint}
                      </div>
                    </div>
                  </div>

                  <div className="mt-auto flex items-center justify-between border-t border-slate-100 px-4 py-2 text-[11px]">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          healthy ? 'text-emerald-600' : 'text-slate-400'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            healthy ? 'bg-emerald-500' : 'bg-slate-300'
                          }`}
                        />
                        {healthy ? '已连接' : '未探活'}
                      </span>
                      {actionCount > 0 && (
                        <>
                          <span className="text-slate-200">·</span>
                          <span className="text-slate-500 tabular-nums">{actionCount} 个动作</span>
                        </>
                      )}
                    </div>

                    <div
                      className="relative"
                      onClick={(e) => {
                        e.stopPropagation();
                      }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setMenuOpenId((cur) => (cur === conn.connectionId ? null : conn.connectionId))
                        }
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        title="更多操作"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>

                      {menuOpenId === conn.connectionId && (
                        <div className="absolute bottom-full right-0 z-20 mb-1 w-32 rounded-lg border border-slate-200 bg-white py-1 text-xs shadow-lg">
                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpenId(null);
                              navigate(`/connections/${conn.connectionId}`);
                            }}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50"
                          >
                            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                            查看详情
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpenId(null);
                              handleProbe(conn);
                            }}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50"
                          >
                            <Activity className="h-3.5 w-3.5 text-emerald-600" />
                            实时探活
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpenId(null);
                              handleDelete(conn);
                            }}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            删除
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-[#f8fafc] text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">连接名称</th>
                  <th className="px-4 py-2.5 font-medium">连接编码</th>
                  <th className="px-4 py-2.5 font-medium">类型</th>
                  <th className="px-4 py-2.5 font-medium">地址</th>
                  <th className="px-4 py-2.5 font-medium">状态</th>
                  <th className="px-4 py-2.5 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((conn) => {
                  const visual = getConnectionProviderVisual(conn.providerType);
                  const Icon = visual.Icon;
                  const healthy = Boolean(conn.health?.healthy);
                  return (
                    <tr
                      key={conn.connectionId}
                      onClick={() => navigate(`/connections/${conn.connectionId}`)}
                      className="cursor-pointer hover:bg-[#f8fbff]"
                    >
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${visual.bgClass}`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <span className="font-semibold text-slate-900">{conn.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">{conn.code}</td>
                      <td className="px-4 py-2.5 text-slate-600">{visual.label}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-500">
                        {getConnectionEndpoint(conn)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            healthy ? 'text-emerald-600' : 'text-slate-400'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              healthy ? 'bg-emerald-500' : 'bg-slate-300'
                            }`}
                          />
                          {healthy ? '已连接' : '未探活'}
                        </span>
                      </td>
                      <td
                        className="px-4 py-2.5 text-right"
                        onClick={(e) => {
                          e.stopPropagation();
                        }}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleProbe(conn)}
                            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
                          >
                            探活
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(conn)}
                            className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="删除"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Connection Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-lg text-xs">
            <h2 className="text-sm font-semibold text-slate-900">新建连接</h2>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block font-medium text-slate-700">连接器类型</label>
                <select
                  value={createForm.providerType}
                  onChange={(e) => {
                    const nextType = e.target.value as ConnectionDto['providerType'];
                    const defaultPort =
                      nextType === 'mysql'
                        ? 3306
                        : nextType === 'postgresql'
                          ? 5432
                          : nextType === 'sqlserver'
                            ? 1433
                            : 6379;
                    setCreateForm((p) => ({ ...p, providerType: nextType, port: defaultPort }));
                  }}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 focus:border-[#3b82f6] focus:outline-none"
                >
                  <option value="http">HTTP / REST</option>
                  <option value="mysql">MySQL</option>
                  <option value="postgresql">PostgreSQL</option>
                  <option value="sqlserver">SQL Server</option>
                  <option value="redis">Redis</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">连接编码 *</label>
                  <input
                    value={createForm.code}
                    onChange={(e) => setCreateForm((p) => ({ ...p, code: e.target.value }))}
                    placeholder="crm_api"
                    className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono focus:border-[#3b82f6] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">连接名称 *</label>
                  <input
                    value={createForm.name}
                    onChange={(e) => setCreateForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="CRM 开放接口"
                    className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 focus:border-[#3b82f6] focus:outline-none"
                  />
                </div>
              </div>
              {createForm.providerType === 'http' ? (
                <div>
                  <label className="mb-1 block font-medium text-slate-700">URL</label>
                  <input
                    value={createForm.baseUrl}
                    onChange={(e) => setCreateForm((p) => ({ ...p, baseUrl: e.target.value }))}
                    className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono focus:border-[#3b82f6] focus:outline-none"
                  />
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="mb-1 block font-medium text-slate-700">主机</label>
                      <input
                        value={createForm.host}
                        onChange={(e) => setCreateForm((p) => ({ ...p, host: e.target.value }))}
                        className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono focus:border-[#3b82f6] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-medium text-slate-700">端口</label>
                      <input
                        type="number"
                        value={createForm.port}
                        onChange={(e) => setCreateForm((p) => ({ ...p, port: Number(e.target.value) }))}
                        className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono focus:border-[#3b82f6] focus:outline-none"
                      />
                    </div>
                  </div>
                  {createForm.providerType !== 'redis' && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block font-medium text-slate-700">数据库</label>
                        <input
                          value={createForm.database}
                          onChange={(e) => setCreateForm((p) => ({ ...p, database: e.target.value }))}
                          className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono focus:border-[#3b82f6] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-medium text-slate-700">用户名</label>
                        <input
                          value={createForm.username}
                          onChange={(e) => setCreateForm((p) => ({ ...p, username: e.target.value }))}
                          className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono focus:border-[#3b82f6] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
              <div>
                <label className="mb-1 block font-medium text-slate-700">密钥 / 密码</label>
                <input
                  type="password"
                  value={createForm.secretValue}
                  onChange={(e) => setCreateForm((p) => ({ ...p, secretValue: e.target.value }))}
                  className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 focus:border-[#3b82f6] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">备注</label>
                <input
                  value={createForm.description}
                  onChange={(e) => setCreateForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 focus:border-[#3b82f6] focus:outline-none"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleCreate}
                className="rounded-md bg-[#2563eb] px-3.5 py-1.5 font-medium text-white hover:bg-blue-700"
              >
                确定
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
