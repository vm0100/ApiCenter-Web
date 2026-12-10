import { useEffect, useState } from 'react';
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

export function HttpApiActionSheet({
  open,
  onOpenChange,
  editingAction,
  onSave,
}: HttpApiActionSheetProps) {
  const [name, setName] = useState('');
  const [actionCode, setActionCode] = useState('');
  const [method, setMethod] = useState('POST');
  const [path, setPath] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [description, setDescription] = useState('');

  const [requestParams, setRequestParams] = useState<ApiParamRow[]>([]);
  const [bodyType, setBodyType] = useState<ApiBodyType>('raw');
  const [contentType, setContentType] = useState('application/json');
  const [requestBodySchema, setRequestBodySchema] = useState<ApiSchemaField>(() =>
    createEmptyRootSchema('RequestBody'),
  );

  const [responses, setResponses] = useState<ApiResponseSpec[]>(() => [createEmptyResponse('200')]);
  const [activeStatusCode, setActiveStatusCode] = useState('200');
  const [addingStatus, setAddingStatus] = useState(false);
  const [newStatusInput, setNewStatusInput] = useState('400');

  const [openSections, setOpenSections] = useState({ basic: true, request: true, response: true });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [sampleTarget, setSampleTarget] = useState<'request' | 'response' | null>(null);
  const [sampleJson, setSampleJson] = useState('');
  const [sampleError, setSampleError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setAddingStatus(false);
    if (editingAction) {
      const spec = editingAction.spec ?? {};
      setName(editingAction.name);
      setActionCode(editingAction.actionCode);
      setMethod(String(spec.method ?? 'GET').toUpperCase());
      setPath(String(spec.path ?? ''));
      setTagsText(Array.isArray(spec.tags) ? spec.tags.join(', ') : '');
      setDescription(editingAction.description ?? '');
      setRequestParams(Array.isArray(spec.requestParams) ? (spec.requestParams as ApiParamRow[]) : []);
      setBodyType((spec.bodyType as ApiBodyType) || 'raw');
      setContentType(String(spec.contentType ?? 'application/json'));
      setRequestBodySchema(
        (spec.requestBodySchema as ApiSchemaField | undefined) ?? createEmptyRootSchema('RequestBody'),
      );
      const parsedResponses =
        Array.isArray(spec.responses) && spec.responses.length > 0
          ? (spec.responses as ApiResponseSpec[])
          : [createEmptyResponse('200')];
      setResponses(parsedResponses);
      setActiveStatusCode(parsedResponses[0].statusCode);
    } else {
      setName('');
      setActionCode('');
      setMethod('POST');
      setPath('/');
      setTagsText('');
      setDescription('');
      setRequestParams([]);
      setBodyType('raw');
      setContentType('application/json');
      setRequestBodySchema(createEmptyRootSchema('RequestBody'));
      const initialResp = createEmptyResponse('200');
      setResponses([initialResp]);
      setActiveStatusCode('200');
    }
  }, [open, editingAction]);

  const activeResponse = responses.find((r) => r.statusCode === activeStatusCode) ?? responses[0];

  const updateActiveResponse = (updater: (cur: ApiResponseSpec) => ApiResponseSpec) => {
    setResponses((prev) => prev.map((r) => (r.statusCode === activeResponse.statusCode ? updater(r) : r)));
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
    } else if (!/^[a-zA-Z0-9_-]+$/.test(actionCode.trim())) {
      nextErrors.actionCode = '动作编码仅支持字母、数字、下划线或连字符';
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
            contentType,
            requestBodySchema,
            responses,
          },
        },
        editingAction?.actionId ?? null,
      );
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="right" size="xl" className="gap-0 p-0">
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
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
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
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label>
                        HTTP Method <span className="text-destructive">*</span>
                      </Label>
                      <SelectField value={method} onValueChange={setMethod} options={HTTP_METHOD_OPTIONS} />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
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
                                    onChange={(e) =>
                                      setRequestParams((prev) =>
                                        prev.map((p) => (p.id === row.id ? { ...p, name: e.target.value } : p)),
                                      )
                                    }
                                    placeholder="参数名"
                                    className="font-mono"
                                  />
                                </TableCell>
                                <TableCell className="py-1.5">
                                  <SelectField
                                    size="sm"
                                    value={row.location}
                                    onValueChange={(val) =>
                                      setRequestParams((prev) =>
                                        prev.map((p) =>
                                          p.id === row.id ? { ...p, location: val as ApiParamLocation } : p,
                                        ),
                                      )
                                    }
                                    options={PARAM_LOCATION_OPTIONS}
                                  />
                                </TableCell>
                                <TableCell className="py-1.5">
                                  <SelectField
                                    size="sm"
                                    value={row.dataType}
                                    onValueChange={(val) =>
                                      setRequestParams((prev) =>
                                        prev.map((p) =>
                                          p.id === row.id
                                            ? { ...p, dataType: val as ApiParamRow['dataType'] }
                                            : p,
                                        ),
                                      )
                                    }
                                    options={SCALAR_TYPE_OPTIONS}
                                  />
                                </TableCell>
                                <TableCell className="py-1.5 text-center">
                                  <div className="flex justify-center">
                                    <Checkbox
                                      checked={row.required}
                                      onCheckedChange={(checked) =>
                                        setRequestParams((prev) =>
                                          prev.map((p) =>
                                            p.id === row.id ? { ...p, required: Boolean(checked) } : p,
                                          ),
                                        )
                                      }
                                    />
                                  </div>
                                </TableCell>
                                <TableCell className="py-1.5">
                                  <Input
                                    size="sm"
                                    value={row.description}
                                    onChange={(e) =>
                                      setRequestParams((prev) =>
                                        prev.map((p) =>
                                          p.id === row.id ? { ...p, description: e.target.value } : p,
                                        ),
                                      )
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
                                      updateActiveResponse((cur) => ({
                                        ...cur,
                                        headers: cur.headers.map((h) =>
                                          h.id === hdr.id ? { ...h, name: e.target.value } : h,
                                        ),
                                      }))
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
                                      updateActiveResponse((cur) => ({
                                        ...cur,
                                        headers: cur.headers.map((h) =>
                                          h.id === hdr.id
                                            ? { ...h, dataType: val as ApiHeaderRow['dataType'] }
                                            : h,
                                        ),
                                      }))
                                    }
                                    options={SCALAR_TYPE_OPTIONS}
                                  />
                                </TableCell>
                                <TableCell className="py-1.5">
                                  <Input
                                    size="sm"
                                    value={hdr.description}
                                    onChange={(e) =>
                                      updateActiveResponse((cur) => ({
                                        ...cur,
                                        headers: cur.headers.map((h) =>
                                          h.id === hdr.id ? { ...h, description: e.target.value } : h,
                                        ),
                                      }))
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
        </SheetContent>
      </Sheet>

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
