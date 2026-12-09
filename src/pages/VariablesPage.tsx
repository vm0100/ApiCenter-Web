import { useEffect, useState } from 'react';
import { Lock, Plus, Search, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { GlobalVariableDto, SecretEchoValue } from '../types/apicenter';

export function VariablesPage() {
  const [vars, setVars] = useState<GlobalVariableDto[]>([]);
  const [search, setSearch] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    varKey: '',
    valueType: 'string' as GlobalVariableDto['valueType'],
    isSecret: false,
    value: '',
    groupName: '全局默认',
    description: '',
  });

  const load = async () => {
    const res = await apiRequest<{ items: GlobalVariableDto[] }>('/variables?pageSize=100');
    setVars(res.items);
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async () => {
    if (!form.varKey.trim()) return;
    setErrorMsg(null);
    let parsedVal: unknown = form.value;
    if (form.valueType === 'number') parsedVal = Number(form.value);
    else if (form.valueType === 'boolean') parsedVal = form.value === 'true';
    else if (form.valueType === 'json') {
      try {
        parsedVal = JSON.parse(form.value || '{}');
      } catch {
        setErrorMsg('JSON 值格式错误');
        return;
      }
    }
    try {
      await apiRequest('/variables', {
        method: 'POST',
        body: JSON.stringify({ ...form, value: parsedVal }),
      });
      setShowCreate(false);
      setForm({ varKey: '', valueType: 'string', isSecret: false, value: '', groupName: '全局默认', description: '' });
      load();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleDelete = async (v: GlobalVariableDto) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/variables/${v.variableId}`, { method: 'DELETE' });
      load();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const filtered = vars.filter(
    (v) =>
      !search.trim() ||
      v.varKey.toLowerCase().includes(search.toLowerCase()) ||
      v.groupName.toLowerCase().includes(search.toLowerCase()) ||
      (v.description ?? '').toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="flex h-full w-full flex-col bg-white">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 px-4">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-sm font-semibold text-slate-900">全局变量</h1>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#2563eb] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
        >
          <Plus className="h-3.5 w-3.5" />
          新建变量
        </button>
      </header>

      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-[#fbfcfe] px-4 py-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="过滤变量键名、分组或说明..."
            className="w-64 rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-[#3b82f6] focus:outline-none"
          />
        </div>
        <span className="text-[11px] text-slate-500 tabular-nums">共 {filtered.length} 项</span>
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
              <th className="px-4 py-2.5 font-medium">变量路径</th>
              <th className="px-4 py-2.5 font-medium">类型</th>
              <th className="px-4 py-2.5 font-medium">当前值</th>
              <th className="px-4 py-2.5 font-medium">分组</th>
              <th className="px-4 py-2.5 font-medium">说明</th>
              <th className="px-4 py-2.5 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((v) => {
              const echo = v.isSecret ? (v.value as SecretEchoValue) : null;
              return (
                <tr key={v.variableId} className="hover:bg-[#f8fbff]">
                  <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                    <span className="inline-flex items-center gap-1.5">
                      {v.isSecret && <Lock className="h-3.5 w-3.5 text-amber-500" />}
                      global.{v.varKey}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-500">{v.valueType}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-700">
                    {v.isSecret ? (
                      <span className="text-amber-700">{echo?.hasValue ? '***（已加密）' : '空'}</span>
                    ) : typeof v.value === 'object' ? (
                      JSON.stringify(v.value)
                    ) : (
                      String(v.value ?? '')
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-slate-500">{v.groupName}</td>
                  <td className="px-4 py-2.5 text-slate-600">{v.description}</td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      onClick={() => handleDelete(v)}
                      className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="删除变量"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-lg text-xs">
            <h2 className="text-sm font-semibold text-slate-900">新建全局变量</h2>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block font-medium text-slate-700">变量键名 (varKey) *</label>
                <input
                  value={form.varKey}
                  onChange={(e) => setForm((p) => ({ ...p, varKey: e.target.value }))}
                  placeholder="API_BASE_URL"
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">数据类型</label>
                  <select
                    value={form.valueType}
                    onChange={(e) => setForm((p) => ({ ...p, valueType: e.target.value as GlobalVariableDto['valueType'] }))}
                    className="w-full rounded-md border border-slate-200 px-2.5 py-1.5"
                  >
                    <option value="string">string</option>
                    <option value="number">number</option>
                    <option value="boolean">boolean</option>
                    <option value="json">json</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">分组</label>
                  <input
                    value={form.groupName}
                    onChange={(e) => setForm((p) => ({ ...p, groupName: e.target.value }))}
                    className="w-full rounded-md border border-slate-200 px-2.5 py-1.5"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isSecret}
                  onChange={(e) => setForm((p) => ({ ...p, isSecret: e.target.checked }))}
                />
                设为敏感密钥（AES-256-GCM 加密，日志自动脱敏）
              </label>
              <div>
                <label className="mb-1 block font-medium text-slate-700">变量值</label>
                <input
                  type={form.isSecret ? 'password' : 'text'}
                  value={form.value}
                  onChange={(e) => setForm((p) => ({ ...p, value: e.target.value }))}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">描述</label>
                <input
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setShowCreate(false)}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                onClick={handleCreate}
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
