import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/app/shared/components/ui/button';
import { Checkbox } from '@/app/shared/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/shared/components/ui/dialog';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { Switch } from '@/app/shared/components/ui/switch';
import type { RoleAccountDto, UserAccountDto } from '@/app/modules/users/api';

interface UserFormDialogProps {
  open: boolean;
  editingUser: UserAccountDto | null;
  roles: RoleAccountDto[];
  submitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (payload: {
    userName: string;
    displayName: string;
    email: string | null;
    password: string;
    roles: string[];
    isEnabled: boolean;
  }) => Promise<void>;
}

export function UserFormDialog({
  open,
  editingUser,
  roles,
  submitting,
  onOpenChange,
  onSubmit,
}: UserFormDialogProps) {
  const [userName, setUserName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [selectedRoles, setSelectedRoles] = useState<string[]>(['Developer']);
  const [isEnabled, setIsEnabled] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingUser) {
      setUserName(editingUser.userName);
      setDisplayName(editingUser.displayName);
      setEmail(editingUser.email ?? '');
      setPassword('');
      setSelectedRoles(editingUser.roles);
      setIsEnabled(editingUser.isEnabled);
    } else {
      setUserName('');
      setDisplayName('');
      setEmail('');
      setPassword('');
      setSelectedRoles(['Developer']);
      setIsEnabled(true);
    }
    setError(null);
  }, [open, editingUser]);

  const toggleRole = (roleName: string, checked: boolean) => {
    setSelectedRoles((prev) =>
      checked ? [...new Set([...prev, roleName])] : prev.filter((r) => r !== roleName),
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser && !userName.trim()) {
      setError('请输入用户名');
      return;
    }
    if (!displayName.trim()) {
      setError('请输入显示名称');
      return;
    }
    if (!editingUser && password.length < 8) {
      setError('初始密码长度不能少于 8 位，且需包含大小写字母与数字');
      return;
    }
    if (selectedRoles.length === 0) {
      setError('请至少选择一个角色');
      return;
    }

    setError(null);
    await onSubmit({
      userName: userName.trim(),
      displayName: displayName.trim(),
      email: email.trim() || null,
      password,
      roles: selectedRoles,
      isEnabled,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle className="text-sm">{editingUser ? '编辑用户' : '新建用户'}</DialogTitle>
          <DialogDescription className="text-xs">
            {editingUser ? `修改 ${editingUser.userName} 的资料、状态与角色权限。` : '创建控制面账号并分配 RBAC 角色。'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="user-form-username" className="text-xs">
              用户名
            </Label>
            <Input
              id="user-form-username"
              disabled={submitting || Boolean(editingUser)}
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              placeholder="例如 zhangsan"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="user-form-displayname" className="text-xs">
              显示名称
            </Label>
            <Input
              id="user-form-displayname"
              disabled={submitting}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="例如 张三"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="user-form-email" className="text-xs">
              邮箱（可选）
            </Label>
            <Input
              id="user-form-email"
              type="email"
              disabled={submitting}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="user@company.com"
            />
          </div>

          {!editingUser && (
            <div className="space-y-1.5">
              <Label htmlFor="user-form-password" className="text-xs">
                初始密码
              </Label>
              <Input
                id="user-form-password"
                type="password"
                disabled={submitting}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="至少 8 位，含大小写字母与数字"
              />
            </div>
          )}

          <div className="space-y-2">
            <Label className="text-xs">分配角色</Label>
            <div className="space-y-2 rounded-lg border border-border p-3">
              {roles.map((role) => (
                <label key={role.name} className="flex cursor-pointer items-start gap-2.5">
                  <Checkbox
                    checked={selectedRoles.includes(role.name)}
                    disabled={submitting}
                    onCheckedChange={(checked) => toggleRole(role.name, Boolean(checked))}
                    className="mt-0.5"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-foreground">
                      {role.displayName} <span className="font-normal text-muted-foreground">({role.name})</span>
                    </div>
                    <div className="text-[11px] text-muted-foreground">{role.description}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
            <div>
              <div className="text-xs font-medium text-foreground">启用账号</div>
              <div className="text-[11px] text-muted-foreground">禁用后该用户现有会话将立即失效</div>
            </div>
            <Switch checked={isEnabled} disabled={submitting} onCheckedChange={setIsEnabled} />
          </div>

          {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={submitting}>
              取消
            </Button>
            <Button type="submit" size="sm" disabled={submitting}>
              {submitting ? '保存中...' : '保存'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
