import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import {
  DescriptorFieldControl,
  getDescriptorSectionLabel,
} from '@/app/modules/connections/components/DescriptorFieldRenderer';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Checkbox } from '@/app/shared/components/ui/checkbox';
import { Input } from '@/app/shared/components/ui/input';
import { CONFIG_FIELD_LABELS } from '@/app/shared/lib/connectionVisuals';
import { evaluateVisibleWhen, getByDotPath } from '@/app/shared/lib/connectorSchemaUtils';
import { cn } from '@/app/shared/lib/utils';
import type {
  ConnectionDto,
  ConnectorDescriptor,
  ConnectorFieldSpec,
  SecretFieldPatch,
} from '@/app/shared/types/apicenter';

interface ConnectionServiceSectionProps {
  conn: ConnectionDto;
  descriptor?: ConnectorDescriptor | null;
  editing: boolean;
  draftConfig: Record<string, unknown>;
  onDraftConfigChange: React.Dispatch<React.SetStateAction<Record<string, unknown>>>;
  secretKeys: string[];
  secretPatchMode: Record<string, SecretFieldPatch>;
  onSecretPatchModeChange: React.Dispatch<React.SetStateAction<Record<string, SecretFieldPatch>>>;
}

type SectionFieldItem =
  | {
      kind: 'config';
      key: string;
      label: string;
      required?: boolean;
      fullWidth?: boolean;
      field: ConnectorFieldSpec;
    }
  | {
      kind: 'secret';
      key: string;
      label: string;
      required?: boolean;
      fullWidth?: boolean;
    };

type FallbackFieldItem =
  | {
      kind: 'fallback-config';
      key: string;
      label: string;
      value: unknown;
      fullWidth?: boolean;
    }
  | {
      kind: 'secret';
      key: string;
      label: string;
      required?: boolean;
      fullWidth?: boolean;
    };

function getSectionTitle(section: string): string {
  return section === 'basic' ? '服务地址&安全' : getDescriptorSectionLabel(section);
}

function formatReadOnlyFieldValue(field: ConnectorFieldSpec, val: unknown): string {
  if (val === undefined || val === null || val === '') return '--';
  if (field.fieldType === 'boolean') return val ? '启用' : '关闭';
  if (field.fieldType === 'key_value' && typeof val === 'object' && !Array.isArray(val)) {
    const entries = Object.entries(val as Record<string, unknown>);
    return entries.length === 0 ? '--' : entries.map(([k, v]) => `${k}=${String(v ?? '')}`).join(', ');
  }
  return String(val);
}

export function ConnectionServiceSection({
  conn,
  descriptor,
  editing,
  draftConfig,
  onDraftConfigChange,
  secretKeys,
  secretPatchMode,
  onSecretPatchModeChange,
}: ConnectionServiceSectionProps) {
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

  const toggleSection = (section: string) => {
    setCollapsedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const sectionedItems = useMemo(() => {
    if (!descriptor) return null;
    const groups = new Map<string, SectionFieldItem[]>();

    for (const field of descriptor.connectionFields) {
      if (!evaluateVisibleWhen(field.visibleWhen, draftConfig)) continue;
      const sec = field.section || 'basic';
      const list = groups.get(sec) ?? [];
      list.push({
        kind: 'config',
        key: field.key,
        label: field.label,
        required: field.required,
        fullWidth: field.fieldType === 'key_value',
        field,
      });
      groups.set(sec, list);
    }

    for (const sf of descriptor.secretFields) {
      if (!evaluateVisibleWhen(sf.visibleWhen, draftConfig) && !conn.secrets?.[sf.key]?.hasValue) {
        continue;
      }
      const sec = sf.section || 'basic';
      const list = groups.get(sec) ?? [];
      const secretItem: SectionFieldItem = {
        kind: 'secret',
        key: sf.key,
        label: sf.label,
        required: sf.required,
      };
      if (sf.key === 'password') {
        const usernameIdx = list.findIndex((item) => item.kind === 'config' && item.key === 'username');
        if (usernameIdx >= 0) {
          list.splice(usernameIdx + 1, 0, secretItem);
        } else {
          list.push(secretItem);
        }
      } else {
        list.push(secretItem);
      }
      groups.set(sec, list);
    }

    return Array.from(groups.entries());
  }, [descriptor, draftConfig, conn.secrets]);

  const fallbackItems = useMemo<FallbackFieldItem[]>(() => {
    const items: FallbackFieldItem[] = Object.entries(draftConfig).map(([k, v]) => ({
      kind: 'fallback-config',
      key: k,
      label: CONFIG_FIELD_LABELS[k] || k,
      value: v,
    }));
    for (const sk of secretKeys) {
      items.push({
        kind: 'secret',
        key: sk,
        label: sk,
      });
    }
    return items;
  }, [draftConfig, secretKeys]);

  const renderSecretControl = (sk: string) => {
    const echo = conn.secrets?.[sk];
    const patch = secretPatchMode[sk] ?? { mode: 'keep' };

    if (!editing) {
      return (
        <span className={echo?.hasValue ? 'text-foreground' : 'text-muted-foreground'}>
          {echo?.hasValue ? '******' : '未配置'}
        </span>
      );
    }

    if (patch.mode === 'keep') {
      return (
        <div className="flex flex-wrap items-center gap-2">
          <span className={echo?.hasValue ? 'text-foreground' : 'text-muted-foreground'}>
            {echo?.hasValue ? '******' : '未配置'}
          </span>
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
      );
    }

    if (patch.mode === 'set') {
      return (
        <div className="flex min-w-0 flex-1 items-center gap-2">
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
            className="min-w-0 flex-1 font-mono"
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
      );
    }

    return (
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
    );
  };

  if (sectionedItems) {
    return (
      <div className="space-y-4 text-xs">
        {sectionedItems.map(([section, items]) => {
          const isOpen = !collapsedSections[section];
          return (
            <div key={section}>
              <button
                type="button"
                onClick={() => toggleSection(section)}
                className="flex w-full items-center gap-2 rounded-md bg-muted/60 px-3.5 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                {isOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                )}
                <span>{getSectionTitle(section)}</span>
              </button>

              {isOpen && (
                <div className="grid grid-cols-1 gap-x-12 gap-y-3.5 px-3.5 py-4 md:grid-cols-2">
                  {items.map((item) => {
                    const val =
                      item.kind === 'config'
                        ? getByDotPath(draftConfig, item.field.key) ?? item.field.defaultValue
                        : undefined;
                    return (
                      <div
                        key={`${item.kind}:${item.key}`}
                        className={cn(
                          'flex min-w-0 items-center gap-3',
                          item.fullWidth && 'md:col-span-2',
                          editing && item.fullWidth && 'items-start',
                        )}
                      >
                        <span title={item.key} className="w-28 shrink-0 text-muted-foreground">
                          {item.label}
                          {editing && item.required && (
                            <span className="ml-0.5 text-destructive">*</span>
                          )}
                          ：
                        </span>
                        <div className="min-w-0 flex-1">
                          {item.kind === 'config' ? (
                            !editing ? (
                              <span className="block truncate text-foreground">
                                {formatReadOnlyFieldValue(item.field, val)}
                              </span>
                            ) : (
                              <DescriptorFieldControl
                                field={item.field}
                                config={draftConfig}
                                hideLabel
                                onChange={(next) => onDraftConfigChange(next)}
                              />
                            )
                          ) : (
                            renderSecretControl(item.key)
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  const isFallbackOpen = !collapsedSections.basic;

  return (
    <div className="space-y-4 text-xs">
      <div>
        <button
          type="button"
          onClick={() => toggleSection('basic')}
          className="flex w-full items-center gap-2 rounded-md bg-muted/60 px-3.5 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-muted"
        >
          {isFallbackOpen ? (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
          )}
          <span>服务地址&amp;安全</span>
        </button>

        {isFallbackOpen && (
          <div className="grid grid-cols-1 gap-x-12 gap-y-3.5 px-3.5 py-4 md:grid-cols-2">
            {fallbackItems.map((item) => (
              <div
                key={`${item.kind}:${item.key}`}
                className={cn('flex min-w-0 items-center gap-3', item.fullWidth && 'md:col-span-2')}
              >
                <span title={item.key} className="w-28 shrink-0 text-muted-foreground">
                  {item.label}：
                </span>
                <div className="min-w-0 flex-1">
                  {item.kind === 'fallback-config' ? (
                    !editing ? (
                      <span className="block truncate text-foreground">
                        {typeof item.value === 'boolean'
                          ? item.value
                            ? '启用'
                            : '关闭'
                          : String(item.value ?? '--')}
                      </span>
                    ) : typeof item.value === 'boolean' ? (
                      <div className="flex items-center gap-2 text-foreground">
                        <Checkbox
                          checked={item.value}
                          onCheckedChange={(checked) =>
                            onDraftConfigChange((prev) => ({
                              ...prev,
                              [item.key]: Boolean(checked),
                            }))
                          }
                        />
                        <span>{item.value ? '启用' : '关闭'}</span>
                      </div>
                    ) : (
                      <Input
                        value={String(item.value ?? '')}
                        onChange={(e) =>
                          onDraftConfigChange((prev) => ({
                            ...prev,
                            [item.key]:
                              typeof item.value === 'number'
                                ? Number(e.target.value)
                                : e.target.value,
                          }))
                        }
                        className="min-w-0 flex-1 font-mono"
                      />
                    )
                  ) : (
                    renderSecretControl(item.key)
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
