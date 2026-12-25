import { useCallback, useEffect, useState } from 'react';
import { Lock, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import {
  createVariable,
  deleteVariable,
  listVariables,
  updateVariable,
} from '@/app/modules/variables/api';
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

type SecretEditMode = 'keep' | 'set' | 'clear';

const SECRET_MODE_OPTIONS = [
  { value: 'keep', label: '保持不变' },
  { value: 'set', label: '设置新值' },
  { value: 'clear', label: '清除密钥' },
] as const;

function createEmptyForm() {
  return {
    varKey: '',
    valueType: 'string' as GlobalVariableDto['valueType'],
    isSecret: false,
    value: '',
    groupName: '全局默认',
    description: '',
  };
}

function toValueInput(valueType: GlobalVariableDto['valueType'], value: unknown): string {
  if (value === null || value === undefined) return '';
  if (valueType === 'json') return JSON.stringify(value);
  return String(value);
}

function parseVariableValue(
  valueType: GlobalVariableDto['valueType'],
  rawValue: string,
): { value?: unknown; error?: string } {
  if (valueType === 'number') {
    if (rawValue.trim() === '' || Number.isNaN(Number(rawValue))) {
      return { error: '请输入有效的数字' };
    }
    return { value: Number(rawValue) };
  }
  if (valueType === 'boolean') {
    if (rawValue !== 'true' && rawValue !== 'false') {
      return { error: '布尔值仅支持 true 或 false' };
    }
    return { value: rawValue === 'true' };
  }
  if (valueType === 'json') {
    try {
      return { value: JSON.parse(rawValue || '{}') };
    } catch {
      return { error: 'JSON 值格式错误' };
    }
  }
  return { value: rawValue };
}

export function VariablesPage() {
  const [vars, setVars] = useState<GlobalVariableDto[]>([]);
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editingVar, setEditingVar] = useState<GlobalVariableDto | null>(null);
  const [secretMode, setSecretMode] = useState<SecretEditMode>('keep');
  const [formErrors, setFormErrors] = useState<{ varKey?: string; value?: string }>({});
  const [form, setForm] = useState(createEmptyForm);

  const load = useCallback(
    async (isActive: () => boolean = () => true) => {
      try {
        const res = await listVariables({
          pageSize: 100,
          keyword: search.trim() || undefined,
        });
        if (isActive()) setVars(res.items);
      } catch (e) {
        if (isActive()) toast.error(e instanceof Error ? e.message : String(e));
      }
    },
    [search],
  );

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void load(() => active);
    }, search ? 150 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, load]);

  const handleCreate = async () => {
    const nextErrors: { varKey?: string; value?: string } = {};
    if (!form.varKey.trim()) {
      nextErrors.varKey = '请输入变量键名';
    } else if (!/^[A-Z][A-Z0-9_]{1,127}$/.test(form.varKey.trim())) {
      nextErrors.varKey = '必须以大写字母开头，仅支持大写字母、数字与下划线，长度 2–128 位';
    }

    const parsed = parseVariableValue(form.valueType, form.value);
    if (parsed.error) nextErrors.value = parsed.error;

    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors);
      return;
    }

    setFormErrors({});
    try {
      await createVariable({ ...form, varKey: form.varKey.trim(), value: parsed.value });
      setShowCreate(false);
      setForm(createEmptyForm());
      toast.success('全局变量已创建');
      load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setFormErrors({ varKey: msg });
      toast.error(msg);
    }
  };

  const openEdit = (v: GlobalVariableDto) => {
    setEditingVar(v);
    setShowCreate(false);
    setFormErrors({});
    setSecretMode('keep');
    setForm({
      varKey: v.varKey,
      valueType: v.valueType,
      isSecret: v.isSecret,
      value: v.isSecret ? '' : toValueInput(v.valueType, v.value),
      groupName: v.groupName,
      description: v.description ?? '',
    });
  };

  const handleUpdate = async () => {
    if (!editingVar) return;

    let payload: Parameters<typeof updateVariable>[1];
    if (editingVar.isSecret) {
      payload = {
        valueType: form.valueType,
        isSecret: true,
        secretValue:
          secretMode === 'set'
            ? { mode: 'set', value: form.value }
            : { mode: secretMode },
        groupName: form.groupName,
        description: form.description,
      };
    } else {
      const parsed = parseVariableValue(form.valueType, form.value);
      if (parsed.error) {
        setFormErrors({ value: parsed.error });
        return;
      }
      payload = {
        valueType: form.valueType,
        isSecret: false,
        value: parsed.value,
        groupName: form.groupName,
        description: form.description,
      };
    }

    setFormErrors({});
    try {
      await updateVariable(editingVar.variableId, payload, editingVar.rowVersion);
      setEditingVar(null);
      setSecretMode('keep');
      setForm(createEmptyForm());
      toast.success('全局变量已更新');
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const handleDelete = async (v: GlobalVariableDto) => {
    try {
      await deleteVariable(v.variableId);
      toast.success(`已删除变量 global.${v.varKey}`);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const editingSecretEcho = editingVar?.isSecret ? (editingVar.value as SecretEchoValue) : null;

  return (
    <div className="flex h-full w-full flex-col bg-card">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="text-sm font-semibold text-foreground">全局变量</h1>
        </div>
        <Button
          type="button"
          onClick={() => {
            setEditingVar(null);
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
                    <div className="inline-flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => openEdit(v)}
                        className="text-muted-foreground hover:text-primary"
                        title="编辑变量"
                      >
                        <Pencil className="h-3 w-3" />
                        编辑
                      </Button>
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
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <Dialog
        open={showCreate || editingVar !== null}
        onOpenChange={(open) => {
          if (!open) {
            setShowCreate(false);
            setEditingVar(null);
            setSecretMode('keep');
            setFormErrors({});
            if (editingVar) setForm(createEmptyForm());
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingVar ? '编辑全局变量' : '新建全局变量'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 p-5">
            <div className="space-y-1">
              <Label htmlFor="var-key-input">
                变量键名 (varKey) <span className="text-destructive">*</span>
              </Label>
              <Input
                id="var-key-input"
                autoFocus
                disabled={editingVar !== null}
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
            <div className="flex items-center gap-2 pt-0.5">
              <Checkbox
                id="var-is-secret"
                checked={form.isSecret}
                disabled={editingVar !== null}
                onCheckedChange={(checked) =>
                  setForm((p) => ({ ...p, isSecret: Boolean(checked) }))
                }
              />
              <Label htmlFor="var-is-secret" className="cursor-pointer font-normal text-muted-foreground">
                设为敏感密钥（AES-256-GCM 加密，日志自动脱敏）
              </Label>
            </div>
            {editingVar?.isSecret ? (
              <>
                <div className="space-y-1">
                  <Label htmlFor="var-secret-mode-select">密钥更新方式</Label>
                  <SelectField
                    id="var-secret-mode-select"
                    value={secretMode}
                    onValueChange={(value) => {
                      setSecretMode(value as SecretEditMode);
                      if (formErrors.value) setFormErrors((p) => ({ ...p, value: undefined }));
                    }}
                    options={SECRET_MODE_OPTIONS}
                    className="w-full"
                  />
                  {secretMode === 'keep' && (
                    <p className="text-[11px] text-muted-foreground">
                      当前状态：{editingSecretEcho?.hasValue ? '已设置密钥（保持不变）' : '未设置密钥'}
                    </p>
                  )}
                  {secretMode === 'clear' && (
                    <p className="text-[11px] text-destructive">保存后将清空该敏感变量的密钥值。</p>
                  )}
                </div>
                {secretMode === 'set' && (
                  <div className="space-y-1">
                    <Label htmlFor="var-value-input">新密钥值</Label>
                    <Input
                      id="var-value-input"
                      type="password"
                      aria-invalid={Boolean(formErrors.value)}
                      value={form.value}
                      onChange={(e) => {
                        setForm((p) => ({ ...p, value: e.target.value }));
                        if (formErrors.value) setFormErrors((p) => ({ ...p, value: undefined }));
                      }}
                      placeholder="输入新的密钥值"
                      className="font-mono"
                    />
                    {formErrors.value && (
                      <p className="text-[11px] text-destructive">{formErrors.value}</p>
                    )}
                  </div>
                )}
              </>
            ) : (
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
                {formErrors.value && (
                  <p className="text-[11px] text-destructive">{formErrors.value}</p>
                )}
              </div>
            )}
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
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (editingVar) {
                  setEditingVar(null);
                  setSecretMode('keep');
                  setFormErrors({});
                  setForm(createEmptyForm());
                } else {
                  setShowCreate(false);
                }
              }}
            >
              取消
            </Button>
            <Button type="button" onClick={() => (editingVar ? handleUpdate() : handleCreate())}>
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
