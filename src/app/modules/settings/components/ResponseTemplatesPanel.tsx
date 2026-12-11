import { useRef } from 'react';
import { AlertTriangle, Braces, RotateCcw } from 'lucide-react';
import { LightCodeEditor } from '@/app/shared/components/editor/LightCodeEditor';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { Switch } from '@/app/shared/components/ui/switch';
import type {
  ApiResponseTemplateSpec,
  ErrorTemplateSpec,
  RuntimeTemplateDefaultsDto,
} from '@/app/shared/types/apicenter';

export type ActiveTemplateKind = 'api' | 'error';

export interface ResponseTemplateErrors {
  apiHttpStatus?: string;
  apiBodyTemplate?: string;
  errorForceHttpStatus?: string;
  errorBodyTemplate?: string;
}

interface ResponseTemplatesPanelProps {
  activeTemplate: ActiveTemplateKind;
  onActiveTemplateChange: (kind: ActiveTemplateKind) => void;
  apiTemplate: ApiResponseTemplateSpec;
  errorTemplate: ErrorTemplateSpec;
  templateDefaults: RuntimeTemplateDefaultsDto;
  errors: ResponseTemplateErrors;
  onUpdateApiTemplate: (patch: Partial<ApiResponseTemplateSpec>) => void;
  onUpdateErrorTemplate: (patch: Partial<ErrorTemplateSpec>) => void;
  onResetApiTemplate: () => void;
  onResetErrorTemplate: () => void;
  onClearError: (field: keyof ResponseTemplateErrors) => void;
}

export function ResponseTemplatesPanel({
  activeTemplate,
  onActiveTemplateChange,
  apiTemplate,
  errorTemplate,
  templateDefaults,
  errors,
  onUpdateApiTemplate,
  onUpdateErrorTemplate,
  onResetApiTemplate,
  onResetErrorTemplate,
  onClearError,
}: ResponseTemplatesPanelProps) {
  const templateInsertRef = useRef<((text: string) => void) | null>(null);

  const isApiFocused = activeTemplate === 'api';
  const apiHasError = Boolean(errors.apiHttpStatus || errors.apiBodyTemplate);
  const errorHasError = Boolean(errors.errorForceHttpStatus || errors.errorBodyTemplate);

  const cards = [
    {
      kind: 'api' as const,
      title: 'API 响应模板',
      subtitle: `HTTP ${apiTemplate.httpStatus} · ${apiTemplate.contentType}`,
      enabled: apiTemplate.enabled,
      hasError: apiHasError,
      iconBg: 'bg-emerald-50 text-emerald-600',
      Icon: Braces,
    },
    {
      kind: 'error' as const,
      title: '错误响应模板',
      subtitle: `${errorTemplate.forceHttpStatus ? `HTTP ${errorTemplate.forceHttpStatus}` : '透传异常状态码'} · ${errorTemplate.contentType}`,
      enabled: errorTemplate.enabled,
      hasError: errorHasError,
      iconBg: 'bg-rose-50 text-rose-600',
      Icon: AlertTriangle,
    },
  ];

  const activeSpec = isApiFocused
    ? {
        editorKey: 'tpl-editor-api',
        title: 'API 响应模板',
        enabledId: 'api-template-enabled',
        enabledLabel: '启用 API 响应模板',
        enabled: apiTemplate.enabled,
        onEnabledChange: (checked: boolean) => onUpdateApiTemplate({ enabled: checked }),
        statusId: 'api-template-status',
        statusLabel: '默认 HTTP 状态码',
        statusValue: apiTemplate.httpStatus as number | '',
        statusPlaceholder: undefined as string | undefined,
        statusWidthClass: 'w-28',
        statusError: errors.apiHttpStatus,
        onStatusChange: (raw: string) => {
          onUpdateApiTemplate({ httpStatus: Number(raw) });
          if (errors.apiHttpStatus) onClearError('apiHttpStatus');
        },
        ctId: 'api-template-ct',
        contentType: apiTemplate.contentType,
        onContentTypeChange: (v: string) => onUpdateApiTemplate({ contentType: v }),
        vars: templateDefaults.apiTemplateVars,
        onReset: onResetApiTemplate,
        bodyTemplate: apiTemplate.bodyTemplate,
        bodyError: errors.apiBodyTemplate,
        onBodyChange: (val: string) => {
          onUpdateApiTemplate({ bodyTemplate: val });
          if (errors.apiBodyTemplate) onClearError('apiBodyTemplate');
        },
      }
    : {
        editorKey: 'tpl-editor-error',
        title: '错误响应模板',
        enabledId: 'error-template-enabled',
        enabledLabel: '启用错误响应模板',
        enabled: errorTemplate.enabled,
        onEnabledChange: (checked: boolean) => onUpdateErrorTemplate({ enabled: checked }),
        statusId: 'error-template-status',
        statusLabel: '强制 HTTP 状态码',
        statusValue: (errorTemplate.forceHttpStatus ?? '') as number | '',
        statusPlaceholder: '留空透传异常码',
        statusWidthClass: 'w-36',
        statusError: errors.errorForceHttpStatus,
        onStatusChange: (raw: string) => {
          const trimmed = raw.trim();
          onUpdateErrorTemplate({ forceHttpStatus: trimmed === '' ? null : Number(trimmed) });
          if (errors.errorForceHttpStatus) onClearError('errorForceHttpStatus');
        },
        ctId: 'error-template-ct',
        contentType: errorTemplate.contentType,
        onContentTypeChange: (v: string) => onUpdateErrorTemplate({ contentType: v }),
        vars: templateDefaults.errorTemplateVars,
        onReset: onResetErrorTemplate,
        bodyTemplate: errorTemplate.bodyTemplate,
        bodyError: errors.errorBodyTemplate,
        onBodyChange: (val: string) => {
          onUpdateErrorTemplate({ bodyTemplate: val });
          if (errors.errorBodyTemplate) onClearError('errorBodyTemplate');
        },
      };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-6 py-5 text-xs">
      <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-2">
        {cards.map(({ kind, title, subtitle, enabled, hasError, iconBg, Icon }) => {
          const focused = activeTemplate === kind;
          return (
            <button
              key={kind}
              type="button"
              aria-pressed={focused}
              onClick={() => onActiveTemplateChange(kind)}
              className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-colors ${
                focused
                  ? 'border-primary bg-primary/[0.04] ring-1 ring-primary/20'
                  : 'border-border bg-card hover:border-border/80 hover:bg-muted/30'
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconBg}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold text-foreground">{title}</span>
                    {hasError && <span className="h-1.5 w-1.5 rounded-full bg-destructive" aria-hidden />}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                    {subtitle}
                  </div>
                </div>
              </div>
              <span
                className={`inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium ${
                  enabled ? 'text-emerald-600' : 'text-muted-foreground'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    enabled ? 'bg-emerald-500' : 'bg-muted-foreground/50'
                  }`}
                />
                {enabled ? '已启用' : '已停用'}
              </span>
            </button>
          );
        })}
      </div>

      <section className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="flex shrink-0 flex-wrap items-end justify-between gap-3 rounded-lg border border-border bg-muted/20 px-4 py-3">
          <div className="flex flex-wrap items-end gap-4">
            <div className="flex h-8 items-center gap-2">
              <Switch
                id={activeSpec.enabledId}
                checked={activeSpec.enabled}
                onCheckedChange={(checked) => activeSpec.onEnabledChange(Boolean(checked))}
              />
              <Label htmlFor={activeSpec.enabledId} className="text-xs font-medium text-foreground">
                {activeSpec.enabledLabel}
              </Label>
            </div>

            <div className="space-y-1">
              <Label htmlFor={activeSpec.statusId} className="text-[11px] text-muted-foreground">
                {activeSpec.statusLabel}
              </Label>
              <Input
                id={activeSpec.statusId}
                type="number"
                min={100}
                max={599}
                aria-invalid={Boolean(activeSpec.statusError)}
                value={activeSpec.statusValue}
                onChange={(e) => activeSpec.onStatusChange(e.target.value)}
                placeholder={activeSpec.statusPlaceholder}
                className={`h-8 font-mono tabular-nums ${activeSpec.statusWidthClass}`}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor={activeSpec.ctId} className="text-[11px] text-muted-foreground">
                Content-Type
              </Label>
              <SelectField
                id={activeSpec.ctId}
                size="sm"
                value={activeSpec.contentType}
                onValueChange={activeSpec.onContentTypeChange}
                options={templateDefaults.contentTypeOptions}
                className="w-44 font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-muted-foreground">插入变量：</span>
            {activeSpec.vars.map((token) => (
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
              onClick={activeSpec.onReset}
              className="text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" />
              恢复默认
            </Button>
          </div>
        </div>

        {activeSpec.statusError && (
          <p className="shrink-0 text-[11px] text-destructive">{activeSpec.statusError}</p>
        )}

        <div className="flex min-h-0 flex-1 flex-col gap-1.5">
          <LightCodeEditor
            key={activeSpec.editorKey}
            value={activeSpec.bodyTemplate}
            onChange={activeSpec.onBodyChange}
            onInsertReady={(fn) => {
              templateInsertRef.current = fn;
            }}
            headerTitle={activeSpec.title}
            compactHeader
            language={activeSpec.contentType.includes('json') ? 'JSON' : 'Text'}
            fillHeight
            className={activeSpec.bodyError ? 'border-destructive' : undefined}
          />
          {activeSpec.bodyError && (
            <p className="shrink-0 text-[11px] text-destructive">{activeSpec.bodyError}</p>
          )}
        </div>
      </section>
    </div>
  );
}
