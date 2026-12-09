import { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { ApiKeyDto, CreateApiKeyResponse } from '../types/apicenter';

export function ApiKeysPage() {
  const [keys, setKeys] = useState<ApiKeyDto[]>([]);
  const [oneTimeSecret, setOneTimeSecret] = useState<{
    clientName: string;
    clientId: string;
    clientSecret: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [clientName, setClientName] = useState('');
  const [scopes, setScopes] = useState('sso:read, order:read');
  const [description, setDescription] = useState('');

  const load = async () => {
    setErrorMsg(null);
    try {
      const list = await apiRequest<ApiKeyDto[]>('/oauth-clients');
      setKeys(list);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    load();
  }, []);

  const copyText = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedField(key);
    setTimeout(() => setCopiedField((cur) => (cur === key ? null : cur)), 1600);
  };

  const handleCreate = async () => {
    if (!clientName.trim()) return;
    setErrorMsg(null);
    try {
      const created = await apiRequest<CreateApiKeyResponse>('/oauth-clients', {
        method: 'POST',
        body: {
          clientName: clientName.trim(),
          scopes: scopes
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          allowAllFlows: true,
          description: description.trim(),
        },
      });
      setOneTimeSecret({
        clientName: created.clientName,
        clientId: created.clientId,
        clientSecret: created.clientSecret || created.plainKey,
      });
      setShowCreate(false);
      setClientName('');
      setDescription('');
      load();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleRotate = async (k: ApiKeyDto) => {
    setErrorMsg(null);
    try {
      const rotated = await apiRequest<CreateApiKeyResponse>(
        `/oauth-clients/${encodeURIComponent(k.oauthClientId)}/rotate`,
        { method: 'POST' },
      );
      setOneTimeSecret({
        clientName: rotated.clientName,
        clientId: rotated.clientId,
        clientSecret: rotated.clientSecret || rotated.plainKey,
      });
      load();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleToggle = async (k: ApiKeyDto) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/oauth-clients/${encodeURIComponent(k.oauthClientId)}`, {
        method: 'PUT',
        ifMatch: k.rowVersion,
        body: {
          clientName: k.clientName,
          scopes: k.scopes,
          allowAllFlows: k.allowAllFlows,
          enabled: !k.enabled,
          expiresAt: k.expiresAt,
          description: k.description ?? '',
        },
      });
      load();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleDelete = async (k: ApiKeyDto) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/oauth-clients/${encodeURIComponent(k.oauthClientId)}`, {
        method: 'DELETE',
      });
      load();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-white">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 px-4">
        <h1 className="text-sm font-semibold text-slate-900">OAuth2 客户端 / API 凭证</h1>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#2563eb] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
        >
          <Plus className="h-3.5 w-3.5" />
          新建客户端
        </button>
      </header>

      {errorMsg && (
        <div className="shrink-0 border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      {oneTimeSecret && (
        <div className="shrink-0 border-b border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0">
              <div className="font-semibold">
                客户端「{oneTimeSecret.clientName}」密钥已生成（仅展示一次，请立即保存）
              </div>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11.5px]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-amber-700">clientId:</span>
                  <code className="rounded bg-white px-2 py-0.5 text-slate-800">{oneTimeSecret.clientId}</code>
                  <button
                    type="button"
                    onClick={() => copyText('once-id', oneTimeSecret.clientId)}
                    className="rounded p-1 hover:bg-amber-100"
                    title="复制 clientId"
                  >
                    {copiedField === 'once-id' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-amber-700">clientSecret:</span>
                  <code className="rounded bg-white px-2 py-0.5 text-slate-800">{oneTimeSecret.clientSecret}</code>
                  <button
                    type="button"
                    onClick={() => copyText('once-secret', oneTimeSecret.clientSecret)}
                    className="rounded p-1 hover:bg-amber-100"
                    title="复制 clientSecret"
                  >
                    {copiedField === 'once-secret' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOneTimeSecret(null)}
              className="shrink-0 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
            >
              我已保存
            </button>
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 z-10 border-b border-slate-200 bg-[#f8fafc] text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">客户端名称</th>
              <th className="px-4 py-2.5 font-medium">Client ID</th>
              <th className="px-4 py-2.5 font-medium">密钥前缀</th>
              <th className="px-4 py-2.5 font-medium">Scopes</th>
              <th className="px-4 py-2.5 font-medium">状态</th>
              <th className="px-4 py-2.5 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {keys.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-slate-400">
                  暂无 OAuth2 客户端
                </td>
              </tr>
            ) : (
              keys.map((k) => {
                const prefix = (k.secretPrefix || k.keyPrefix || '').replace(/\.+$/, '');
                return (
                  <tr key={k.oauthClientId} className="hover:bg-[#f8fbff]">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                        <KeyRound className="h-3.5 w-3.5 text-[#2563eb]" />
                        {k.clientName || k.keyName}
                      </div>
                      {k.description && <div className="text-[11px] text-slate-500">{k.description}</div>}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="inline-flex items-center gap-1.5">
                        <code className="rounded bg-[#f6f8fb] px-2 py-0.5 font-mono text-[11.5px] text-slate-700">
                          {k.clientId}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyText(`cid-${k.oauthClientId}`, k.clientId)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-[#2563eb]"
                          title="复制 Client ID"
                        >
                          {copiedField === `cid-${k.oauthClientId}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <code className="rounded bg-[#f6f8fb] px-2 py-0.5 font-mono text-[11.5px] text-slate-600">
                        {prefix ? `${prefix}••••••••` : '••••••••'}
                      </code>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-blue-700">
                      {k.scopes.join(', ') || '-'}
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => handleToggle(k)}
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                          k.enabled
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-slate-200 bg-slate-50 text-slate-500'
                        }`}
                      >
                        {k.enabled ? '已启用' : '已停用'}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleRotate(k)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
                          title="轮换密钥"
                        >
                          <RefreshCw className="h-3 w-3" />
                          轮换
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(k)}
                          className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="删除客户端"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 text-xs shadow-lg">
            <h2 className="text-sm font-semibold text-slate-900">新建 OAuth2 客户端</h2>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block font-medium text-slate-700">客户端名称 *</label>
                <input
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="业务门户调用方"
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 focus:border-[#3b82f6] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">Scopes（逗号分隔）</label>
                <input
                  value={scopes}
                  onChange={(e) => setScopes(e.target.value)}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono focus:border-[#3b82f6] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">备注</label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 focus:border-[#3b82f6] focus:outline-none"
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
