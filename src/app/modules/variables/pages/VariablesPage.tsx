import { useEffect, useState } from 'react';
import { Lock, Plus, Search, Trash2 } from 'lucide-react';
import { apiRequest } from '@/app/core/http/client';
import { Badge } from '@/app/shared/components/ui/badge';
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/app/shared/components/ui/table';
import { toast } from '@/app/shared/lib/toast';
import type { GlobalVariableDto, SecretEchoValue } from '@/app/shared/types/apicenter';

const VALUE_TYPE_OPTIONS = [
  { value: 'string', label: 'string' },
  { value: 'number', label: 'number' },
  { value: 'boolean', label: 'boolean' },
  { value: 'json', label: 'json' },
] as const;

export function VariablesPage() {
  const [vars, setVars] = useState<GlobalVariableDto[]>([]);
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [formErrors, setFormErrors] = useState<{ varKey?: string; value?: string }>({});
  const [form, setForm] = useState({
    varKey: '',
    valueType: 'string' as GlobalVariableDto['valueType'],
    isSecret: false,
    value: '',
    groupName: '全局默认',
    description: '',
  });

  const load = async (kw = search) => {
    try {
      const qs = new URLSearchParams({ pageSize: '100' });
      if (kw.trim()) qs.set('keyword', kw.trim());
      const res = await apiRequest<{ items: GlobalVariableDto[] }>(`/variables?${qs.toString()}`);
      setVars(res.items);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      load(search);
    }, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const handleCreate = async () => {
    const nextErrors: { varKey?: string; value?: string } = {};
    if (!form.varKey.trim()) {
      nextErrors.varKey = '请输入变量键名';
    } else if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(form.varKey.trim())) {
      nextErrors.varKey = '仅支持字母、数字与下划线，且不能以数字开头';
    }

    let parsedVal: unknown = form.value;
    if (form.valueType === 'number') {
      if (form.value.trim() === '' || Number.isNaN(Number(form.value))) {
        nextErrors.value = '请输入有效的数字';
      } else {
        parsedVal = Number(form.value);
      }
    } else if (form.valueType === 'boolean') {
      if (form.value !== 'true' && form.value !== 'false') {
        nextErrors.value = '布尔值仅支持 true 或 false';
      } else {
        parsedVal = form.value === 'true';
      }
    } else if (form.valueType === 'json') {
      try {
        parsedVal = JSON.parse(form.value || '{}');
      } catch {
        nextErrors.value = 'JSON 值格式错误';
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors);
      return;
    }

    setFormErrors({});
    try {
      await apiRequest('/variables', {
        method: 'POST',
        body: { ...form, varKey: form.varKey.trim(), value: parsedVal },
      });
      setShowCreate(false);
      setForm({
        varKey: '',
        valueType: 'string',
        isSecret: false,
        value: '',
        groupName: '全局默认',
        description: '',
      });
      toast.success('全局变量已创建');
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const handleDelete = async (v: GlobalVariableDto) => {
    try {
      await apiRequest(`/variables/${v.variableId}`, { method: 'DELETE' });
      toast.success(`已删除变量 global.${v.varKey}`);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-card">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="text-sm font-semibold text-foreground">全局变量</h1>
        </div>
        <Button
          type="button"
          onClick={() => {
            setFormErrors({});
            setShowCreate(true);
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          新建变量
        </Button>
      </header>

      <div className="flex shrink-0 items-center justify-between border-b border-border bg-muted/40 px-4 py-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="过滤变量键名、分组或说明..."
            className="w-64 pl-8"
          />
        </div>
        <Badge variant="secondary" className="font-mono tabular-nums">
          共 {vars.length} 项
        </Badge>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-muted/80 backdrop-blur-xs">
            <TableRow>
              <TableHead className="px-4 text-muted-foreground">变量路径</TableHead>
              <TableHead className="px-4 text-muted-foreground">类型</TableHead>
              <TableHead className="px-4 text-muted-foreground">当前值</TableHead>
              <TableHead className="px-4 text-muted-foreground">分组</TableHead>
              <TableHead className="px-4 text-muted-foreground">说明</TableHead>
              <TableHead className="px-4 text-right text-muted-foreground">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {vars.map((v) => {
              const echo = v.isSecret ? (v.value as SecretEchoValue) : null;
              return (
                <TableRow key={v.variableId}>
                  <TableCell className="px-4 py-2.5 font-mono font-semibold text-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      {v.isSecret && <Lock className="h-3.5 w-3.5 text-amber-500" />}
                      global.{v.varKey}
                    </span>
                  </TableCell>
                  <TableCell className="px-4 py-2.5 font-mono text-muted-foreground">{v.valueType}</TableCell>
                  <TableCell className="px-4 py-2.5 font-mono text-foreground">
                    {v.isSecret ? (
                      <Badge variant="warning">{echo?.hasValue ? '***（已加密）' : '空'}</Badge>
                    ) : typeof v.value === 'object' ? (
                      JSON.stringify(v.value)
                    ) : (
                      String(v.value ?? '')
                    )}
                  </TableCell>
                  <TableCell className="px-4 py-2.5">
                    <Badge variant="secondary">{v.groupName}</Badge>
                  </TableCell>
                  <TableCell className="px-4 py-2.5 text-muted-foreground">{v.description}</TableCell>
                  <TableCell className="px-4 py-2.5 text-right">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => handleDelete(v)}
                      className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      title="删除变量"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>新建全局变量</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 p-5">
            <div className="space-y-1">
              <Label htmlFor="var-key-input">
                变量键名 (varKey) <span className="text-destructive">*</span>
              </Label>
              <Input
                id="var-key-input"
                autoFocus
                aria-invalid={Boolean(formErrors.varKey)}
                value={form.varKey}
                onChange={(e) => {
                  setForm((p) => ({ ...p, varKey: e.target.value }));
                  if (formErrors.varKey) setFormErrors((p) => ({ ...p, varKey: undefined }));
                }}
                placeholder="API_BASE_URL"
                className="font-mono"
              />
              {formErrors.varKey && <p className="text-[11px] text-destructive">{formErrors.varKey}</p>}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label htmlFor="var-type-select">数据类型</Label>
                <SelectField
                  id="var-type-select"
                  value={form.valueType}
                  onValueChange={(value) => {
                    setForm((p) => ({ ...p, valueType: value as GlobalVariableDto['valueType'] }));
                    if (formErrors.value) setFormErrors((p) => ({ ...p, value: undefined }));
                  }}
                  options={VALUE_TYPE_OPTIONS}
                  className="w-full"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="var-group-input">分组</Label>
                <Input
                  id="var-group-input"
                  value={form.groupName}
                  onChange={(e) => setForm((p) => ({ ...p, groupName: e.target.value }))}
                />
              </div>
            </div>
            <div className="flex items-center gap-2 pt-0.5">
              <Checkbox
                id="var-is-secret"
                checked={form.isSecret}
                onCheckedChange={(checked) =>
                  setForm((p) => ({ ...p, isSecret: Boolean(checked) }))
                }
              />
              <Label htmlFor="var-is-secret" className="cursor-pointer font-normal text-muted-foreground">
                设为敏感密钥（AES-256-GCM 加密，日志自动脱敏）
              </Label>
            </div>
            <div className="space-y-1">
              <Label htmlFor="var-value-input">变量值</Label>
              <Input
                id="var-value-input"
                type={form.isSecret ? 'password' : 'text'}
                aria-invalid={Boolean(formErrors.value)}
                value={form.value}
                onChange={(e) => {
                  setForm((p) => ({ ...p, value: e.target.value }));
                  if (formErrors.value) setFormErrors((p) => ({ ...p, value: undefined }));
                }}
                placeholder={form.valueType === 'json' ? '{"key": "value"}' : undefined}
                className="font-mono"
              />
              {formErrors.value && <p className="text-[11px] text-destructive">{formErrors.value}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="var-desc-input">描述</Label>
              <Input
                id="var-desc-input"
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>
              取消
            </Button>
            <Button type="button" onClick={handleCreate}>
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
