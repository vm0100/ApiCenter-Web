import { useState, type ChangeEvent, type Dispatch, type SetStateAction } from 'react';
import { Upload } from 'lucide-react';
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
import { Label } from '@/app/shared/components/ui/label';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { toast } from '@/app/shared/lib/toast';
import type { JsPackageDto } from '@/app/shared/types/apicenter';

function readTextFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsText(file, 'utf-8');
  });
}

async function handlePickBundleFile(
  e: ChangeEvent<HTMLInputElement>,
  onLoaded: (code: string) => void,
) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const text = await readTextFile(file);
    onLoaded(text);
    toast.success(`已载入文件 ${file.name}`);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : String(err));
  }
}

export function NewScriptGroupDialog({
  open,
  onOpenChange,
  value,
  onChange,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = () => {
    if (!value.trim()) {
      setError('请输入分组名称');
      return;
    }
    setError(null);
    onSubmit();
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) setError(null);
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>新建脚本分组</DialogTitle>
        </DialogHeader>
        <div className="space-y-1.5 p-5">
          <Label htmlFor="new-script-group-name">分组名称 *</Label>
          <Input
            id="new-script-group-name"
            autoFocus
            value={value}
            aria-invalid={Boolean(error)}
            onChange={(e) => {
              onChange(e.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(e) => e.key === 'Enter' && handleConfirm()}
            placeholder="输入分组名称"
          />
          {error && <p className="text-[11px] text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
            取消
          </Button>
          <Button type="button" onClick={handleConfirm}>
            确定
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface NewScriptModuleForm {
  name: string;
  moduleCode: string;
  groupName: string;
  description: string;
}

export function NewScriptModuleDialog({
  open,
  onOpenChange,
  form,
  setForm,
  groupOptions,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: NewScriptModuleForm;
  setForm: Dispatch<SetStateAction<NewScriptModuleForm>>;
  groupOptions: Array<{ value: string; label: string }>;
  onSubmit: () => void;
}) {
  const [errors, setErrors] = useState<{ name?: string; moduleCode?: string }>({});

  const handleConfirm = () => {
    const next: { name?: string; moduleCode?: string } = {};
    if (!form.name.trim()) next.name = '请输入脚本名称';
    const code = form.moduleCode.trim();
    if (!code) {
      next.moduleCode = '请输入模块标识';
    } else if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(code)) {
      next.moduleCode = '模块标识须为合法 JS 标识符（字母/下划线开头）';
    }
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }
    setErrors({});
    onSubmit();
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) setErrors({});
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>新建脚本模块</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 p-5">
          <div className="space-y-1">
            <Label htmlFor="new-mod-name">脚本名称 *</Label>
            <Input
              id="new-mod-name"
              autoFocus
              value={form.name}
              aria-invalid={Boolean(errors.name)}
              onChange={(e) => {
                setForm((p) => ({ ...p, name: e.target.value }));
                if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
              }}
              placeholder="例如：签名与脱敏工具"
            />
            {errors.name && <p className="text-[11px] text-destructive">{errors.name}</p>}
          </div>
          <div className="space-y-1">
            <Label htmlFor="new-mod-code">模块标识 (JS 标识符) *</Label>
            <Input
              id="new-mod-code"
              value={form.moduleCode}
              aria-invalid={Boolean(errors.moduleCode)}
              onChange={(e) => {
                setForm((p) => ({ ...p, moduleCode: e.target.value }));
                if (errors.moduleCode) setErrors((prev) => ({ ...prev, moduleCode: undefined }));
              }}
              placeholder="signatureUtils"
              className="font-mono"
            />
            {errors.moduleCode && (
              <p className="text-[11px] text-destructive">{errors.moduleCode}</p>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor="new-mod-group">所属分组</Label>
            <SelectField
              id="new-mod-group"
              value={form.groupName}
              onValueChange={(value) => setForm((p) => ({ ...p, groupName: value }))}
              options={groupOptions}
              className="w-full"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="new-mod-desc">说明</Label>
            <Input
              id="new-mod-desc"
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="简要说明该模块用途（可选）"
            />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
            取消
          </Button>
          <Button type="button" onClick={handleConfirm}>
            创建并编辑
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface NewJsPackageForm {
  packageName: string;
  defaultAlias: string;
  version: string;
  description: string;
  bundleCode: string;
  moduleFormat: 'cjs' | 'esm';
}

export function ImportJsPackageDialog({
  open,
  onOpenChange,
  form,
  setForm,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: NewJsPackageForm;
  setForm: Dispatch<SetStateAction<NewJsPackageForm>>;
  onSubmit: () => void;
}) {
  const [errors, setErrors] = useState<{
    packageName?: string;
    defaultAlias?: string;
    bundleCode?: string;
  }>({});

  const handleConfirm = () => {
    const next: { packageName?: string; defaultAlias?: string; bundleCode?: string } = {};
    if (!form.packageName.trim()) next.packageName = '请输入包名';
    if (!form.defaultAlias.trim()) next.defaultAlias = '请输入默认别名';
    if (!form.bundleCode.trim()) next.bundleCode = '请输入或上传 Bundle 源码';
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }
    setErrors({});
    onSubmit();
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) setErrors({});
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2">
            <DialogTitle>导入第三方 JS 包</DialogTitle>
            <label className="inline-flex h-[26px] cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
              <Upload className="h-3 w-3" />
              上传 .js 文件
              <input
                type="file"
                accept=".js,.mjs,.cjs"
                onChange={(e) =>
                  handlePickBundleFile(e, (code) => {
                    setForm((p) => ({ ...p, bundleCode: code }));
                    setErrors((prev) => ({ ...prev, bundleCode: undefined }));
                  })
                }
                className="hidden"
              />
            </label>
          </div>
        </DialogHeader>
        <div className="space-y-3 overflow-y-auto p-5">
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">包名 *</Label>
            <Input
              value={form.packageName}
              aria-invalid={Boolean(errors.packageName)}
              onChange={(e) => {
                setForm((p) => ({ ...p, packageName: e.target.value }));
                if (errors.packageName) setErrors((prev) => ({ ...prev, packageName: undefined }));
              }}
              placeholder="如 dayjs"
              className="font-mono"
            />
            {errors.packageName && (
              <p className="text-[11px] text-destructive">{errors.packageName}</p>
            )}
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">默认别名 *</Label>
            <Input
              value={form.defaultAlias}
              aria-invalid={Boolean(errors.defaultAlias)}
              onChange={(e) => {
                setForm((p) => ({ ...p, defaultAlias: e.target.value }));
                if (errors.defaultAlias) setErrors((prev) => ({ ...prev, defaultAlias: undefined }));
              }}
              placeholder="dayjs"
              className="font-mono"
            />
            {errors.defaultAlias && (
              <p className="text-[11px] text-destructive">{errors.defaultAlias}</p>
            )}
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">模块格式</Label>
            <SelectField
              value={form.moduleFormat}
              onValueChange={(value) =>
                setForm((p) => ({ ...p, moduleFormat: value === 'esm' ? 'esm' : 'cjs' }))
              }
              options={[
                { value: 'cjs', label: 'CommonJS (module.exports)' },
                { value: 'esm', label: 'ES Module (export default / export)' },
              ]}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">版本号</Label>
            <Input
              value={form.version}
              onChange={(e) => setForm((p) => ({ ...p, version: e.target.value }))}
              placeholder="1.0.0"
              className="font-mono"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">用途说明</Label>
            <Input
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="用途说明（可选）"
            />
          </div>
          <div className="space-y-1">
            <LightCodeEditor
              value={form.bundleCode}
              onChange={(v) => {
                setForm((p) => ({ ...p, bundleCode: v }));
                if (errors.bundleCode) setErrors((prev) => ({ ...prev, bundleCode: undefined }));
              }}
              headerTitle="Bundle 源码"
              language="JavaScript"
              rows={8}
            />
            {errors.bundleCode && (
              <p className="text-[11px] text-destructive">{errors.bundleCode}</p>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
            取消
          </Button>
          <Button type="button" onClick={handleConfirm}>
            导入
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface ReplaceJsPackageForm {
  version: string;
  defaultAlias: string;
  description: string;
  bundleCode: string;
}

export function ReplaceJsPackageDialog({
  pkg,
  onClose,
  form,
  setForm,
  replacing,
  onSubmit,
}: {
  pkg: JsPackageDto | null;
  onClose: () => void;
  form: ReplaceJsPackageForm;
  setForm: Dispatch<SetStateAction<ReplaceJsPackageForm>>;
  replacing: boolean;
  onSubmit: () => void;
}) {
  const [errors, setErrors] = useState<{
    version?: string;
    defaultAlias?: string;
    bundleCode?: string;
  }>({});

  const handleConfirm = () => {
    const next: { version?: string; defaultAlias?: string; bundleCode?: string } = {};
    if (!form.version.trim()) next.version = '请输入新版本号';
    if (!form.defaultAlias.trim()) next.defaultAlias = '请输入默认别名';
    if (!form.bundleCode.trim()) next.bundleCode = '请输入或上传 Bundle 源码';
    if (Object.keys(next).length > 0) {
      setErrors(next);
      return;
    }
    setErrors({});
    onSubmit();
  };

  const handleClose = () => {
    setErrors({});
    onClose();
  };

  return (
    <Dialog
      open={pkg !== null}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
    >
      <DialogContent className="sm:max-w-lg">
        {pkg && (
          <>
            <DialogHeader>
              <div className="flex items-center justify-between gap-2">
                <DialogTitle>更新版本 · {pkg.packageName}</DialogTitle>
                <label className="inline-flex h-[26px] shrink-0 cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
                  <Upload className="h-3 w-3" />
                  上传新 .js 文件
                  <input
                    type="file"
                    accept=".js,.mjs,.cjs"
                    onChange={(e) =>
                      handlePickBundleFile(e, (code) => {
                        setForm((f) => ({ ...f, bundleCode: code }));
                        setErrors((prev) => ({ ...prev, bundleCode: undefined }));
                      })
                    }
                    className="hidden"
                  />
                </label>
              </div>
            </DialogHeader>

            <div className="space-y-3 overflow-y-auto p-5">
              <div className="space-y-1">
                <Label htmlFor="replace-pkg-version">新版本号 *</Label>
                <Input
                  id="replace-pkg-version"
                  autoFocus
                  value={form.version}
                  aria-invalid={Boolean(errors.version)}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, version: e.target.value }));
                    if (errors.version) setErrors((prev) => ({ ...prev, version: undefined }));
                  }}
                  placeholder="例如：1.2.0"
                  className="font-mono"
                />
                {errors.version && (
                  <p className="text-[11px] text-destructive">{errors.version}</p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="replace-pkg-alias">默认别名 *</Label>
                <Input
                  id="replace-pkg-alias"
                  value={form.defaultAlias}
                  aria-invalid={Boolean(errors.defaultAlias)}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, defaultAlias: e.target.value }));
                    if (errors.defaultAlias) setErrors((prev) => ({ ...prev, defaultAlias: undefined }));
                  }}
                  placeholder="如 dayjs"
                  className="font-mono"
                />
                {errors.defaultAlias && (
                  <p className="text-[11px] text-destructive">{errors.defaultAlias}</p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="replace-pkg-desc">说明</Label>
                <Input
                  id="replace-pkg-desc"
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="用途或版本变更说明（可选）"
                />
              </div>
              <div className="space-y-1">
                <LightCodeEditor
                  value={form.bundleCode}
                  onChange={(v) => {
                    setForm((f) => ({ ...f, bundleCode: v }));
                    if (errors.bundleCode) setErrors((prev) => ({ ...prev, bundleCode: undefined }));
                  }}
                  headerTitle="源码"
                  compactHeader
                  language="JavaScript"
                  rows={9}
                />
                {errors.bundleCode && (
                  <p className="text-[11px] text-destructive">{errors.bundleCode}</p>
                )}
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={handleClose}>
                取消
              </Button>
              <Button type="button" disabled={replacing} onClick={handleConfirm}>
                {replacing ? '更新中...' : '确认替换'}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
