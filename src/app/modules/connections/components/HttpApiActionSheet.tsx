import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Sparkles, X } from 'lucide-react';
import { Button } from '@/app/shared/components/ui/button';
import { Checkbox } from '@/app/shared/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/shared/components/ui/dialog';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { SelectField } from '@/app/shared/components/ui/select-field';
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/app/shared/components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/app/shared/components/ui/table';
import {
  BODY_CONTENT_TYPES,
  SchemaTreeTable,
  createEmptyRootSchema,
  inferFieldTreeFromJson,
  type ApiBodyType,
  type ApiFieldDataType,
  type ApiSchemaField,
} from '@/app/shared/components/schema/SchemaTreeTable';
import { Textarea } from '@/app/shared/components/ui/textarea';
import { cn } from '@/app/shared/lib/utils';
import type { ConnectionActionDto } from '@/app/shared/types/apicenter';

export type { ApiBodyType, ApiFieldDataType, ApiSchemaField };
export type ApiParamLocation = 'header' | 'query' | 'path';

export interface ApiParamRow {
  id: string;
  name: string;
  location: ApiParamLocation;
  dataType: Exclude<ApiFieldDataType, 'object' | 'array'>;
  required: boolean;
  description: string;
}

export interface ApiHeaderRow {
  id: string;
  name: string;
  dataType: Exclude<ApiFieldDataType, 'object' | 'array'>;
  description: string;
}

export interface ApiResponseSpec {
  statusCode: string;
  headers: ApiHeaderRow[];
  contentType: string;
  bodySchema: ApiSchemaField;
}

export interface HttpApiActionPayload {
  actionCode: string;
  name: string;
  description: string;
  spec: {
    method: string;
    path: string;
    tags: string[];
    requestParams: ApiParamRow[];
    bodyType: ApiBodyType;
    contentType: string;
    requestBodySchema: ApiSchemaField;
    responses: ApiResponseSpec[];
    responseMode?: 'standard' | 'sse';
    sseConsumeMode?: 'collect' | 'passthrough';
    sseMaxEvents?: number;
    sseIdleTimeoutMs?: number;
  };
}

interface HttpApiActionSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingAction: ConnectionActionDto | null;
  onSave: (payload: HttpApiActionPayload, editingActionId: string | null) => Promise<void>;
}

const HTTP_METHOD_OPTIONS = [
  { value: 'GET', label: 'GET' },
  { value: 'POST', label: 'POST' },
  { value: 'PUT', label: 'PUT' },
  { value: 'PATCH', label: 'PATCH' },
  { value: 'DELETE', label: 'DELETE' },
];

const PARAM_LOCATION_OPTIONS = [
  { value: 'header', label: 'header' },
  { value: 'query', label: 'query' },
  { value: 'path', label: 'path' },
];

const SCALAR_TYPE_OPTIONS = [
  { value: 'string', label: 'string' },
  { value: 'integer', label: 'integer' },
  { value: 'number', label: 'number' },
  { value: 'boolean', label: 'boolean' },
];

const RESPONSE_CONTENT_TYPES = [
  { value: 'application/json', label: 'application/json' },
  { value: 'text/plain', label: 'text/plain' },
  { value: 'application/xml', label: 'application/xml' },
  { value: 'text/event-stream', label: 'text/event-stream' },
];

const RESPONSE_MODE_OPTIONS = [
  { value: 'standard', label: '标准响应 (standard)' },
  { value: 'sse', label: 'SSE 流式响应 (sse)' },
];

const SSE_CONSUME_MODE_OPTIONS = [
  { value: 'collect', label: '收集为节点输出 (collect)' },
  { value: 'passthrough', label: '直通转发到上游 SSE (passthrough)' },
];

let uidSeq = 1;
function uid(prefix: string): string {
  uidSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidSeq}`;
}

function createEmptyResponse(statusCode = '200'): ApiResponseSpec {
  return {
    statusCode,
    headers: [],
    contentType: 'application/json',
    bodySchema: createEmptyRootSchema('ResponseBody'),
  };
}

function SectionBar({
  title,
  open,
  onToggle,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full items-center gap-1.5 rounded-md bg-muted/60 px-3 py-2 text-left text-xs font-semibold text-foreground transition-colors hover:bg-muted"
    >
      {open ? (
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
      ) : (
        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
      )}
      {title}
    </button>
  );
}

function resolveEffectiveContentType(bodyType: ApiBodyType, rawContentType: string): string {
  switch (bodyType) {
    case 'form-data':
      return 'multipart/form-data';
    case 'x-www-form-urlencoded':
      return 'application/x-www-form-urlencoded';
    case 'binary':
      return 'application/octet-stream';
    case 'raw':
      return BODY_CONTENT_TYPES.some((opt) => opt.value === rawContentType)
        ? rawContentType
        : 'application/json';
  }
}

function inferBodyType(spec: Record<string, unknown>): ApiBodyType {
  const explicit = String(spec.bodyType ?? '').trim().toLowerCase();
  if (
    explicit === 'form-data' ||
    explicit === 'x-www-form-urlencoded' ||
    explicit === 'raw' ||
    explicit === 'binary'
  ) {
    return explicit;
  }
  const ct = String(spec.contentType ?? '').toLowerCase();
  if (ct.includes('multipart/form-data')) return 'form-data';
  if (ct.includes('x-www-form-urlencoded')) return 'x-www-form-urlencoded';
  if (ct.includes('octet-stream')) return 'binary';
  return 'raw';
}

function buildInitialSheetState(editingAction: ConnectionActionDto | null) {
  if (!editingAction) {
    return {
      name: '',
      actionCode: '',
      method: 'POST',
      path: '/',
      tagsText: '',
      description: '',
      requestParams: [] as ApiParamRow[],
      bodyType: 'raw' as ApiBodyType,
      contentType: 'application/json',
      requestBodySchema: createEmptyRootSchema('RequestBody'),
      responses: [createEmptyResponse('200')],
      activeStatusCode: '200',
      responseMode: 'standard' as 'standard' | 'sse',
      sseConsumeMode: 'collect' as 'collect' | 'passthrough',
      sseMaxEventsText: '',
      sseIdleTimeoutMsText: '',
    };
  }
  const spec = editingAction.spec ?? {};
  const parsedResponses =
    Array.isArray(spec.responses) && spec.responses.length > 0
      ? (spec.responses as ApiResponseSpec[])
      : [createEmptyResponse('200')];
  const bodyType = inferBodyType(spec);
  const rawContentType = String(spec.contentType ?? 'application/json');
  return {
    name: editingAction.name,
    actionCode: editingAction.actionCode,
    method: String(spec.method ?? 'GET').toUpperCase(),
    path: String(spec.path ?? ''),
    tagsText: Array.isArray(spec.tags) ? spec.tags.join(', ') : '',
    description: editingAction.description ?? '',
    requestParams: Array.isArray(spec.requestParams) ? (spec.requestParams as ApiParamRow[]) : [],
    bodyType,
    contentType: resolveEffectiveContentType(bodyType, rawContentType),
    requestBodySchema:
      (spec.requestBodySchema as ApiSchemaField | undefined) ?? createEmptyRootSchema('RequestBody'),
    responses: parsedResponses,
    activeStatusCode: parsedResponses[0].statusCode,
    responseMode: (String(spec.responseMode ?? '').toLowerCase() === 'sse' ? 'sse' : 'standard') as 'standard' | 'sse',
    sseConsumeMode: (String(spec.sseConsumeMode ?? '').toLowerCase() === 'passthrough' ? 'passthrough' : 'collect') as 'collect' | 'passthrough',
    sseMaxEventsText: spec.sseMaxEvents !== undefined && spec.sseMaxEvents !== null ? String(spec.sseMaxEvents) : '',
    sseIdleTimeoutMsText: spec.sseIdleTimeoutMs !== undefined && spec.sseIdleTimeoutMs !== null ? String(spec.sseIdleTimeoutMs) : '',
  };
}

function HttpApiActionSheetBody({
  onOpenChange,
  editingAction,
  onSave,
}: Omit<HttpApiActionSheetProps, 'open'>) {
  const [initial] = useState(() => buildInitialSheetState(editingAction));
  const [name, setName] = useState(initial.name);
  const [actionCode, setActionCode] = useState(initial.actionCode);
  const [method, setMethod] = useState(initial.method);
  const [path, setPath] = useState(initial.path);
  const [tagsText, setTagsText] = useState(initial.tagsText);
  const [description, setDescription] = useState(initial.description);

  const [requestParams, setRequestParams] = useState<ApiParamRow[]>(initial.requestParams);
  const [bodyType, setBodyType] = useState<ApiBodyType>(initial.bodyType);
  const [contentType, setContentType] = useState(initial.contentType);
  const [requestBodySchema, setRequestBodySchema] = useState<ApiSchemaField>(
    initial.requestBodySchema,
  );

  const [responses, setResponses] = useState<ApiResponseSpec[]>(initial.responses);
  const [activeStatusCode, setActiveStatusCode] = useState(initial.activeStatusCode);
  const [responseMode, setResponseMode] = useState<'standard' | 'sse'>(initial.responseMode);
  const [sseConsumeMode, setSseConsumeMode] = useState<'collect' | 'passthrough'>(initial.sseConsumeMode);
  const [sseMaxEventsText, setSseMaxEventsText] = useState(initial.sseMaxEventsText);
  const [sseIdleTimeoutMsText, setSseIdleTimeoutMsText] = useState(initial.sseIdleTimeoutMsText);
  const [addingStatus, setAddingStatus] = useState(false);
  const [newStatusInput, setNewStatusInput] = useState('400');

  const [openSections, setOpenSections] = useState({ basic: true, request: true, response: true });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [sampleTarget, setSampleTarget] = useState<'request' | 'response' | null>(null);
  const [sampleJson, setSampleJson] = useState('');
  const [sampleError, setSampleError] = useState<string | null>(null);

  const activeResponse = responses.find((r) => r.statusCode === activeStatusCode) ?? responses[0];

  const updateActiveResponse = (updater: (cur: ApiResponseSpec) => ApiResponseSpec) => {
    setResponses((prev) =>
      prev.map((r) => (r.statusCode === activeResponse.statusCode ? updater(r) : r)),
    );
  };

  const updateRequestParam = (id: string, patch: Partial<ApiParamRow>) => {
    setRequestParams((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const updateResponseHeader = (id: string, patch: Partial<ApiHeaderRow>) => {
    updateActiveResponse((cur) => ({
      ...cur,
      headers: cur.headers.map((h) => (h.id === id ? { ...h, ...patch } : h)),
    }));
  };

  const handleApplySample = () => {
    setSampleError(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(sampleJson);
    } catch {
      setSampleError('请输入合法的 JSON 样例文本');
      return;
    }
    if (!parsed || typeof parsed !== 'object') {
      setSampleError('JSON 样例根节点须为对象或数组');
      return;
    }
    if (sampleTarget === 'request') {
      const next = inferFieldTreeFromJson(parsed, 'RequestBody');
      setRequestBodySchema(next);
    } else if (sampleTarget === 'response') {
      const next = inferFieldTreeFromJson(parsed, 'ResponseBody');
      updateActiveResponse((cur) => ({ ...cur, bodySchema: next }));
    }
    setSampleTarget(null);
    setSampleJson('');
  };

  const handleSubmit = async () => {
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = '请输入 API 名称';
    if (!actionCode.trim()) {
      nextErrors.actionCode = '请输入动作编码';
    } else if (!/^[a-zA-Z][a-zA-Z0-9_-]{1,63}$/.test(actionCode.trim())) {
      nextErrors.actionCode = '动作编码必须以字母开头，仅支持字母、数字、下划线或连字符，长度 2–64 位';
    }
    if (!path.trim()) {
      nextErrors.path = '请输入请求路径';
    } else if (!path.trim().startsWith('/')) {
      nextErrors.path = '请求路径需以 / 开头';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setOpenSections((prev) => ({ ...prev, basic: true }));
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          actionCode: actionCode.trim(),
          name: name.trim(),
          description: description.trim(),
          spec: {
            method: method.toUpperCase(),
            path: path.trim(),
            tags: tagsText
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            requestParams,
            bodyType,
            contentType: resolveEffectiveContentType(bodyType, contentType),
            requestBodySchema,
            responses,
            responseMode,
            ...(responseMode === 'sse'
              ? {
                  sseConsumeMode,
                  ...(sseMaxEventsText.trim() !== '' && Number.isFinite(Number(sseMaxEventsText))
                    ? { sseMaxEvents: Number(sseMaxEventsText) }
                    : {}),
                  ...(sseIdleTimeoutMsText.trim() !== '' && Number.isFinite(Number(sseIdleTimeoutMsText))
                    ? { sseIdleTimeoutMs: Number(sseIdleTimeoutMsText) }
                    : {}),
                }
              : {}),
          },
        },
        editingAction?.actionId ?? null,
      );
      onOpenChange(false);
    } catch {
      // Error feedback is already displayed via toast in onSave; keep sheet open without unhandled rejection.
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SheetHeader className="px-5 py-3.5">
        <SheetTitle>{editingAction ? '编辑 API' : '新增 API'}</SheetTitle>
      </SheetHeader>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <section className="space-y-3.5">
              <SectionBar
                title="基本信息"
                open={openSections.basic}
                onToggle={() => setOpenSections((p) => ({ ...p, basic: !p.basic }))}
              />
              {openSections.basic && (
                <div className="space-y-3.5 px-1">
                  <div className="space-y-1.5">
                    <Label>
                      API 名称 <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      value={name}
                      aria-invalid={Boolean(errors.name)}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (errors.name) setErrors((p) => ({ ...p, name: '' }));
                      }}
                      placeholder="例如：获取访问 Token 接口"
                    />
                    {errors.name && <p className="text-[11px] text-destructive">{errors.name}</p>}
                  </div>

                  <div className="space-y-1.5">
                    <Label>
                      动作编码 <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      value={actionCode}
                      aria-invalid={Boolean(errors.actionCode)}
                      onChange={(e) => {
                        setActionCode(e.target.value);
                        if (errors.actionCode) setErrors((p) => ({ ...p, actionCode: '' }));
                      }}
                      placeholder="例如：get_access_token"
                      className="font-mono"
                    />
                    {errors.actionCode && <p className="text-[11px] text-destructive">{errors.actionCode}</p>}
                  </div>

                  <div className="space-y-1.5">
                    <Label>
                      HTTP Method <span className="text-destructive">*</span>
                    </Label>
                    <SelectField value={method} onValueChange={setMethod} options={HTTP_METHOD_OPTIONS} />
                  </div>

                  <div className="space-y-1.5">
                    <Label>
                      请求路径 <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      value={path}
                      aria-invalid={Boolean(errors.path)}
                      onChange={(e) => {
                        setPath(e.target.value);
                        if (errors.path) setErrors((p) => ({ ...p, path: '' }));
                      }}
                      placeholder="/apiCenter/token"
                      className="font-mono"
                    />
                    {errors.path && <p className="text-[11px] text-destructive">{errors.path}</p>}
                  </div>

                  <div className="space-y-1.5">
                    <Label>标签</Label>
                    <Input
                      value={tagsText}
                      onChange={(e) => setTagsText(e.target.value)}
                      placeholder="多个标签以逗号分隔，例如：鉴权, 工单"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label>描述</Label>
                    <Textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="请输入接口用途与调用说明"
                      rows={3}
                    />
                  </div>
                </div>
              )}
            </section>

            <section className="space-y-3.5">
              <SectionBar
                title="请求参数"
                open={openSections.request}
                onToggle={() => setOpenSections((p) => ({ ...p, request: !p.request }))}
              />
              {openSections.request && (
                <div className="space-y-4 px-1">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-foreground">
                        请求参数（header、query、path）
                      </span>
                      <Button
                        type="button"
                        size="xs"
                        onClick={() =>
                          setRequestParams((prev) => [
                            ...prev,
                            {
                              id: uid('prm'),
                              name: '',
                              location: 'query',
                              dataType: 'string',
                              required: false,
                              description: '',
                            },
                          ])
                        }
                      >
                        <Plus className="h-3 w-3" />
                        新建
                      </Button>
                    </div>
                    <div className="overflow-hidden rounded-lg border border-border">
                      <Table>
                        <TableHeader className="bg-muted/40">
                          <TableRow>
                            <TableHead>名称</TableHead>
                            <TableHead className="w-[100px]">位置</TableHead>
                            <TableHead className="w-[104px]">数据类型</TableHead>
                            <TableHead className="w-[54px] text-center">必填</TableHead>
                            <TableHead>描述</TableHead>
                            <TableHead className="w-[58px] text-right">操作</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {requestParams.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={6} className="py-5 text-center text-xs text-muted-foreground">
                                暂无数据
                              </TableCell>
                            </TableRow>
                          ) : (
                            requestParams.map((row) => (
                              <TableRow key={row.id}>
                                <TableCell className="py-1.5">
                                  <Input
                                    size="sm"
                                    value={row.name}
                                    onChange={(e) => updateRequestParam(row.id, { name: e.target.value })}
                                    placeholder="参数名"
                                    className="font-mono"
                                  />
                                </TableCell>
                                <TableCell className="py-1.5">
                                  <SelectField
                                    size="sm"
                                    value={row.location}
                                    onValueChange={(val) =>
                                      updateRequestParam(row.id, { location: val as ApiParamLocation })
                                    }
                                    options={PARAM_LOCATION_OPTIONS}
                                  />
                                </TableCell>
                                <TableCell className="py-1.5">
                                  <SelectField
                                    size="sm"
                                    value={row.dataType}
                                    onValueChange={(val) =>
                                      updateRequestParam(row.id, {
                                        dataType: val as ApiParamRow['dataType'],
                                      })
                                    }
                                    options={SCALAR_TYPE_OPTIONS}
                                  />
                                </TableCell>
                                <TableCell className="py-1.5 text-center">
                                  <div className="flex justify-center">
                                    <Checkbox
                                      checked={row.required}
                                      onCheckedChange={(checked) =>
                                        updateRequestParam(row.id, { required: Boolean(checked) })
                                      }
                                    />
                                  </div>
                                </TableCell>
                                <TableCell className="py-1.5">
                                  <Input
                                    size="sm"
                                    value={row.description}
                                    onChange={(e) =>
                                      updateRequestParam(row.id, { description: e.target.value })
                                    }
                                    placeholder="描述"
                                  />
                                </TableCell>
                                <TableCell className="py-1.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRequestParams((prev) => prev.filter((p) => p.id !== row.id))
                                    }
                                    className="text-xs font-medium text-destructive hover:underline"
                                  >
                                    删除
                                  </button>
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="text-xs font-medium text-foreground">请求参数（body）</div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-4">
                        {(['form-data', 'x-www-form-urlencoded', 'raw', 'binary'] as const).map((mode) => (
                          <label
                            key={mode}
                            className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-foreground"
                          >
                            <input
                              type="radio"
                              name="api-body-type"
                              checked={bodyType === mode}
                              onChange={() => setBodyType(mode)}
                              className="h-3.5 w-3.5 accent-primary"
                            />
                            <span>{mode}</span>
                          </label>
                        ))}
                        {bodyType === 'raw' && (
                          <SelectField
                            size="sm"
                            value={contentType}
                            onValueChange={setContentType}
                            options={BODY_CONTENT_TYPES}
                            className="w-[180px]"
                          />
                        )}
                      </div>

                      {bodyType !== 'binary' && (
                        <Button
                          type="button"
                          variant="link"
                          size="xs"
                          onClick={() => {
                            setSampleError(null);
                            setSampleJson('');
                            setSampleTarget('request');
                          }}
                          className="h-auto px-0 text-xs"
                        >
                          <Sparkles className="h-3 w-3" />
                          根据样例生成模型
                        </Button>
                      )}
                    </div>

                    {bodyType === 'binary' ? (
                      <div className="rounded-lg border border-dashed border-border py-5 text-center text-xs text-muted-foreground">
                        二进制流请求体（application/octet-stream），无需定义结构化字段
                      </div>
                    ) : (
                      <SchemaTreeTable
                        root={requestBodySchema}
                        showRequired
                        onChange={setRequestBodySchema}
                      />
                    )}
                  </div>
                </div>
              )}
            </section>

            <section className="space-y-3.5">
              <SectionBar
                title="响应报文"
                open={openSections.response}
                onToggle={() => setOpenSections((p) => ({ ...p, response: !p.response }))}
              />
              {openSections.response && activeResponse && (
                <div className="space-y-4 px-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {responses.map((resp) => {
                        const isActive = resp.statusCode === activeResponse.statusCode;
                        return (
                          <div
                            key={resp.statusCode}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-mono text-xs transition-colors',
                              isActive
                                ? 'border-primary/40 bg-primary/5 font-medium text-primary'
                                : 'border-border bg-card text-muted-foreground hover:text-foreground',
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => setActiveStatusCode(resp.statusCode)}
                              className="cursor-pointer"
                            >
                              {resp.statusCode}
                            </button>
                            {responses.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const next = responses.filter((r) => r.statusCode !== resp.statusCode);
                                  setResponses(next);
                                  if (isActive && next[0]) setActiveStatusCode(next[0].statusCode);
                                }}
                                className="text-muted-foreground hover:text-destructive"
                                title="删除状态码"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {addingStatus ? (
                      <div className="flex items-center gap-1.5">
                        <Input
                          size="sm"
                          value={newStatusInput}
                          onChange={(e) => setNewStatusInput(e.target.value)}
                          placeholder="如 400"
                          className="w-20 font-mono"
                        />
                        <Button
                          type="button"
                          size="xs"
                          onClick={() => {
                            const code = newStatusInput.trim();
                            if (!/^\d{3}$/.test(code)) return;
                            if (!responses.some((r) => r.statusCode === code)) {
                              setResponses((prev) => [...prev, createEmptyResponse(code)]);
                            }
                            setActiveStatusCode(code);
                            setAddingStatus(false);
                          }}
                        >
                          确定
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => setAddingStatus(false)}
                        >
                          取消
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        onClick={() => {
                          setNewStatusInput('400');
                          setAddingStatus(true);
                        }}
                        className="h-auto px-0 text-xs"
                      >
                        新增状态码
                      </Button>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-foreground">响应头（header）</span>
                      <Button
                        type="button"
                        size="xs"
                        onClick={() =>
                          updateActiveResponse((cur) => ({
                            ...cur,
                            headers: [
                              ...cur.headers,
                              { id: uid('hdr'), name: '', dataType: 'string', description: '' },
                            ],
                          }))
                        }
                      >
                        <Plus className="h-3 w-3" />
                        新建
                      </Button>
                    </div>
                    <div className="overflow-hidden rounded-lg border border-border">
                      <Table>
                        <TableHeader className="bg-muted/40">
                          <TableRow>
                            <TableHead>名称</TableHead>
                            <TableHead className="w-[120px]">数据类型</TableHead>
                            <TableHead>描述</TableHead>
                            <TableHead className="w-[58px] text-right">操作</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {activeResponse.headers.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={4} className="py-5 text-center text-xs text-muted-foreground">
                                暂无数据
                              </TableCell>
                            </TableRow>
                          ) : (
                            activeResponse.headers.map((hdr) => (
                              <TableRow key={hdr.id}>
                                <TableCell className="py-1.5">
                                  <Input
                                    size="sm"
                                    value={hdr.name}
                                    onChange={(e) =>
                                      updateResponseHeader(hdr.id, { name: e.target.value })
                                    }
                                    placeholder="Header 名称"
                                    className="font-mono"
                                  />
                                </TableCell>
                                <TableCell className="py-1.5">
                                  <SelectField
                                    size="sm"
                                    value={hdr.dataType}
                                    onValueChange={(val) =>
                                      updateResponseHeader(hdr.id, {
                                        dataType: val as ApiHeaderRow['dataType'],
                                      })
                                    }
                                    options={SCALAR_TYPE_OPTIONS}
                                  />
                                </TableCell>
                                <TableCell className="py-1.5">
                                  <Input
                                    size="sm"
                                    value={hdr.description}
                                    onChange={(e) =>
                                      updateResponseHeader(hdr.id, { description: e.target.value })
                                    }
                                    placeholder="描述"
                                  />
                                </TableCell>
                                <TableCell className="py-1.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateActiveResponse((cur) => ({
                                        ...cur,
                                        headers: cur.headers.filter((h) => h.id !== hdr.id),
                                      }))
                                    }
                                    className="text-xs font-medium text-destructive hover:underline"
                                  >
                                    删除
                                  </button>
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="text-xs font-medium text-foreground">响应主体（body）</div>
                    <div className="space-y-1.5">
                      <Label className="text-muted-foreground">响应模式</Label>
                      <SelectField
                        value={responseMode}
                        onValueChange={(val) => setResponseMode(val as 'standard' | 'sse')}
                        options={RESPONSE_MODE_OPTIONS}
                        ariaLabel="响应模式"
                      />
                    </div>
                    {responseMode === 'sse' && (
                      <div className="space-y-2.5 rounded-md border border-border/80 bg-muted/30 p-3">
                        <div className="space-y-1.5">
                          <Label className="text-muted-foreground">消费方式</Label>
                          <SelectField
                            value={sseConsumeMode}
                            onValueChange={(val) =>
                              setSseConsumeMode(val as 'collect' | 'passthrough')
                            }
                            options={SSE_CONSUME_MODE_OPTIONS}
                            ariaLabel="SSE 消费方式"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-muted-foreground">最大事件数（可选）</Label>
                          <Input
                            type="number"
                            value={sseMaxEventsText}
                            onChange={(e) => setSseMaxEventsText(e.target.value)}
                            placeholder="留空则使用编排/平台默认值"
                            className="font-mono"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-muted-foreground">空闲超时 ms（可选）</Label>
                          <Input
                            type="number"
                            value={sseIdleTimeoutMsText}
                            onChange={(e) => setSseIdleTimeoutMsText(e.target.value)}
                            placeholder="留空则使用编排/平台默认值"
                            className="font-mono"
                          />
                        </div>
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <Label className="text-muted-foreground">返回 Body 格式</Label>
                      <SelectField
                        value={activeResponse.contentType}
                        onValueChange={(val) => updateActiveResponse((cur) => ({ ...cur, contentType: val }))}
                        options={RESPONSE_CONTENT_TYPES}
                      />
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs text-muted-foreground">返回 Body 数据模型</span>
                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        onClick={() => {
                          setSampleError(null);
                          setSampleJson('');
                          setSampleTarget('response');
                        }}
                        className="h-auto px-0 text-xs"
                      >
                        <Sparkles className="h-3 w-3" />
                        根据样例生成模型
                      </Button>
                    </div>
                    <SchemaTreeTable
                      root={activeResponse.bodySchema}
                      showRequired={false}
                      onChange={(next) => updateActiveResponse((cur) => ({ ...cur, bodySchema: next }))}
                    />
                  </div>
                </div>
              )}
            </section>
          </div>

      <SheetFooter className="flex-row justify-end gap-2 px-5 py-3">
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          取消
        </Button>
        <Button type="button" onClick={handleSubmit} disabled={saving}>
          {saving ? '保存中...' : '保存'}
        </Button>
      </SheetFooter>

      <Dialog open={sampleTarget !== null} onOpenChange={(next) => !next && setSampleTarget(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>根据 JSON 样例生成数据模型</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 px-5 py-4">
            <Label>粘贴样例 JSON</Label>
            <Textarea
              value={sampleJson}
              aria-invalid={Boolean(sampleError)}
              onChange={(e) => {
                setSampleJson(e.target.value);
                if (sampleError) setSampleError(null);
              }}
              placeholder={'{\n  "businessCode": "CRM_01",\n  "userId": "u_1001"\n}'}
              rows={8}
              className="font-mono text-xs"
            />
            {sampleError && <p className="text-[11px] text-destructive">{sampleError}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSampleTarget(null)}>
              取消
            </Button>
            <Button type="button" onClick={handleApplySample}>
              生成模型
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function HttpApiActionSheet({
  open,
  onOpenChange,
  editingAction,
  onSave,
}: HttpApiActionSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" size="xl" minWidth={620} className="gap-0 p-0">
        <HttpApiActionSheetBody
          key={editingAction?.actionId ?? 'new'}
          onOpenChange={onOpenChange}
          editingAction={editingAction}
          onSave={onSave}
        />
      </SheetContent>
    </Sheet>
  );
}
