import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Bug,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { LightCodeEditor } from '@/app/shared/editor';
import { Button } from '@/app/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/shared/components/ui/dialog';
import { Input } from '@/app/shared/components/ui/input';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { Textarea } from '@/app/shared/components/ui/textarea';
import {
  buildInitialDebugDraft,
  buildPreviewUrl,
  buildSampleValueFromSchema,
  extractApiTriggerParamGroups,
  nextDebugRowId,
  validateAndBuildDebugPayload,
  type DebugBodyEditorMode,
  type DebugFormFieldRow,
  type DebugKvRow,
  type FlowDebugDraft,
  type FlowDebugPayload,
} from '@/app/shared/lib/debugParams';
import type {
  ApiParamDef,
  ApiTriggerNode,
  CronTriggerNode,
  DataSchemaType,
} from '@/app/shared/types/apicenter';

import type { DebugStreamEventFrame } from '../../api';

interface FlowDebugDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ApiTriggerNode | CronTriggerNode;
  initialEntryInput?: unknown;
  mode?: 'debug' | 'retry';
  running?: boolean;
  streamEvents?: DebugStreamEventFrame[];
  onConfirm: (payload: FlowDebugPayload) => Promise<void> | void;
}

const METHOD_BADGE_CLASS: Record<string, string> = {
  GET: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  POST: 'bg-blue-50 text-blue-700 border-blue-200',
  PUT: 'bg-amber-50 text-amber-700 border-amber-200',
  PATCH: 'bg-violet-50 text-violet-700 border-violet-200',
  DELETE: 'bg-red-50 text-red-700 border-red-200',
};

const PARAM_TYPE_OPTIONS: Array<{ value: ApiParamDef['dataType']; label: string }> = [
  { value: 'string', label: 'string' },
  { value: 'integer', label: 'integer' },
  { value: 'number', label: 'number' },
  { value: 'boolean', label: 'boolean' },
  { value: 'array', label: 'array' },
];

const BODY_FIELD_TYPE_OPTIONS: Array<{ value: DataSchemaType; label: string }> = [
  { value: 'string', label: 'string' },
  { value: 'integer', label: 'integer' },
  { value: 'number', label: 'number' },
  { value: 'boolean', label: 'boolean' },
  { value: 'object', label: 'object' },
  { value: 'array', label: 'array' },
];

const BODY_MODE_OPTIONS: Array<{ value: DebugBodyEditorMode; label: string }> = [
  { value: 'json', label: 'JSON' },
  { value: 'form', label: '表单' },
  { value: 'text', label: '文本框' },
];

function FlowDebugDialogBody({
  onOpenChange,
  trigger,
  initialEntryInput,
  mode = 'debug',
  running = false,
  streamEvents = [],
  onConfirm,
}: Omit<FlowDebugDialogProps, 'open'>) {
  const [draft, setDraft] = useState<FlowDebugDraft>(() =>
    buildInitialDebugDraft(trigger, initialEntryInput),
  );
  const [errors, setErrors] = useState<{
    path: Record<string, string>;
    query: Record<string, string>;
    header: Record<string, string>;
    body?: string;
  }>({ path: {}, query: {}, header: {} });
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});

  const apiGroups = useMemo(
    () => (trigger.type === 'api_trigger' ? extractApiTriggerParamGroups(trigger) : null),
    [trigger],
  );

  const hasBody = trigger.type === 'api_trigger' && trigger.config.body.mode !== 'none';

  const previewUrl = useMemo(() => {
    if (trigger.type !== 'api_trigger') return '';
    return buildPreviewUrl(trigger.config.path, draft.pathValues, draft.queryRows);
  }, [trigger, draft.pathValues, draft.queryRows]);

  const totalPathQueryCount = (apiGroups?.pathParams.length ?? 0) + draft.queryRows.length;

  const clearKeyError = (bucket: 'path' | 'query' | 'header', key: string) => {
    if (!errors[bucket][key]) return;
    setErrors((prev) => {
      const nextBucket = { ...prev[bucket] };
      delete nextBucket[key];
      return { ...prev, [bucket]: nextBucket };
    });
  };

  const clearBodyError = () => {
    if (errors.body) setErrors((prev) => ({ ...prev, body: undefined }));
  };

  const updatePathValue = (name: string, value: string) => {
    setDraft((prev) => ({
      ...prev,
      pathValues: { ...prev.pathValues, [name]: value },
    }));
    clearKeyError('path', name);
  };

  const updateQueryRow = (id: string, patch: Partial<DebugKvRow>) => {
    setDraft((prev) => ({
      ...prev,
      queryRows: prev.queryRows.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
    clearKeyError('query', id);
  };

  const addQueryRow = () => {
    setDraft((prev) => ({
      ...prev,
      queryRows: [
        ...prev.queryRows,
        {
          id: nextDebugRowId('q'),
          name: '',
          value: '',
          dataType: 'string',
          required: false,
          locked: false,
        },
      ],
    }));
  };

  const removeQueryRow = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      queryRows: prev.queryRows.filter((r) => r.id !== id),
    }));
    clearKeyError('query', id);
  };

  const updateHeaderRow = (id: string, patch: Partial<DebugKvRow>) => {
    setDraft((prev) => ({
      ...prev,
      headerRows: prev.headerRows.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
    clearKeyError('header', id);
  };

  const addHeaderRow = () => {
    setDraft((prev) => ({
      ...prev,
      headerRows: [
        ...prev.headerRows,
        {
          id: nextDebugRowId('h'),
          name: '',
          value: '',
          dataType: 'string',
          required: false,
          locked: false,
        },
      ],
    }));
  };

  const removeHeaderRow = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      headerRows: prev.headerRows.filter((r) => r.id !== id),
    }));
    clearKeyError('header', id);
  };

  const updateBodyFormRow = (id: string, patch: Partial<DebugFormFieldRow>) => {
    setDraft((prev) => ({
      ...prev,
      bodyFormRows: prev.bodyFormRows.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
    clearBodyError();
  };

  const addBodyFormRow = () => {
    setDraft((prev) => ({
      ...prev,
      bodyFormRows: [
        ...prev.bodyFormRows,
        {
          id: nextDebugRowId('bf'),
          name: '',
          value: '',
          dataType: 'string',
          required: false,
          locked: false,
        },
      ],
    }));
  };

  const removeBodyFormRow = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      bodyFormRows: prev.bodyFormRows.filter((r) => r.id !== id),
    }));
    clearBodyError();
  };

  const handleFillBodySample = () => {
    if (trigger.type !== 'api_trigger' || !trigger.config.body.schema) return;
    const sample = buildSampleValueFromSchema(trigger.config.body.schema);
    const jsonText = JSON.stringify(sample, null, 2);
    setDraft((prev) => ({
      ...prev,
      bodyJsonText: jsonText,
      bodyRawText: jsonText,
      bodyFormRows: prev.bodyFormRows.map((row) => {
        if (sample && typeof sample === 'object' && !Array.isArray(sample) && row.name in sample) {
          const val = (sample as Record<string, unknown>)[row.name];
          return {
            ...row,
            value:
              val === undefined || val === null
                ? ''
                : typeof val === 'string'
                  ? val
                  : JSON.stringify(val),
          };
        }
        return row;
      }),
    }));
    clearBodyError();
  };

  const handleSubmit = async () => {
    const result = validateAndBuildDebugPayload(trigger, draft);
    setErrors({
      path: result.pathErrors,
      query: result.queryErrors,
      header: result.headerErrors,
      body: result.bodyError,
    });

    if (!result.ok || !result.payload) {
      return;
    }

    await onConfirm(result.payload);
  };

  const isRetry = mode === 'retry';
  const titleText = isRetry ? '重试执行' : '调试编排';
  const isCron = trigger.type === 'cron_trigger';

  return (
    <DialogContent className={isCron ? 'sm:max-w-md' : 'sm:max-w-2xl'}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isRetry ? (
              <RotateCcw className="h-4 w-4 text-primary" />
            ) : (
              <Bug className="h-4 w-4 text-primary" />
            )}
            <span>{titleText}</span>
            {trigger.name.trim() && (
              <span className="truncate font-normal text-muted-foreground">· {trigger.name}</span>
            )}
          </DialogTitle>
        </DialogHeader>

        {trigger.type === 'cron_trigger' ? (
          <div className="space-y-3 px-5 py-4 text-xs">
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 font-mono text-xs">
              <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700">
                <Clock className="h-3 w-3" />
                CRON
              </span>
              <span className="font-semibold text-foreground">{trigger.config.cronExpression}</span>
              <span className="text-border">·</span>
              <span className="text-muted-foreground">{trigger.config.timeZone}</span>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              确认后将立即触发执行一次当前定时编排，并跳转至运行回放查看执行明细。
            </p>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="shrink-0 border-b border-border bg-muted/25 px-5 py-3">
              <div
                data-testid="debug-url-preview"
                className="flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-xs"
              >
                <span
                  className={`shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-semibold ${
                    METHOD_BADGE_CLASS[trigger.config.method] ??
                    'border-border bg-muted text-foreground'
                  }`}
                >
                  {trigger.config.method}
                </span>
                <span className="min-w-0 flex-1 truncate text-foreground" title={previewUrl}>
                  {previewUrl}
                </span>
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4 text-xs">
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">
                    Header 请求头
                    <span className="ml-1.5 font-mono text-[11px] font-normal text-muted-foreground">
                      ({draft.headerRows.length})
                    </span>
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={addHeaderRow}
                    className="text-primary hover:bg-primary/10 hover:text-primary"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    添加 Header
                  </Button>
                </div>

                {draft.headerRows.length === 0 ? (
                  <div className="flex items-center justify-between rounded-lg border border-dashed border-border px-3.5 py-2.5 text-[11px] text-muted-foreground">
                    <span>暂无请求头，可按需添加 Header（如 Authorization、X-Trace-Id）</span>
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-lg border border-border">
                    <div className="grid grid-cols-[180px_1fr_28px] items-center gap-2 border-b border-border bg-muted/40 px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
                      <span>Header 名称</span>
                      <span>值</span>
                      <span className="sr-only">操作</span>
                    </div>
                    <div className="divide-y divide-border/70">
                      {draft.headerRows.map((row) => {
                        const err = errors.header[row.id];
                        const isMasked = Boolean(row.secret && !revealedSecrets[row.id]);
                        return (
                          <div
                            key={row.id}
                            className="grid grid-cols-[180px_1fr_28px] items-start gap-2 px-3 py-2"
                          >
                            {row.locked ? (
                              <div className="min-w-0 pt-1">
                                <div className="flex items-center gap-1 font-mono text-xs font-medium text-foreground">
                                  <span className="truncate">{row.name}</span>
                                  {row.required && <span className="text-destructive">*</span>}
                                </div>
                                {row.description && (
                                  <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                    {row.description}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <Input
                                aria-label="自定义 Header 名称"
                                value={row.name}
                                onChange={(e) =>
                                  updateHeaderRow(row.id, { name: e.target.value })
                                }
                                placeholder="例如 X-Request-Source"
                                className="h-8 font-mono text-xs"
                              />
                            )}

                            <div className="space-y-1">
                              <div className="relative flex items-center">
                                <Input
                                  aria-label={
                                    row.name ? `Header ${row.name}` : '自定义 Header 值'
                                  }
                                  type={isMasked ? 'password' : 'text'}
                                  value={row.value}
                                  onChange={(e) =>
                                    updateHeaderRow(row.id, { value: e.target.value })
                                  }
                                  placeholder={row.description || '输入请求头值'}
                                  className={`h-8 font-mono text-xs ${row.secret ? 'pr-8' : ''} ${
                                    err ? 'border-destructive focus-visible:ring-destructive/20' : ''
                                  }`}
                                />
                                {row.secret && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedSecrets((prev) => ({
                                        ...prev,
                                        [row.id]: !prev[row.id],
                                      }))
                                    }
                                    aria-label={isMasked ? '显示敏感值' : '隐藏敏感值'}
                                    className="absolute right-2 text-muted-foreground hover:text-foreground"
                                  >
                                    {isMasked ? (
                                      <Eye className="h-3.5 w-3.5" />
                                    ) : (
                                      <EyeOff className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                )}
                              </div>
                              {err && (
                                <div className="flex items-center gap-1 text-[11px] text-destructive">
                                  <AlertCircle className="h-3 w-3 shrink-0" />
                                  <span>{err}</span>
                                </div>
                              )}
                            </div>

                            <div className="flex h-8 items-center justify-center">
                              {!row.locked && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  onClick={() => removeHeaderRow(row.id)}
                                  aria-label={`删除 Header ${row.name || '行'}`}
                                  className="text-muted-foreground hover:text-destructive"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>

              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">
                    Path &amp; Query 参数
                    <span className="ml-1.5 font-mono text-[11px] font-normal text-muted-foreground">
                      ({totalPathQueryCount})
                    </span>
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={addQueryRow}
                    className="text-primary hover:bg-primary/10 hover:text-primary"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    添加 Query
                  </Button>
                </div>

                {totalPathQueryCount === 0 ? (
                  <div className="flex items-center justify-between rounded-lg border border-dashed border-border px-3.5 py-2.5 text-[11px] text-muted-foreground">
                    <span>暂无 Path / Query 参数，可按需添加附加查询参数</span>
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-lg border border-border">
                    <div className="grid grid-cols-[54px_144px_86px_1fr_28px] items-center gap-2 border-b border-border bg-muted/40 px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
                      <span>位置</span>
                      <span>参数名</span>
                      <span>类型</span>
                      <span>参数值</span>
                      <span className="sr-only">操作</span>
                    </div>
                    <div className="divide-y divide-border/70">
                      {apiGroups?.pathParams.map((p) => {
                        const err = errors.path[p.name];
                        return (
                          <div
                            key={`path_${p.name}`}
                            className="grid grid-cols-[54px_144px_86px_1fr_28px] items-start gap-2 px-3 py-2"
                          >
                            <div className="pt-1">
                              <span className="inline-flex rounded border border-primary/25 bg-primary/8 px-1.5 py-0.5 font-mono text-[10px] font-medium text-primary">
                                Path
                              </span>
                            </div>
                            <div className="min-w-0 pt-1">
                              <div className="flex items-center gap-1 font-mono text-xs font-medium text-foreground">
                                <span className="truncate">{p.name}</span>
                                <span className="text-destructive">*</span>
                              </div>
                              {p.description && (
                                <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                  {p.description}
                                </div>
                              )}
                            </div>
                            <div className="pt-1.5 font-mono text-[11px] text-muted-foreground">
                              {p.dataType}
                            </div>
                            <div className="space-y-1">
                              <Input
                                aria-label={`Path 参数 ${p.name}`}
                                value={draft.pathValues[p.name] ?? ''}
                                onChange={(e) => updatePathValue(p.name, e.target.value)}
                                placeholder={p.description || `输入 ${p.name}`}
                                className={`h-8 font-mono text-xs ${
                                  err ? 'border-destructive focus-visible:ring-destructive/20' : ''
                                }`}
                              />
                              {err && (
                                <div className="flex items-center gap-1 text-[11px] text-destructive">
                                  <AlertCircle className="h-3 w-3 shrink-0" />
                                  <span>{err}</span>
                                </div>
                              )}
                            </div>
                            <div className="h-8" />
                          </div>
                        );
                      })}

                      {draft.queryRows.map((row) => {
                        const err = errors.query[row.id];
                        return (
                          <div
                            key={row.id}
                            className="grid grid-cols-[54px_144px_86px_1fr_28px] items-start gap-2 px-3 py-2"
                          >
                            <div className="pt-1">
                              <span className="inline-flex rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
                                Query
                              </span>
                            </div>
                            {row.locked ? (
                              <div className="min-w-0 pt-1">
                                <div className="flex items-center gap-1 font-mono text-xs font-medium text-foreground">
                                  <span className="truncate">{row.name}</span>
                                  {row.required && <span className="text-destructive">*</span>}
                                </div>
                                {row.description && (
                                  <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                    {row.description}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <Input
                                aria-label="自定义 Query 参数名"
                                value={row.name}
                                onChange={(e) =>
                                  updateQueryRow(row.id, { name: e.target.value })
                                }
                                placeholder="参数名"
                                className="h-8 font-mono text-xs"
                              />
                            )}

                            {row.locked ? (
                              <div className="pt-1.5 font-mono text-[11px] text-muted-foreground">
                                {row.dataType}
                              </div>
                            ) : (
                              <SelectField
                                size="sm"
                                value={row.dataType}
                                onValueChange={(v) =>
                                  updateQueryRow(row.id, {
                                    dataType: v as ApiParamDef['dataType'],
                                  })
                                }
                                options={PARAM_TYPE_OPTIONS}
                              />
                            )}

                            <div className="space-y-1">
                              <Input
                                aria-label={
                                  row.name ? `Query 参数 ${row.name}` : '自定义 Query 参数值'
                                }
                                value={row.value}
                                onChange={(e) =>
                                  updateQueryRow(row.id, { value: e.target.value })
                                }
                                placeholder={
                                  row.dataType === 'boolean'
                                    ? 'true / false'
                                    : row.description || '输入值'
                                }
                                className={`h-8 font-mono text-xs ${
                                  err ? 'border-destructive focus-visible:ring-destructive/20' : ''
                                }`}
                              />
                              {err && (
                                <div className="flex items-center gap-1 text-[11px] text-destructive">
                                  <AlertCircle className="h-3 w-3 shrink-0" />
                                  <span>{err}</span>
                                </div>
                              )}
                            </div>

                            <div className="flex h-8 items-center justify-center">
                              {!row.locked && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  onClick={() => removeQueryRow(row.id)}
                                  aria-label={`删除 Query ${row.name || '行'}`}
                                  className="text-muted-foreground hover:text-destructive"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>

              {hasBody && (
                <section className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="font-semibold text-foreground">Body 请求体</span>
                      <div className="inline-flex items-center rounded-lg border border-border bg-muted/60 p-0.5">
                        {BODY_MODE_OPTIONS.map((opt) => {
                          const active = draft.bodyMode === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                setDraft((prev) => ({ ...prev, bodyMode: opt.value }));
                                clearBodyError();
                              }}
                              className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                active
                                  ? 'bg-card text-foreground shadow-2xs'
                                  : 'text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {trigger.config.body.contentType ?? trigger.config.body.mode}
                      </span>
                      {trigger.config.body.schema && (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={handleFillBodySample}
                        >
                          <Sparkles className="h-3 w-3" />
                          填充样例
                        </Button>
                      )}
                    </div>
                  </div>

                  {draft.bodyMode === 'json' && (
                    <LightCodeEditor
                      headerTitle="JSON 请求体"
                      compactHeader
                      language="JSON"
                      rows={8}
                      value={draft.bodyJsonText}
                      onChange={(val) => {
                        setDraft((prev) => ({ ...prev, bodyJsonText: val }));
                        clearBodyError();
                      }}
                    />
                  )}

                  {draft.bodyMode === 'form' && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={addBodyFormRow}
                          className="text-primary hover:bg-primary/10 hover:text-primary"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          添加字段
                        </Button>
                      </div>
                      {draft.bodyFormRows.length === 0 ? (
                        <div className="flex items-center justify-between rounded-lg border border-dashed border-border px-3.5 py-2.5 text-[11px] text-muted-foreground">
                          <span>暂无表单字段</span>
                        </div>
                      ) : (
                        <div className="overflow-hidden rounded-lg border border-border">
                          <div className="grid grid-cols-[160px_92px_1fr_28px] items-center gap-2 border-b border-border bg-muted/40 px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
                            <span>字段名</span>
                            <span>类型</span>
                            <span>值</span>
                            <span className="sr-only">操作</span>
                          </div>
                          <div className="divide-y divide-border/70">
                            {draft.bodyFormRows.map((row) => (
                              <div
                                key={row.id}
                                className="grid grid-cols-[160px_92px_1fr_28px] items-start gap-2 px-3 py-2"
                              >
                                {row.locked ? (
                                  <div className="min-w-0 pt-1">
                                    <div className="flex items-center gap-1 font-mono text-xs font-medium text-foreground">
                                      <span className="truncate">{row.name}</span>
                                      {row.required && (
                                        <span className="text-destructive">*</span>
                                      )}
                                    </div>
                                    {row.description && (
                                      <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                        {row.description}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <Input
                                    aria-label="自定义表单字段名"
                                    value={row.name}
                                    onChange={(e) =>
                                      updateBodyFormRow(row.id, { name: e.target.value })
                                    }
                                    placeholder="字段名"
                                    className="h-8 font-mono text-xs"
                                  />
                                )}

                                {row.locked ? (
                                  <div className="pt-1.5 font-mono text-[11px] text-muted-foreground">
                                    {row.dataType}
                                  </div>
                                ) : (
                                  <SelectField
                                    size="sm"
                                    value={row.dataType}
                                    onValueChange={(v) =>
                                      updateBodyFormRow(row.id, {
                                        dataType: v as DataSchemaType,
                                      })
                                    }
                                    options={BODY_FIELD_TYPE_OPTIONS}
                                  />
                                )}

                                <Input
                                  aria-label={
                                    row.name ? `Body 字段 ${row.name}` : '自定义表单字段值'
                                  }
                                  value={row.value}
                                  onChange={(e) =>
                                    updateBodyFormRow(row.id, { value: e.target.value })
                                  }
                                  placeholder={row.description || '输入字段值'}
                                  className="h-8 font-mono text-xs"
                                />

                                <div className="flex h-8 items-center justify-center">
                                  {!row.locked && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-xs"
                                      onClick={() => removeBodyFormRow(row.id)}
                                      aria-label={`删除字段 ${row.name || '行'}`}
                                      className="text-muted-foreground hover:text-destructive"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {draft.bodyMode === 'text' && (
                    <Textarea
                      aria-label="原始文本请求体"
                      rows={8}
                      value={draft.bodyRawText}
                      onChange={(e) => {
                        setDraft((prev) => ({ ...prev, bodyRawText: e.target.value }));
                        clearBodyError();
                      }}
                      placeholder="输入原始请求体文本..."
                      className="font-mono text-xs"
                    />
                  )}

                  {errors.body && (
                    <div className="flex items-center gap-1.5 text-[11px] text-destructive">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>{errors.body}</span>
                    </div>
                  )}
                </section>
              )}
            </div>
          </div>
        )}

        {streamEvents.length > 0 && (
          <div className="mx-5 mb-2 max-h-40 overflow-y-auto rounded-md border border-indigo-200 bg-indigo-50/40 p-2.5 font-mono text-[11px] text-slate-800">
            <div className="mb-1 text-[10.5px] font-semibold text-indigo-700">
              实时 SSE 帧输出 ({streamEvents.length})
            </div>
            <div className="space-y-1">
              {streamEvents.map((ev, idx) => (
                <div key={`${idx}_${ev.id ?? ''}`} className="rounded bg-white/80 px-2 py-1">
                  {ev.event && <span className="mr-1.5 font-semibold text-indigo-600">[{ev.event}]</span>}
                  <span className="break-all">{ev.data}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={running}
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button type="button" size="sm" disabled={running} onClick={handleSubmit}>
            {running && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {running ? '执行中...' : '确认'}
          </Button>
        </DialogFooter>
    </DialogContent>
  );
}

export function FlowDebugDialog({
  open,
  onOpenChange,
  running = false,
  ...rest
}: FlowDebugDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !running && onOpenChange(next)}>
      <FlowDebugDialogBody onOpenChange={onOpenChange} running={running} {...rest} />
    </Dialog>
  );
}
