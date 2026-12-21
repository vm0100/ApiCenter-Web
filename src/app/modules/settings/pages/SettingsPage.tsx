import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { ApiError, setAdminSecret } from '@/app/core/http/client';
import {
  getRuntimeSettings,
  updateAdminSecret,
  updateRuntimeSettings,
} from '@/app/modules/settings/api';
import {
  AdminSecretPanel,
  type AdminSecretErrors,
} from '@/app/modules/settings/components/AdminSecretPanel';
import {
  ResponseTemplatesPanel,
  type ActiveTemplateKind,
  type ResponseTemplateErrors,
} from '@/app/modules/settings/components/ResponseTemplatesPanel';
import {
  RuntimeSecurityPanel,
  type RuntimeSecurityErrors,
} from '@/app/modules/settings/components/RuntimeSecurityPanel';
import { Button } from '@/app/shared/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/app/shared/components/ui/tabs';
import { toast } from '@/app/shared/lib/toast';
import type {
  ApiResponseTemplateSpec,
  ErrorTemplateSpec,
  RuntimeSettingsDto,
} from '@/app/shared/types/apicenter';

type SettingsTab = 'runtime' | 'templates' | 'secret';

function resolveApiTemplate(s: RuntimeSettingsDto): ApiResponseTemplateSpec {
  return s.defaultApiTemplate ?? s.templateDefaults.apiTemplate;
}

function resolveErrorTemplate(s: RuntimeSettingsDto): ErrorTemplateSpec {
  return s.defaultErrorTemplate ?? s.templateDefaults.errorTemplate;
}

export function SettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('runtime');
  const [activeTemplate, setActiveTemplate] = useState<ActiveTemplateKind>('api');
  const [settings, setSettings] = useState<RuntimeSettingsDto | null>(null);
  const [currentSecret, setCurrentSecret] = useState('');
  const [newSecret, setNewSecret] = useState('');
  const [confirmSecret, setConfirmSecret] = useState('');
  const [saving, setSaving] = useState(false);

  const [runtimeErrors, setRuntimeErrors] = useState<RuntimeSecurityErrors>({});
  const [templateErrors, setTemplateErrors] = useState<ResponseTemplateErrors>({});
  const [secretErrors, setSecretErrors] = useState<AdminSecretErrors>({});

  const load = async () => {
    try {
      const s = await getRuntimeSettings();
      setSettings({
        ...s,
        defaultApiTemplate: s.defaultApiTemplate ?? { ...s.templateDefaults.apiTemplate },
        defaultErrorTemplate: s.defaultErrorTemplate ?? { ...s.templateDefaults.errorTemplate },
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
      await updateRuntimeSettings({
        defaultApiTemplate: next.defaultApiTemplate,
        defaultErrorTemplate: next.defaultErrorTemplate,
        blockPrivateNetworks: next.blockPrivateNetworks,
        allowedOutboundCidrs: next.allowedOutboundCidrs,
        blockedCidrs: next.blockedCidrs,
        maxRedirects: next.maxRedirects,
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
    const nextErrors: RuntimeSecurityErrors = {};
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
    const nextErrors: ResponseTemplateErrors = {};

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
    const nextErrors: AdminSecretErrors = {};
    const trimmedCurrent = currentSecret.trim();
    const trimmed = newSecret.trim();
    if (!trimmedCurrent) {
      nextErrors.currentSecret = '请输入旧管理密钥';
    }
    if (trimmed.length < 8) {
      nextErrors.newSecret = '管理密钥长度不能少于 8 位字符';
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
      await updateAdminSecret(trimmedCurrent, trimmed);
      setAdminSecret(trimmed, true);
      setCurrentSecret('');
      setNewSecret('');
      setConfirmSecret('');
      toast.success('管理密钥已更新，当前会话已同步生效');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (e instanceof ApiError && e.code === 'COMMON_VALIDATION_FAILED' && msg.includes('旧管理密钥')) {
        setSecretErrors({ currentSecret: msg });
      }
      toast.error(msg);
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

  const saveDisabled = saving || ((activeTab === 'runtime' || activeTab === 'templates') && !settings);

  return (
    <div className="flex h-full w-full flex-col bg-card">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-5">
        <div className="flex h-full items-center gap-6">
          <h1 className="text-sm font-semibold whitespace-nowrap text-foreground">参数设置</h1>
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
          <RuntimeSecurityPanel
            settings={settings}
            errors={runtimeErrors}
            onChange={setSettings}
            onClearError={(field) => setRuntimeErrors((prev) => ({ ...prev, [field]: undefined }))}
          />
        ))}

      {activeTab === 'templates' &&
        (!settings ? (
          <div className="flex min-h-0 flex-1 items-center justify-center text-xs text-muted-foreground">
            正在加载配置...
          </div>
        ) : (
          <ResponseTemplatesPanel
            activeTemplate={activeTemplate}
            onActiveTemplateChange={setActiveTemplate}
            apiTemplate={resolveApiTemplate(settings)}
            errorTemplate={resolveErrorTemplate(settings)}
            templateDefaults={settings.templateDefaults}
            errors={templateErrors}
            onUpdateApiTemplate={updateApiTemplate}
            onUpdateErrorTemplate={updateErrorTemplate}
            onResetApiTemplate={() => {
              updateApiTemplate({ ...settings.templateDefaults.apiTemplate });
              setTemplateErrors((prev) => ({
                ...prev,
                apiHttpStatus: undefined,
                apiBodyTemplate: undefined,
              }));
            }}
            onResetErrorTemplate={() => {
              updateErrorTemplate({ ...settings.templateDefaults.errorTemplate });
              setTemplateErrors((prev) => ({
                ...prev,
                errorForceHttpStatus: undefined,
                errorBodyTemplate: undefined,
              }));
            }}
            onClearError={(field) => setTemplateErrors((prev) => ({ ...prev, [field]: undefined }))}
          />
        ))}

      {activeTab === 'secret' && (
        <AdminSecretPanel
          currentSecret={currentSecret}
          newSecret={newSecret}
          confirmSecret={confirmSecret}
          errors={secretErrors}
          onCurrentSecretChange={setCurrentSecret}
          onNewSecretChange={setNewSecret}
          onConfirmSecretChange={setConfirmSecret}
          onClearError={(field) => setSecretErrors((prev) => ({ ...prev, [field]: undefined }))}
          onSubmit={() => {
            void updateSecret();
          }}
        />
      )}
    </div>
  );
}
