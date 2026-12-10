import { useEffect, useState } from 'react';
import { KeyRound, Save, ShieldCheck } from 'lucide-react';
import { apiRequest, setAdminSecret } from '@/app/core/http/client';
import { LightCodeEditor } from '@/app/shared/components/editor/LightCodeEditor';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { Separator } from '@/app/shared/components/ui/separator';
import { Switch } from '@/app/shared/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/app/shared/components/ui/tabs';
import { toast } from '@/app/shared/lib/toast';
import type { RuntimeSettingsDto } from '@/app/shared/types/apicenter';

type SettingsTab = 'runtime' | 'secret';

export function SettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('runtime');
  const [settings, setSettings] = useState<RuntimeSettingsDto | null>(null);
  const [newSecret, setNewSecret] = useState('');
  const [confirmSecret, setConfirmSecret] = useState('');
  const [saving, setSaving] = useState(false);

  const [runtimeErrors, setRuntimeErrors] = useState<{ maxRedirects?: string; bodyTemplate?: string }>({});
  const [secretErrors, setSecretErrors] = useState<{ newSecret?: string; confirmSecret?: string }>({});

  const load = async () => {
    try {
      const s = await apiRequest<RuntimeSettingsDto>('/settings/runtime');
      setSettings(s);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    load();
  }, []);

  const saveRuntime = async () => {
    if (!settings) return;
    const nextErrors: { maxRedirects?: string; bodyTemplate?: string } = {};
    if (Number.isNaN(settings.maxRedirects) || settings.maxRedirects < 0 || settings.maxRedirects > 10) {
      nextErrors.maxRedirects = '最大重定向次数须为 0 至 10 之间的整数';
    }
    const tpl = settings.defaultErrorTemplate?.bodyTemplate ?? '';
    if (tpl.trim()) {
      try {
        JSON.parse(tpl);
      } catch {
        nextErrors.bodyTemplate = '默认错误响应模板须为合法 JSON 结构';
      }
    }
    if (Object.keys(nextErrors).length > 0) {
      setRuntimeErrors(nextErrors);
      return;
    }

    setRuntimeErrors({});
    setSaving(true);
    try {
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
      toast.success('参数配置已保存');
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const updateSecret = async () => {
    const nextErrors: { newSecret?: string; confirmSecret?: string } = {};
    const trimmed = newSecret.trim();
    if (trimmed.length < 6) {
      nextErrors.newSecret = '管理密钥长度不能少于 6 位字符';
    }
    if (confirmSecret.trim() !== trimmed) {
      nextErrors.confirmSecret = '两次输入的管理密钥不一致';
    }
    if (Object.keys(nextErrors).length > 0) {
      setSecretErrors(nextErrors);
      return;
    }

    setSecretErrors({});
    setSaving(true);
    try {
      await apiRequest('/settings/admin-secret', {
        method: 'PUT',
        body: { newSecret: trimmed },
      });
      setAdminSecret(trimmed, true);
      setNewSecret('');
      setConfirmSecret('');
      toast.success('管理密钥已更新，当前会话已同步生效');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-card">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-5">
        <div className="flex h-full items-center gap-4">
          <h1 className="text-sm font-semibold whitespace-nowrap text-foreground">参数设置</h1>
          <Separator orientation="vertical" className="h-4" />
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as SettingsTab)} className="h-full">
            <TabsList variant="line" className="h-full gap-5">
              <TabsTrigger value="runtime">运行与安全</TabsTrigger>
              <TabsTrigger value="secret">管理密钥</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {activeTab === 'runtime' && settings && (
          <Button type="button" disabled={saving} onClick={saveRuntime}>
            <Save className="h-3.5 w-3.5" />
            {saving ? '保存中...' : '保存配置'}
          </Button>
        )}
      </header>

      {activeTab === 'runtime' ? (
        !settings ? (
          <div className="flex min-h-0 flex-1 items-center justify-center text-xs text-muted-foreground">
            正在加载配置...
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-border overflow-y-auto text-xs lg:grid-cols-12 lg:divide-x lg:divide-y-0 lg:overflow-hidden">
            <section className="space-y-6 p-6 lg:col-span-5 lg:overflow-y-auto">
              <div className="flex items-start gap-2.5 border-b border-border/70 pb-4">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-foreground">出站网络与 SSRF 防护</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    控制流程内 HTTP 请求与连接器探活的出站策略、内网阻断与重定向深度。
                  </p>
                </div>
              </div>

              <div className="space-y-5">
                <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/20 px-4 py-3">
                  <div>
                    <Label htmlFor="ssrf-guard-switch" className="text-xs font-medium text-foreground">
                      SSRF 防护
                    </Label>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      开启后自动阻断命中内网保留网段的出站 HTTP 请求
                    </p>
                  </div>
                  <Switch
                    id="ssrf-guard-switch"
                    checked={settings.blockPrivateNetworks}
                    onCheckedChange={(checked) =>
                      setSettings({
                        ...settings,
                        blockPrivateNetworks: Boolean(checked),
                      })
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="allowed-cidrs-input" className="text-foreground">
                    放行 CIDR 白名单
                  </Label>
                  <Input
                    id="allowed-cidrs-input"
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
                    placeholder="多个网段以逗号分隔，例如 10.0.0.0/8"
                    className="font-mono"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    白名单优先级高于内网阻断，留空则不额外放行私有网段
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="blocked-cidrs-input" className="text-foreground">
                    阻断 CIDR 列表
                  </Label>
                  <Input
                    id="blocked-cidrs-input"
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
                    placeholder="逗号分隔"
                    className="font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="max-redirects-input" className="text-foreground">
                    最大重定向次数
                  </Label>
                  <Input
                    id="max-redirects-input"
                    type="number"
                    min={0}
                    max={10}
                    aria-invalid={Boolean(runtimeErrors.maxRedirects)}
                    value={settings.maxRedirects}
                    onChange={(e) => {
                      setSettings({
                        ...settings,
                        maxRedirects: Number(e.target.value),
                      });
                      if (runtimeErrors.maxRedirects) {
                        setRuntimeErrors((p) => ({ ...p, maxRedirects: undefined }));
                      }
                    }}
                    className="w-36 font-mono tabular-nums"
                  />
                  {runtimeErrors.maxRedirects ? (
                    <p className="text-[11px] text-destructive">{runtimeErrors.maxRedirects}</p>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">允许范围 0 – 10，设为 0 表示禁止 3xx 跳转</p>
                  )}
                </div>
              </div>
            </section>

            <section className="flex min-h-[360px] flex-col p-6 lg:col-span-7 lg:min-h-0">
              <div className="mb-3 shrink-0">
                <h2 className="text-sm font-semibold text-foreground">默认错误响应模板</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  当服务编排未显式捕获异常时，运行时将按以下 JSON 模板返回统一错误报文（支持{' '}
                  <span className="font-mono text-foreground">{'{{error.code}}'}</span>、
                  <span className="font-mono text-foreground">{'{{error.message}}'}</span>、
                  <span className="font-mono text-foreground">{'{{traceId}}'}</span> 变量）。
                </p>
              </div>
              <div className="flex min-h-0 flex-1 flex-col gap-1.5">
                <LightCodeEditor
                  value={settings.defaultErrorTemplate?.bodyTemplate ?? ''}
                  onChange={(val) => {
                    setSettings({
                      ...settings,
                      defaultErrorTemplate: {
                        enabled: settings.defaultErrorTemplate?.enabled ?? true,
                        forceHttpStatus: settings.defaultErrorTemplate?.forceHttpStatus ?? null,
                        contentType: settings.defaultErrorTemplate?.contentType ?? 'application/json',
                        bodyTemplate: val,
                      },
                    });
                    if (runtimeErrors.bodyTemplate) {
                      setRuntimeErrors((p) => ({ ...p, bodyTemplate: undefined }));
                    }
                  }}
                  headerTitle="defaultErrorTemplate.json"
                  language="JSON"
                  fillHeight
                  className={runtimeErrors.bodyTemplate ? 'border-destructive' : undefined}
                />
                {runtimeErrors.bodyTemplate && (
                  <p className="shrink-0 text-[11px] text-destructive">{runtimeErrors.bodyTemplate}</p>
                )}
              </div>
            </section>
          </div>
        )
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-border overflow-y-auto text-xs lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          <section className="space-y-5 p-6 lg:col-span-5">
            <div className="flex items-start gap-2.5 border-b border-border/70 pb-4">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <KeyRound className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-foreground">控制面管理密钥</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  用于保护编排发布、连接配置、脚本库与全局变量等管理接口（请求头{' '}
                  <span className="font-mono text-foreground">X-Admin-Secret</span>）。
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="new-admin-secret" className="text-foreground">
                  新管理密钥 <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="new-admin-secret"
                  type="password"
                  aria-invalid={Boolean(secretErrors.newSecret)}
                  value={newSecret}
                  onChange={(e) => {
                    setNewSecret(e.target.value);
                    if (secretErrors.newSecret) setSecretErrors((p) => ({ ...p, newSecret: undefined }));
                  }}
                  placeholder="至少 6 位字符，建议包含字母与数字"
                />
                {secretErrors.newSecret && (
                  <p className="text-[11px] text-destructive">{secretErrors.newSecret}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirm-admin-secret" className="text-foreground">
                  确认新密钥 <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="confirm-admin-secret"
                  type="password"
                  aria-invalid={Boolean(secretErrors.confirmSecret)}
                  value={confirmSecret}
                  onChange={(e) => {
                    setConfirmSecret(e.target.value);
                    if (secretErrors.confirmSecret) {
                      setSecretErrors((p) => ({ ...p, confirmSecret: undefined }));
                    }
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && updateSecret()}
                  placeholder="再次输入新管理密钥"
                />
                {secretErrors.confirmSecret && (
                  <p className="text-[11px] text-destructive">{secretErrors.confirmSecret}</p>
                )}
              </div>

              <div className="pt-1">
                <Button type="button" onClick={updateSecret} disabled={saving}>
                  <Save className="h-3.5 w-3.5" />
                  {saving ? '更新中...' : '更新管理密钥'}
                </Button>
              </div>
            </div>
          </section>

          <section className="space-y-4 bg-muted/20 p-6 lg:col-span-7">
            <h3 className="text-xs font-semibold text-foreground">安全与轮换说明</h3>
            <ul className="space-y-2.5 text-xs leading-relaxed text-muted-foreground">
              <li className="rounded-lg border border-border bg-card px-4 py-3">
                <span className="font-medium text-foreground">即时生效：</span>
                更新成功后，当前浏览器会话会自动写入最新密钥，其他已登录终端在下次调用管理接口时需重新输入新密钥解锁。
              </li>
              <li className="rounded-lg border border-border bg-card px-4 py-3">
                <span className="font-medium text-foreground">与开放 API Key 隔离：</span>
                管理密钥仅用于控制台管理面接口（<span className="font-mono text-foreground">/api/v1/admin/*</span>），不影响数据面开放 API Key 的调用鉴权。
              </li>
              <li className="rounded-lg border border-border bg-card px-4 py-3">
                <span className="font-medium text-foreground">定期轮换建议：</span>
                当团队成员权限变更或密钥泄露风险发生时，建议立即轮换长度不少于 12 位的随机密钥。
              </li>
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
