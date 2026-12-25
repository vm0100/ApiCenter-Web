import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Loader2, ShieldAlert } from 'lucide-react';
import { login } from '@/app/core/auth/api';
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
import { toast } from '@/app/shared/lib/toast';
import { useAuthStore } from '@/app/stores/authStore';

export function SessionReauthModal() {
  const navigate = useNavigate();
  const open = useAuthStore((s) => s.reauthModalOpen);
  const currentUser = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const cancelReauth = useAuthStore((s) => s.cancelReauth);

  const [userName, setUserName] = useState(currentUser?.userName ?? '');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleCloseToLogin = () => {
    setPassword('');
    setErrorMessage(null);
    cancelReauth();
    navigate('/login', { replace: true });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const resolvedUserName = (userName || currentUser?.userName || '').trim();
    if (!resolvedUserName || !password) {
      setErrorMessage('请输入用户名和密码');
      return;
    }

    setErrorMessage(null);
    setSubmitting(true);
    try {
      const user = await login({ userName: resolvedUserName, password });
      setPassword('');
      setUser(user);
      toast.success('会话已恢复');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && handleCloseToLogin()}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm">
            <ShieldAlert className="h-4 w-4 text-amber-500" />
            登录会话已过期
          </DialogTitle>
          <DialogDescription className="text-xs">
            请重新验证身份以继续当前操作，页面未保存内容不会丢失。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="reauth-username" className="text-xs">
              用户名
            </Label>
            <Input
              id="reauth-username"
              autoComplete="username"
              disabled={submitting}
              value={userName || currentUser?.userName || ''}
              onChange={(e) => {
                setUserName(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="请输入用户名"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reauth-password" className="text-xs">
              密码
            </Label>
            <Input
              id="reauth-password"
              type="password"
              autoComplete="current-password"
              autoFocus
              disabled={submitting}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="请输入密码"
            />
          </div>

          {errorMessage && (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMessage}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={handleCloseToLogin} disabled={submitting}>
              返回登录页
            </Button>
            <Button type="submit" size="sm" disabled={submitting}>
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              重新登录
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
