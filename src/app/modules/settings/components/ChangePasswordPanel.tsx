import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';

export interface ChangePasswordErrors {
  currentPassword?: string;
  newPassword?: string;
  confirmPassword?: string;
}

interface ChangePasswordPanelProps {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  errors: ChangePasswordErrors;
  onCurrentPasswordChange: (value: string) => void;
  onNewPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
  onClearError: (field: keyof ChangePasswordErrors) => void;
  onSubmit: () => void;
}

export function ChangePasswordPanel({
  currentPassword,
  newPassword,
  confirmPassword,
  errors,
  onCurrentPasswordChange,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onClearError,
  onSubmit,
}: ChangePasswordPanelProps) {
  return (
    <div className="min-h-0 flex-1 overflow-auto p-6">
      <div className="max-w-lg space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-foreground">修改当前账号密码</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            新密码至少 8 位，需包含大小写字母和数字。修改后其他设备的登录会话将立即失效。
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-current-password" className="text-xs">
            当前密码
          </Label>
          <Input
            id="settings-current-password"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => {
              onCurrentPasswordChange(e.target.value);
              onClearError('currentPassword');
            }}
            placeholder="请输入当前密码"
          />
          {errors.currentPassword && (
            <p className="text-xs text-destructive">{errors.currentPassword}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-new-password" className="text-xs">
            新密码
          </Label>
          <Input
            id="settings-new-password"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => {
              onNewPasswordChange(e.target.value);
              onClearError('newPassword');
            }}
            placeholder="至少 8 位，含大小写字母与数字"
          />
          {errors.newPassword && (
            <p className="text-xs text-destructive">{errors.newPassword}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-confirm-password" className="text-xs">
            确认新密码
          </Label>
          <Input
            id="settings-confirm-password"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => {
              onConfirmPasswordChange(e.target.value);
              onClearError('confirmPassword');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onSubmit();
              }
            }}
            placeholder="再次输入新密码"
          />
          {errors.confirmPassword && (
            <p className="text-xs text-destructive">{errors.confirmPassword}</p>
          )}
        </div>
      </div>
    </div>
  );
}
