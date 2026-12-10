import { useState, type FormEvent } from 'react';
import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { verifyAdminSecret } from '@/app/core/http/client';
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
import { toast } from '@/app/shared/lib/toast';
import { useAuthStore } from '@/app/stores/authStore';

export function AdminUnlockModal() {
  const unlockModalOpen = useAuthStore((s) => s.unlockModalOpen);
  const setSecret = useAuthStore((s) => s.setSecret);
  const cancelUnlock = useAuthStore((s) => s.cancelUnlock);

  const [secretInput, setSecretInput] = useState('');
  const [persistLocal, setPersistLocal] = useState(true);
  const [checking, setChecking] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const handleClose = () => {
    setFieldError(null);
    cancelUnlock();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const candidate = secretInput.trim();
    if (!candidate) {
      setFieldError('请输入管理密钥');
      return;
    }
    setChecking(true);
    setFieldError(null);
    try {
      await verifyAdminSecret(candidate);
      setSecret(candidate, persistLocal);
      setSecretInput('');
      toast.success('控制面已解锁');
    } catch (err) {
      setFieldError(err instanceof Error ? err.message : '管理密钥校验失败');
    } finally {
      setChecking(false);
    }
  };

  return (
    <Dialog
      open={unlockModalOpen}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
    >
      <DialogContent className="sm:max-w-md" showCloseButton>
        <form onSubmit={handleSubmit} className="flex flex-col">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Lock className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <DialogTitle>控制面访问解锁</DialogTitle>
                <DialogDescription className="mt-0.5 text-[11px]">
                  请输入 X-Admin-Secret 管理密钥以继续操作
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-3 px-5 py-4">
            <div className="space-y-1.5">
              <Label htmlFor="admin-secret-input">
                管理密钥 <span className="text-destructive">*</span>
              </Label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="admin-secret-input"
                  type="password"
                  autoFocus
                  aria-invalid={Boolean(fieldError)}
                  value={secretInput}
                  onChange={(e) => {
                    setSecretInput(e.target.value);
                    if (fieldError) setFieldError(null);
                  }}
                  placeholder="输入控制面管理密钥..."
                  className="pl-8 font-mono"
                />
              </div>
              {fieldError && <p className="text-[11px] text-destructive">{fieldError}</p>}
            </div>

            <div className="flex items-center gap-2">
              <Checkbox
                id="persist-admin-secret"
                checked={persistLocal}
                onCheckedChange={(checked) => setPersistLocal(Boolean(checked))}
              />
              <Label htmlFor="persist-admin-secret" className="cursor-pointer font-normal text-muted-foreground">
                记住在本机浏览器 (localStorage)
              </Label>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={handleClose}>
              取消
            </Button>
            <Button type="submit" disabled={checking}>
              <ShieldCheck className="h-3.5 w-3.5" />
              {checking ? '验证中...' : '验证并解锁'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
