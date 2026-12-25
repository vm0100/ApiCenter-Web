import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ArrowRight, Eye, EyeOff, Loader2, Workflow } from 'lucide-react';
import { appConfig } from '@/app/app.config';
import { login } from '@/app/core/auth/api';
import { Button } from '@/app/shared/components/ui/button';
import { Checkbox } from '@/app/shared/components/ui/checkbox';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { toast } from '@/app/shared/lib/toast';
import { useAuthStore } from '@/app/stores/authStore';

export function LoginPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const setUser = useAuthStore((s) => s.setUser);

  const [userName, setUserName] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const rawFrom = (location.state as { from?: unknown } | null)?.from;
  const redirectTarget =
    typeof rawFrom === 'string' && rawFrom.startsWith('/') && !rawFrom.startsWith('/login')
      ? rawFrom
      : appConfig.defaultRoute;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedUser = userName.trim();
    if (!trimmedUser || !password) {
      setErrorMessage('请输入用户名和密码');
      return;
    }

    setErrorMessage(null);
    setSubmitting(true);
    try {
      const user = await login({
        userName: trimmedUser,
        password,
        rememberMe,
      });
      setUser(user);
      toast.success('登录成功');
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="canvas-dot-bg relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-background px-6 py-12">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(37,99,235,0.08),transparent_70%)]" />
      <div className="relative z-10 w-full max-w-[380px] rounded-2xl border border-border/80 bg-card/95 p-8 shadow-[0_20px_50px_-20px_rgba(15,23,42,0.12),0_4px_16px_-4px_rgba(15,23,42,0.06)] backdrop-blur-sm">
        <div className="flex flex-col items-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm shadow-primary/25">
            <Workflow className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-lg font-semibold tracking-tight text-foreground">
            {appConfig.appName}
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">使用控制面账号登录</p>
        </div>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="login-username" className="text-xs">
              用户名
            </Label>
            <Input
              id="login-username"
              autoComplete="username"
              autoFocus
              disabled={submitting}
              value={userName}
              onChange={(e) => {
                setUserName(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="请输入用户名"
              className="h-10"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="login-password" className="text-xs">
              密码
            </Label>
            <div className="relative">
              <Input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                disabled={submitting}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="请输入密码"
                className="h-10 pr-9"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={showPassword ? '隐藏密码' : '显示密码'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-0.5">
            <Checkbox
              id="login-remember"
              checked={rememberMe}
              disabled={submitting}
              onCheckedChange={(checked) => setRememberMe(Boolean(checked))}
            />
            <Label htmlFor="login-remember" className="cursor-pointer text-xs font-normal text-muted-foreground">
              保持登录状态
            </Label>
          </div>

          {errorMessage && (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMessage}
            </p>
          )}

          <Button
            type="submit"
            size="lg"
            disabled={submitting}
            className="h-10 w-full rounded-lg text-sm font-medium"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            <span>{submitting ? '登录中...' : '登录'}</span>
            {!submitting && <ArrowRight className="h-4 w-4" />}
          </Button>
        </form>
      </div>
    </div>
  );
}
