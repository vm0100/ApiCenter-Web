import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/app/shared/components/ui/button';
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
import type { UserAccountDto } from '@/app/modules/users/api';

interface ResetPasswordDialogProps {
  user: UserAccountDto | null;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (userId: string, newPassword: string) => Promise<void>;
}

export function ResetPasswordDialog({
  user,
  submitting,
  onClose,
  onSubmit,
}: ResetPasswordDialogProps) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setNewPassword('');
      setConfirmPassword('');
      setError(null);
    }
  }, [user]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (newPassword.length < 8) {
      setError('新密码长度不能少于 8 位，且需包含大小写字母与数字');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的密码不一致');
      return;
    }

    setError(null);
    await onSubmit(user.id, newPassword);
  };

  return (
    <Dialog open={Boolean(user)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle className="text-sm">重置密码</DialogTitle>
          <DialogDescription className="text-xs">
            为 {user?.displayName} ({user?.userName}) 设置新密码，该用户现有会话将立即失效。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="reset-new-password" className="text-xs">
              新密码
            </Label>
            <Input
              id="reset-new-password"
              type="password"
              disabled={submitting}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="至少 8 位，含大小写字母与数字"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reset-confirm-password" className="text-xs">
              确认新密码
            </Label>
            <Input
              id="reset-confirm-password"
              type="password"
              disabled={submitting}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="再次输入新密码"
            />
          </div>

          {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={submitting}>
              取消
            </Button>
            <Button type="submit" size="sm" disabled={submitting}>
              {submitting ? '重置中...' : '确认重置'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
