import { ShieldCheck } from 'lucide-react';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { Switch } from '@/app/shared/components/ui/switch';
import type { RuntimeSettingsDto } from '@/app/shared/types/apicenter';

export interface RuntimeSecurityErrors {
  maxRedirects?: string;
}

interface RuntimeSecurityPanelProps {
  settings: RuntimeSettingsDto;
  errors: RuntimeSecurityErrors;
  onChange: (next: RuntimeSettingsDto) => void;
  onClearError: (field: keyof RuntimeSecurityErrors) => void;
}

export function RuntimeSecurityPanel({
  settings,
  errors,
  onChange,
  onClearError,
}: RuntimeSecurityPanelProps) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 text-xs">
      <section className="w-full space-y-5">
        <div className="flex items-center gap-2.5 border-b border-border/70 pb-3.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <h2 className="text-sm font-semibold text-foreground">出站网络与 SSRF 防护</h2>
        </div>

        <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/20 px-4 py-3">
          <div>
            <Label htmlFor="ssrf-guard-switch" className="text-xs font-medium text-foreground">
              SSRF 防护
            </Label>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              开启后自动阻断命中内网保留网段的出站 HTTP 请求
            </p>
          </div>
          <Switch
            id="ssrf-guard-switch"
            checked={settings.blockPrivateNetworks}
            onCheckedChange={(checked) =>
              onChange({
                ...settings,
                blockPrivateNetworks: Boolean(checked),
              })
            }
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="allowed-cidrs-input" className="text-foreground">
            放行 CIDR 白名单
          </Label>
          <Input
            id="allowed-cidrs-input"
            value={settings.allowedOutboundCidrs.join(', ')}
            onChange={(e) =>
              onChange({
                ...settings,
                allowedOutboundCidrs: e.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
            placeholder="多个网段以逗号分隔，例如 10.0.0.0/8"
            className="font-mono"
          />
          <p className="text-[11px] text-muted-foreground">
            白名单优先级高于内网阻断，留空则不额外放行私有网段
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="blocked-cidrs-input" className="text-foreground">
            阻断 CIDR 列表
          </Label>
          <Input
            id="blocked-cidrs-input"
            value={settings.blockedCidrs.join(', ')}
            onChange={(e) =>
              onChange({
                ...settings,
                blockedCidrs: e.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
            placeholder="逗号分隔"
            className="font-mono"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="max-redirects-input" className="text-foreground">
            最大重定向次数
          </Label>
          <Input
            id="max-redirects-input"
            type="number"
            min={0}
            max={10}
            aria-invalid={Boolean(errors.maxRedirects)}
            value={settings.maxRedirects}
            onChange={(e) => {
              onChange({
                ...settings,
                maxRedirects: Number(e.target.value),
              });
              if (errors.maxRedirects) {
                onClearError('maxRedirects');
              }
            }}
            className="font-mono tabular-nums"
          />
          {errors.maxRedirects ? (
            <p className="text-[11px] text-destructive">{errors.maxRedirects}</p>
          ) : (
            <p className="text-[11px] text-muted-foreground">允许范围 0 – 10，设为 0 表示禁止 3xx 跳转</p>
          )}
        </div>
      </section>
    </div>
  );
}
