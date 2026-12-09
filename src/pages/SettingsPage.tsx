import { useEffect, useState } from 'react';
import { KeyRound, Save, ShieldCheck } from 'lucide-react';
import { apiRequest, setAdminSecret } from '../api/client';
import { LightCodeEditor } from '../components/common/LightCodeEditor';
import type { RuntimeSettingsDto } from '../types/apicenter';

export function SettingsPage() {
  const [settings, setSettings] = useState<RuntimeSettingsDto | null>(null);
  const [newSecret, setNewSecret] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    const s = await apiRequest<RuntimeSettingsDto>('/settings/runtime');
    setSettings(s);
  };

  useEffect(() => {
    load();
  }, []);

  const saveRuntime = async () => {
    if (!settings) return;
    await apiRequest('/settings/runtime', {
      method: 'PUT',
      body: {
        defaultErrorTemplate: settings.defaultErrorTemplate,
        blockPrivateNetworks: settings.blockPrivateNetworks,
        allowedOutboundCidrs: settings.allowedOutboundCidrs,
        blockedCidrs: settings.blockedCidrs,
        maxRedirects: settings.maxRedirects,
      },
    });
    setNotice('参数配置已保存');
    setTimeout(() => setNotice(null), 2500);
    load();
  };

  const updateSecret = async () => {
    if (newSecret.trim().length < 6) return;
    await apiRequest('/settings/admin-secret', {
      method: 'PUT',
      body: { newSecret: newSecret.trim() },
    });
    setAdminSecret(newSecret.trim(), true);
    setNewSecret('');
    setNotice('管理密钥已更新');
    setTimeout(() => setNotice(null), 2500);
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#f8fafc]">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4">
        <h1 className="text-sm font-semibold text-slate-900">参数设置</h1>
        {settings && (
          <button
            type="button"
            onClick={saveRuntime}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#2563eb] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Save className="h-3.5 w-3.5" />
            保存配置
          </button>
        )}
      </header>

      {notice && (
        <div className="shrink-0 border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-700">
          {notice}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {settings && (
            <section className="rounded-lg border border-slate-200 bg-white p-5 text-xs lg:col-span-7">
              <div className="mb-4 flex items-center gap-1.5 border-b border-slate-100 pb-3">
                <ShieldCheck className="h-4 w-4 text-[#2563eb]" />
                <h2 className="text-xs font-semibold text-slate-900">全局错误模板与 SSRF 防护</h2>
              </div>

              <div className="space-y-4">
                <label className="flex items-center gap-2 text-slate-700">
                  <input
                    type="checkbox"
                    checked={settings.blockPrivateNetworks}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        blockPrivateNetworks: e.target.checked,
                      })
                    }
                  />
                  <span>严格 SSRF 防护（阻断内网 CIDR 访问）</span>
                </label>

                <div>
                  <label className="mb-1.5 block font-medium text-slate-700">放行出站 CIDR 白名单</label>
                  <input
                    value={settings.allowedOutboundCidrs.join(', ')}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        allowedOutboundCidrs: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 font-mono focus:border-[#3b82f6] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-medium text-slate-700">阻断 CIDR 列表</label>
                  <input
                    value={settings.blockedCidrs.join(', ')}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        blockedCidrs: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 font-mono focus:border-[#3b82f6] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-medium text-slate-700">最大重定向次数 (maxRedirects)</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={settings.maxRedirects}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        maxRedirects: Number(e.target.value),
                      })
                    }
                    className="w-32 rounded-md border border-slate-200 bg-white px-3 py-1.5 font-mono focus:border-[#3b82f6] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-medium text-slate-700">默认错误响应模板</label>
                  <LightCodeEditor
                    value={settings.defaultErrorTemplate?.bodyTemplate ?? ''}
                    onChange={(val) =>
                      setSettings({
                        ...settings,
                        defaultErrorTemplate: {
                          enabled: settings.defaultErrorTemplate?.enabled ?? true,
                          forceHttpStatus: settings.defaultErrorTemplate?.forceHttpStatus ?? null,
                          contentType: settings.defaultErrorTemplate?.contentType ?? 'application/json',
                          bodyTemplate: val,
                        },
                      })
                    }
                    headerTitle="defaultErrorTemplate"
                    language="JSON"
                    rows={5}
                  />
                </div>
              </div>
            </section>
          )}

          <section className="rounded-lg border border-slate-200 bg-white p-5 text-xs lg:col-span-5">
            <div className="mb-4 flex items-center gap-1.5 border-b border-slate-100 pb-3">
              <KeyRound className="h-4 w-4 text-[#2563eb]" />
              <h2 className="text-xs font-semibold text-slate-900">控制面密钥 (X-Admin-Secret)</h2>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block font-medium text-slate-700">新管理密钥</label>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={newSecret}
                    onChange={(e) => setNewSecret(e.target.value)}
                    placeholder="至少 6 位字符"
                    className="flex-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 focus:border-[#3b82f6] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={updateSecret}
                    disabled={newSecret.trim().length < 6}
                    className="rounded-md border border-blue-200 bg-blue-50 px-4 py-1.5 font-medium text-[#2563eb] hover:bg-blue-100 disabled:opacity-40"
                  >
                    更新
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
