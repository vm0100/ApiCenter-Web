import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Braces,
  KeyRound,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest, setAdminSecret } from '@/app/core/http/client';
import { LightCodeEditor } from '@/app/shared/components/editor/LightCodeEditor';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { Separator } from '@/app/shared/components/ui/separator';
import { Switch } from '@/app/shared/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/app/shared/components/ui/tabs';
import { toast } from '@/app/shared/lib/toast';
import type {
  ApiResponseTemplateSpec,
  ErrorTemplateSpec,
  RuntimeSettingsDto,
} from '@/app/shared/types/apicenter';

type SettingsTab = 'runtime' | 'templates' | 'secret';
type ActiveTemplateKind = 'api' | 'error';

const CONTENT_TYPE_OPTIONS = [
  { value: 'application/json', label: 'application/json' },
  { value: 'text/plain', label: 'text/plain' },
  { value: 'application/xml', label: 'application/xml' },
];

const DEFAULT_API_TEMPLATE: ApiResponseTemplateSpec = {
  enabled: true,
  httpStatus: 200,
  contentType: 'application/json',
  bodyTemplate: JSON.stringify(
    { code: 0, message: 'ok', data: '{{data}}', traceId: '{{traceId}}' },
    null,
    2,
  ),
};

const DEFAULT_ERROR_TEMPLATE: ErrorTemplateSpec = {
  enabled: true,
  forceHttpStatus: null,
  contentType: 'application/json',
  bodyTemplate: JSON.stringify(
    { code: '{{error.code}}', message: '{{error.message}}', traceId: '{{traceId}}' },
    null,
    2,
  ),
};

const API_TEMPLATE_VARS = ['{{data}}', '{{traceId}}', '{{timestamp}}'];
const ERROR_TEMPLATE_VARS = ['{{error.code}}', '{{error.message}}', '{{traceId}}', '{{error.status}}'];

function resolveApiTemplate(s: RuntimeSettingsDto): ApiResponseTemplateSpec {
  return s.defaultApiTemplate ?? DEFAULT_API_TEMPLATE;
}

function resolveErrorTemplate(s: RuntimeSettingsDto): ErrorTemplateSpec {
  return s.defaultErrorTemplate ?? DEFAULT_ERROR_TEMPLATE;
}

export function SettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('runtime');
  const [activeTemplate, setActiveTemplate] = useState<ActiveTemplateKind>('api');
  const [settings, setSettings] = useState<RuntimeSettingsDto | null>(null);
  const [newSecret, setNewSecret] = useState('');
  const [confirmSecret, setConfirmSecret] = useState('');
  const [saving, setSaving] = useState(false);

  const [runtimeErrors, setRuntimeErrors] = useState<{ maxRedirects?: string }>({});
  const [templateErrors, setTemplateErrors] = useState<{
    apiHttpStatus?: string;
    apiBodyTemplate?: string;
    errorForceHttpStatus?: string;
    errorBodyTemplate?: string;
  }>({});
  const [secretErrors, setSecretErrors] = useState<{ newSecret?: string; confirmSecret?: string }>({});

  const templateInsertRef = useRef<((text: string) => void) | null>(null);

  const load = async () => {
    try {
      const s = await apiRequest<RuntimeSettingsDto>('/settings/runtime');
      setSettings({
        ...s,
        defaultApiTemplate: s.defaultApiTemplate ?? { ...DEFAULT_API_TEMPLATE },
        defaultErrorTemplate: s.defaultErrorTemplate ?? { ...DEFAULT_ERROR_TEMPLATE },
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    load();
  }, []);

  const persistRuntimeSettings = async (next: RuntimeSettingsDto, okMessage: string) => {
    setSaving(true);
    try {
      await apiRequest('/settings/runtime', {
        method: 'PUT',
        body: {
          defaultApiTemplate: next.defaultApiTemplate,
          defaultErrorTemplate: next.defaultErrorTemplate,
          blockPrivateNetworks: next.blockPrivateNetworks,
          allowedOutboundCidrs: next.allowedOutboundCidrs,
          blockedCidrs: next.blockedCidrs,
          maxRedirects: next.maxRedirects,
        },
      });
      toast.success(okMessage);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const saveRuntime = async () => {
    if (!settings) return;
    const nextErrors: { maxRedirects?: string } = {};
    if (Number.isNaN(settings.maxRedirects) || settings.maxRedirects < 0 || settings.maxRedirects > 10) {
      nextErrors.maxRedirects = '最大重定向次数须为 0 至 10 之间的整数';
    }
    if (Object.keys(nextErrors).length > 0) {
      setRuntimeErrors(nextErrors);
      return;
    }

    setRuntimeErrors({});
    await persistRuntimeSettings(settings, '运行与安全配置已保存');
  };

  const saveTemplates = async () => {
    if (!settings) return;
    const apiTpl = resolveApiTemplate(settings);
    const errTpl = resolveErrorTemplate(settings);
    const nextErrors: {
      apiHttpStatus?: string;
      apiBodyTemplate?: string;
      errorForceHttpStatus?: string;
      errorBodyTemplate?: string;
    } = {};

    if (!Number.isInteger(apiTpl.httpStatus) || apiTpl.httpStatus < 100 || apiTpl.httpStatus > 599) {
      nextErrors.apiHttpStatus = 'HTTP 状态码须为 100 – 599 的整数';
    }
    if (apiTpl.contentType.includes('json') && apiTpl.bodyTemplate.trim()) {
      try {
        JSON.parse(apiTpl.bodyTemplate);
      } catch {
        nextErrors.apiBodyTemplate = 'API 响应模板须为合法 JSON 结构';
      }
    }

    if (
      errTpl.forceHttpStatus !== null &&
      (!Number.isInteger(errTpl.forceHttpStatus) || errTpl.forceHttpStatus < 100 || errTpl.forceHttpStatus > 599)
    ) {
      nextErrors.errorForceHttpStatus = '强制 HTTP 状态码须为 100 – 599 的整数或留空';
    }
    if (errTpl.contentType.includes('json') && errTpl.bodyTemplate.trim()) {
      try {
        JSON.parse(errTpl.bodyTemplate);
      } catch {
        nextErrors.errorBodyTemplate = '错误响应模板须为合法 JSON 结构';
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setTemplateErrors(nextErrors);
      if (nextErrors.apiHttpStatus || nextErrors.apiBodyTemplate) {
        setActiveTemplate('api');
      } else if (nextErrors.errorForceHttpStatus || nextErrors.errorBodyTemplate) {
        setActiveTemplate('error');
      }
      return;
    }

    setTemplateErrors({});
    await persistRuntimeSettings(settings, '响应模板已保存');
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

  const handleHeaderSave = () => {
    if (activeTab === 'runtime') {
      void saveRuntime();
    } else if (activeTab === 'templates') {
      void saveTemplates();
    } else {
      void updateSecret();
    }
  };

  const saveDisabled = saving || ((activeTab === 'runtime' || activeTab === 'templates') && !settings);
  const apiTpl = settings ? resolveApiTemplate(settings) : DEFAULT_API_TEMPLATE;
  const errTpl = settings ? resolveErrorTemplate(settings) : DEFAULT_ERROR_TEMPLATE;

  const updateApiTemplate = (patch: Partial<ApiResponseTemplateSpec>) => {
    if (!settings) return;
    setSettings({
      ...settings,
      defaultApiTemplate: {
        ...resolveApiTemplate(settings),
        ...patch,
      },
    });
  };

  const updateErrorTemplate = (patch: Partial<ErrorTemplateSpec>) => {
    if (!settings) return;
    setSettings({
      ...settings,
      defaultErrorTemplate: {
        ...resolveErrorTemplate(settings),
        ...patch,
      },
    });
  };

  const isApiFocused = activeTemplate === 'api';
  const apiHasError = Boolean(templateErrors.apiHttpStatus || templateErrors.apiBodyTemplate);
  const errorHasError = Boolean(templateErrors.errorForceHttpStatus || templateErrors.errorBodyTemplate);

  return (
    <div className="flex h-full w-full flex-col bg-card">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-5">
        <div className="flex h-full items-center gap-4">
          <h1 className="text-sm font-semibold whitespace-nowrap text-foreground">参数设置</h1>
          <Separator orientation="vertical" className="h-4" />
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as SettingsTab)}
            className="h-full justify-center"
          >
            <TabsList
              variant="line"
              className="gap-5 group-data-[orientation=horizontal]/tabs:h-full"
            >
              <TabsTrigger value="runtime">运行与安全</TabsTrigger>
              <TabsTrigger value="templates">模板设置</TabsTrigger>
              <TabsTrigger value="secret">管理密钥</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <Button type="button" size="sm" disabled={saveDisabled} onClick={handleHeaderSave}>
          <Save className="h-3.5 w-3.5" />
          {saving ? '保存中...' : '保存'}
        </Button>
      </header>

      {activeTab === 'runtime' &&
        (!settings ? (
          <div className="flex min-h-0 flex-1 items-center justify-center text-xs text-muted-foreground">
            正在加载配置...
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 text-xs">
            <section className="w-full space-y-5">
              <div className="flex items-center gap-2.5 border-b border-border/70 pb-3.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <h2 className="text-sm font-semibold text-foreground">出站网络与 SSRF 防护</h2>
              </div>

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
                  className="font-mono tabular-nums"
                />
                {runtimeErrors.maxRedirects ? (
                  <p className="text-[11px] text-destructive">{runtimeErrors.maxRedirects}</p>
                ) : (
                  <p className="text-[11px] text-muted-foreground">允许范围 0 – 10，设为 0 表示禁止 3xx 跳转</p>
                )}
              </div>
            </section>
          </div>
        ))}

      {activeTab === 'templates' &&
        (!settings ? (
          <div className="flex min-h-0 flex-1 items-center justify-center text-xs text-muted-foreground">
            正在加载配置...
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-6 py-5 text-xs">
            <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                aria-pressed={isApiFocused}
                onClick={() => setActiveTemplate('api')}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-colors ${
                  isApiFocused
                    ? 'border-primary bg-primary/[0.04] ring-1 ring-primary/20'
                    : 'border-border bg-card hover:border-border/80 hover:bg-muted/30'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                    <Braces className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold text-foreground">API 响应模板</span>
                      {apiHasError && <span className="h-1.5 w-1.5 rounded-full bg-destructive" aria-hidden />}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                      HTTP {apiTpl.httpStatus} · {apiTpl.contentType}
                    </div>
                  </div>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium ${
                    apiTpl.enabled ? 'text-emerald-600' : 'text-muted-foreground'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      apiTpl.enabled ? 'bg-emerald-500' : 'bg-muted-foreground/50'
                    }`}
                  />
                  {apiTpl.enabled ? '已启用' : '已停用'}
                </span>
              </button>

              <button
                type="button"
                aria-pressed={!isApiFocused}
                onClick={() => setActiveTemplate('error')}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-colors ${
                  !isApiFocused
                    ? 'border-primary bg-primary/[0.04] ring-1 ring-primary/20'
                    : 'border-border bg-card hover:border-border/80 hover:bg-muted/30'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                    <AlertTriangle className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold text-foreground">错误响应模板</span>
                      {errorHasError && <span className="h-1.5 w-1.5 rounded-full bg-destructive" aria-hidden />}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                      {errTpl.forceHttpStatus ? `HTTP ${errTpl.forceHttpStatus}` : '透传异常状态码'} · {errTpl.contentType}
                    </div>
                  </div>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium ${
                    errTpl.enabled ? 'text-emerald-600' : 'text-muted-foreground'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      errTpl.enabled ? 'bg-emerald-500' : 'bg-muted-foreground/50'
                    }`}
                  />
                  {errTpl.enabled ? '已启用' : '已停用'}
                </span>
              </button>
            </div>

            {isApiFocused ? (
              <section className="flex min-h-0 flex-1 flex-col gap-3">
                <div className="flex shrink-0 flex-wrap items-end justify-between gap-3 rounded-lg border border-border bg-muted/20 px-4 py-3">
                  <div className="flex flex-wrap items-end gap-4">
                    <div className="flex h-8 items-center gap-2">
                      <Switch
                        id="api-template-enabled"
                        checked={apiTpl.enabled}
                        onCheckedChange={(checked) => updateApiTemplate({ enabled: Boolean(checked) })}
                      />
                      <Label htmlFor="api-template-enabled" className="text-xs font-medium text-foreground">
                        启用 API 响应模板
                      </Label>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="api-template-status" className="text-[11px] text-muted-foreground">
                        默认 HTTP 状态码
                      </Label>
                      <Input
                        id="api-template-status"
                        type="number"
                        min={100}
                        max={599}
                        aria-invalid={Boolean(templateErrors.apiHttpStatus)}
                        value={apiTpl.httpStatus}
                        onChange={(e) => {
                          updateApiTemplate({ httpStatus: Number(e.target.value) });
                          if (templateErrors.apiHttpStatus) {
                            setTemplateErrors((p) => ({ ...p, apiHttpStatus: undefined }));
                          }
                        }}
                        className="h-8 w-28 font-mono tabular-nums"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="api-template-ct" className="text-[11px] text-muted-foreground">
                        Content-Type
                      </Label>
                      <SelectField
                        id="api-template-ct"
                        size="sm"
                        value={apiTpl.contentType}
                        onValueChange={(v) => updateApiTemplate({ contentType: v })}
                        options={CONTENT_TYPE_OPTIONS}
                        className="w-44 font-mono"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-muted-foreground">插入变量：</span>
                    {API_TEMPLATE_VARS.map((token) => (
                      <button
                        key={token}
                        type="button"
                        onClick={() => templateInsertRef.current?.(token)}
                        className="cursor-pointer rounded border border-border bg-card px-2 py-1 font-mono text-[11px] text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
                      >
                        {token}
                      </button>
                    ))}
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        updateApiTemplate({ ...DEFAULT_API_TEMPLATE });
                        setTemplateErrors((p) => ({
                          ...p,
                          apiHttpStatus: undefined,
                          apiBodyTemplate: undefined,
                        }));
                      }}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <RotateCcw className="h-3 w-3" />
                      恢复默认
                    </Button>
                  </div>
                </div>

                {templateErrors.apiHttpStatus && (
                  <p className="shrink-0 text-[11px] text-destructive">{templateErrors.apiHttpStatus}</p>
                )}

                <div className="flex min-h-0 flex-1 flex-col gap-1.5">
                  <LightCodeEditor
                    key="tpl-editor-api"
                    value={apiTpl.bodyTemplate}
                    onChange={(val) => {
                      updateApiTemplate({ bodyTemplate: val });
                      if (templateErrors.apiBodyTemplate) {
                        setTemplateErrors((p) => ({ ...p, apiBodyTemplate: undefined }));
                      }
                    }}
                    onInsertReady={(fn) => {
                      templateInsertRef.current = fn;
                    }}
                    headerTitle="API 响应模板"
                    compactHeader
                    language={apiTpl.contentType.includes('json') ? 'JSON' : 'Text'}
                    fillHeight
                    className={templateErrors.apiBodyTemplate ? 'border-destructive' : undefined}
                  />
                  {templateErrors.apiBodyTemplate && (
                    <p className="shrink-0 text-[11px] text-destructive">{templateErrors.apiBodyTemplate}</p>
                  )}
                </div>
              </section>
            ) : (
              <section className="flex min-h-0 flex-1 flex-col gap-3">
                <div className="flex shrink-0 flex-wrap items-end justify-between gap-3 rounded-lg border border-border bg-muted/20 px-4 py-3">
                  <div className="flex flex-wrap items-end gap-4">
                    <div className="flex h-8 items-center gap-2">
                      <Switch
                        id="error-template-enabled"
                        checked={errTpl.enabled}
                        onCheckedChange={(checked) => updateErrorTemplate({ enabled: Boolean(checked) })}
                      />
                      <Label htmlFor="error-template-enabled" className="text-xs font-medium text-foreground">
                        启用错误响应模板
                      </Label>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="error-template-status" className="text-[11px] text-muted-foreground">
                        强制 HTTP 状态码
                      </Label>
                      <Input
                        id="error-template-status"
                        type="number"
                        min={100}
                        max={599}
                        aria-invalid={Boolean(templateErrors.errorForceHttpStatus)}
                        value={errTpl.forceHttpStatus ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          updateErrorTemplate({
                            forceHttpStatus: raw === '' ? null : Number(raw),
                          });
                          if (templateErrors.errorForceHttpStatus) {
                            setTemplateErrors((p) => ({ ...p, errorForceHttpStatus: undefined }));
                          }
                        }}
                        placeholder="留空透传异常码"
                        className="h-8 w-36 font-mono tabular-nums"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="error-template-ct" className="text-[11px] text-muted-foreground">
                        Content-Type
                      </Label>
                      <SelectField
                        id="error-template-ct"
                        size="sm"
                        value={errTpl.contentType}
                        onValueChange={(v) => updateErrorTemplate({ contentType: v })}
                        options={CONTENT_TYPE_OPTIONS}
                        className="w-44 font-mono"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-muted-foreground">插入变量：</span>
                    {ERROR_TEMPLATE_VARS.map((token) => (
                      <button
                        key={token}
                        type="button"
                        onClick={() => templateInsertRef.current?.(token)}
                        className="cursor-pointer rounded border border-border bg-card px-2 py-1 font-mono text-[11px] text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
                      >
                        {token}
                      </button>
                    ))}
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        updateErrorTemplate({ ...DEFAULT_ERROR_TEMPLATE });
                        setTemplateErrors((p) => ({
                          ...p,
                          errorForceHttpStatus: undefined,
                          errorBodyTemplate: undefined,
                        }));
                      }}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <RotateCcw className="h-3 w-3" />
                      恢复默认
                    </Button>
                  </div>
                </div>

                {templateErrors.errorForceHttpStatus && (
                  <p className="shrink-0 text-[11px] text-destructive">{templateErrors.errorForceHttpStatus}</p>
                )}

                <div className="flex min-h-0 flex-1 flex-col gap-1.5">
                  <LightCodeEditor
                    key="tpl-editor-error"
                    value={errTpl.bodyTemplate}
                    onChange={(val) => {
                      updateErrorTemplate({ bodyTemplate: val });
                      if (templateErrors.errorBodyTemplate) {
                        setTemplateErrors((p) => ({ ...p, errorBodyTemplate: undefined }));
                      }
                    }}
                    onInsertReady={(fn) => {
                      templateInsertRef.current = fn;
                    }}
                    headerTitle="错误响应模板"
                    compactHeader
                    language={errTpl.contentType.includes('json') ? 'JSON' : 'Text'}
                    fillHeight
                    className={templateErrors.errorBodyTemplate ? 'border-destructive' : undefined}
                  />
                  {templateErrors.errorBodyTemplate && (
                    <p className="shrink-0 text-[11px] text-destructive">{templateErrors.errorBodyTemplate}</p>
                  )}
                </div>
              </section>
            )}
          </div>
        ))}

      {activeTab === 'secret' && (
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 text-xs">
          <section className="w-full space-y-5">
            <div className="flex items-center gap-2.5 border-b border-border/70 pb-3.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <KeyRound className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-semibold text-foreground">控制面管理密钥</h2>
            </div>

            <div className="space-y-5">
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
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
