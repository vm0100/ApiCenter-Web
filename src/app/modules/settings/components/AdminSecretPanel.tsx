import { KeyRound } from 'lucide-react';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';

export interface AdminSecretErrors {
  currentSecret?: string;
  newSecret?: string;
  confirmSecret?: string;
}

interface AdminSecretPanelProps {
  currentSecret: string;
  newSecret: string;
  confirmSecret: string;
  errors: AdminSecretErrors;
  onCurrentSecretChange: (value: string) => void;
  onNewSecretChange: (value: string) => void;
  onConfirmSecretChange: (value: string) => void;
  onClearError: (field: keyof AdminSecretErrors) => void;
  onSubmit: () => void;
}

export function AdminSecretPanel({
  currentSecret,
  newSecret,
  confirmSecret,
  errors,
  onCurrentSecretChange,
  onNewSecretChange,
  onConfirmSecretChange,
  onClearError,
  onSubmit,
}: AdminSecretPanelProps) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 text-xs">
      <section className="w-full space-y-5">
        <div className="flex items-center gap-2.5 border-b border-border/70 pb-3.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <KeyRound className="h-4 w-4" />
          </div>
          <h2 className="text-sm font-semibold text-foreground">控制面管理密钥</h2>
        </div>

        <div className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="current-admin-secret" className="text-foreground">
              旧管理密钥 <span className="text-destructive">*</span>
            </Label>
            <Input
              id="current-admin-secret"
              type="password"
              aria-invalid={Boolean(errors.currentSecret)}
              value={currentSecret}
              onChange={(e) => {
                onCurrentSecretChange(e.target.value);
                if (errors.currentSecret) onClearError('currentSecret');
              }}
              placeholder="请输入当前生效的管理密钥"
            />
            {errors.currentSecret && <p className="text-[11px] text-destructive">{errors.currentSecret}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="new-admin-secret" className="text-foreground">
              新管理密钥 <span className="text-destructive">*</span>
            </Label>
            <Input
              id="new-admin-secret"
              type="password"
              aria-invalid={Boolean(errors.newSecret)}
              value={newSecret}
              onChange={(e) => {
                onNewSecretChange(e.target.value);
                if (errors.newSecret) onClearError('newSecret');
              }}
              placeholder="至少 8 位字符，建议包含字母与数字"
            />
            {errors.newSecret && <p className="text-[11px] text-destructive">{errors.newSecret}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="confirm-admin-secret" className="text-foreground">
              确认新密钥 <span className="text-destructive">*</span>
            </Label>
            <Input
              id="confirm-admin-secret"
              type="password"
              aria-invalid={Boolean(errors.confirmSecret)}
              value={confirmSecret}
              onChange={(e) => {
                onConfirmSecretChange(e.target.value);
                if (errors.confirmSecret) onClearError('confirmSecret');
              }}
              onKeyDown={(e) => e.key === 'Enter' && onSubmit()}
              placeholder="再次输入新管理密钥"
            />
            {errors.confirmSecret && <p className="text-[11px] text-destructive">{errors.confirmSecret}</p>}
          </div>
        </div>
      </section>
    </div>
  );
}
