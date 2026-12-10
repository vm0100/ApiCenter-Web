import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Checkbox } from '@/app/shared/components/ui/checkbox';
import { Input } from '@/app/shared/components/ui/input';
import { CONFIG_FIELD_LABELS } from '@/app/shared/lib/connectionVisuals';
import type { ConnectionDto, SecretFieldPatch } from '@/app/shared/types/apicenter';

interface ConnectionServiceSectionProps {
  conn: ConnectionDto;
  editing: boolean;
  draftConfig: Record<string, unknown>;
  onDraftConfigChange: React.Dispatch<React.SetStateAction<Record<string, unknown>>>;
  secretKeys: string[];
  secretPatchMode: Record<string, SecretFieldPatch>;
  onSecretPatchModeChange: React.Dispatch<React.SetStateAction<Record<string, SecretFieldPatch>>>;
}

export function ConnectionServiceSection({
  conn,
  editing,
  draftConfig,
  onDraftConfigChange,
  secretKeys,
  secretPatchMode,
  onSecretPatchModeChange,
}: ConnectionServiceSectionProps) {
  const [secAddrOpen, setSecAddrOpen] = useState(true);
  const [secCredOpen, setSecCredOpen] = useState(true);

  return (
    <div className="space-y-4 text-xs">
      <div>
        <button
          type="button"
          onClick={() => setSecAddrOpen((o) => !o)}
          className="flex w-full items-center gap-2 rounded-md bg-muted/60 px-3.5 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-muted"
        >
          {secAddrOpen ? (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
          )}
          <span>服务地址与安全</span>
        </button>

        {secAddrOpen && (
          <div className="grid grid-cols-1 gap-x-8 gap-y-4 px-3.5 py-4 md:grid-cols-2">
            {Object.entries(draftConfig).map(([k, v]) => {
              const label = CONFIG_FIELD_LABELS[k] || k;
              return (
                <div key={k} className="flex items-center gap-3">
                  <span className="w-32 shrink-0 text-muted-foreground">{label}：</span>
                  {!editing ? (
                    <span className="min-w-0 flex-1 truncate font-mono text-foreground">
                      {typeof v === 'boolean' ? (v ? '启用' : '关闭') : String(v ?? '--')}
                    </span>
                  ) : typeof v === 'boolean' ? (
                    <div className="flex items-center gap-2 text-foreground">
                      <Checkbox
                        checked={v}
                        onCheckedChange={(checked) =>
                          onDraftConfigChange((prev) => ({ ...prev, [k]: Boolean(checked) }))
                        }
                      />
                      <span>{v ? '启用' : '关闭'}</span>
                    </div>
                  ) : (
                    <Input
                      value={String(v ?? '')}
                      onChange={(e) =>
                        onDraftConfigChange((prev) => ({
                          ...prev,
                          [k]: typeof v === 'number' ? Number(e.target.value) : e.target.value,
                        }))
                      }
                      className="min-w-0 flex-1 font-mono"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div>
        <button
          type="button"
          onClick={() => setSecCredOpen((o) => !o)}
          className="flex w-full items-center gap-2 rounded-md bg-muted/60 px-3.5 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-muted"
        >
          {secCredOpen ? (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
          )}
          <span>敏感凭证</span>
        </button>

        {secCredOpen && (
          <div className="space-y-3 px-3.5 py-4">
            {secretKeys.map((sk) => {
              const echo = conn.secrets?.[sk];
              const patch = secretPatchMode[sk] ?? { mode: 'keep' };
              return (
                <div key={sk} className="flex flex-wrap items-center gap-3">
                  <span className="w-32 shrink-0 font-mono text-muted-foreground">{sk}：</span>
                  {!editing ? (
                    <Badge variant={echo?.hasValue ? 'secondary' : 'outline'} className="font-mono">
                      {echo?.hasValue ? '••••••••（已配置）' : '未配置'}
                    </Badge>
                  ) : patch.mode === 'keep' ? (
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className="font-mono">
                        {echo?.hasValue ? '••••••••（已配置）' : '未配置'}
                      </Badge>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() =>
                          onSecretPatchModeChange((p) => ({ ...p, [sk]: { mode: 'set', value: '' } }))
                        }
                      >
                        修改
                      </Button>
                      {echo?.hasValue && (
                        <Button
                          type="button"
                          variant="destructive"
                          size="xs"
                          onClick={() =>
                            onSecretPatchModeChange((p) => ({ ...p, [sk]: { mode: 'clear' } }))
                          }
                        >
                          清除
                        </Button>
                      )}
                    </div>
                  ) : patch.mode === 'set' ? (
                    <div className="flex items-center gap-2">
                      <Input
                        size="sm"
                        type="password"
                        value={patch.value}
                        onChange={(e) =>
                          onSecretPatchModeChange((p) => ({
                            ...p,
                            [sk]: { mode: 'set', value: e.target.value },
                          }))
                        }
                        placeholder="输入新凭证值"
                        className="w-64 font-mono"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() =>
                          onSecretPatchModeChange((p) => ({ ...p, [sk]: { mode: 'keep' } }))
                        }
                      >
                        取消
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Badge variant="destructive">保存时清除</Badge>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() =>
                          onSecretPatchModeChange((p) => ({ ...p, [sk]: { mode: 'keep' } }))
                        }
                      >
                        撤销
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
