import { useMemo } from 'react';
import { Check, Search } from 'lucide-react';
import {
  DescriptorFieldControl,
  getDescriptorSectionLabel,
} from '@/app/modules/connections/components/DescriptorFieldRenderer';
import { ConnectorIconBadge } from '@/app/shared/components/ConnectorIconBadge';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { Textarea } from '@/app/shared/components/ui/textarea';
import {
  evaluateVisibleWhen,
  getByDotPath,
  setByDotPath,
} from '@/app/shared/lib/connectorSchemaUtils';
import type { ConnectorDescriptor, ConnectorFieldSpec } from '@/app/shared/types/apicenter';

interface WizardProviderStepProps {
  categories: Array<{ id: string; label: string }>;
  activeCategory: string;
  onCategoryChange: (cat: string) => void;
  searchText: string;
  onSearchTextChange: (text: string) => void;
  loadingCatalog: boolean;
  groupedCatalog: Array<[string, ConnectorDescriptor[]]>;
  selectedProvider: string;
  onSelectProvider: (item: ConnectorDescriptor) => void;
  onQuickNext: (item: ConnectorDescriptor) => void;
}

export function WizardProviderStep({
  categories,
  activeCategory,
  onCategoryChange,
  searchText,
  onSearchTextChange,
  loadingCatalog,
  groupedCatalog,
  selectedProvider,
  onSelectProvider,
  onQuickNext,
}: WizardProviderStepProps) {
  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      <ScrollArea className="w-40 shrink-0 border-r border-border bg-muted/30">
        <div className="py-2">
          {categories.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onCategoryChange(cat.id)}
                className={`flex w-full items-center justify-between px-4 py-2.5 text-left text-xs transition-colors ${
                  active
                    ? 'bg-primary/10 font-semibold text-primary'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                <span className="truncate">{cat.label}</span>
              </button>
            );
          })}
        </div>
      </ScrollArea>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-card">
        <div className="shrink-0 px-5 pt-4 pb-3">
          <div className="relative">
            <Input
              value={searchText}
              onChange={(e) => onSearchTextChange(e.target.value)}
              placeholder="请输入连接器名称、协议类型..."
              className="pr-9"
            />
            <Search className="pointer-events-none absolute top-1/2 right-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          </div>
        </div>

        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-5 px-5 pb-6">
            {loadingCatalog ? (
              <div className="py-16 text-center text-xs text-muted-foreground">正在加载连接器类型...</div>
            ) : groupedCatalog.length === 0 ? (
              <div className="py-16 text-center text-xs text-muted-foreground">未找到匹配的连接器类型</div>
            ) : (
              groupedCatalog.map(([catLabel, items]) => (
                <section key={catLabel}>
                  <h3 className="mb-2.5 text-xs font-medium text-muted-foreground">{catLabel}</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {items.map((item) => {
                      const isSelected = selectedProvider === item.providerCode;
                      return (
                        <button
                          key={item.providerCode}
                          type="button"
                          onClick={() => onSelectProvider(item)}
                          onDoubleClick={() => onQuickNext(item)}
                          className={`group relative flex items-start gap-3.5 rounded-lg border p-4 text-left transition-all ${
                            isSelected
                              ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                              : 'border-border bg-card hover:border-primary/50 hover:bg-muted/30'
                          }`}
                        >
                          <ConnectorIconBadge
                            providerCode={item.providerCode}
                            icon={item.icon}
                          />
                          <div className="min-w-0 flex-1 pr-4">
                            <div className="text-[13px] font-semibold text-foreground">{item.displayName}</div>
                            <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-muted-foreground">
                              {item.description}
                            </p>
                          </div>
                          {isSelected && (
                            <span className="absolute top-3 right-3 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))
            )}
          </div>
        </ScrollArea>
      </div>
    </div>
  );
}

interface WizardBasicStepProps {
  selectedItem: ConnectorDescriptor;
  name: string;
  onNameChange: (v: string) => void;
  code: string;
  onCodeChange: (v: string) => void;
  groupName: string;
  onGroupNameChange: (v: string) => void;
  description: string;
  onDescriptionChange: (v: string) => void;
  errors?: Record<string, string>;
}

export function WizardBasicStep({
  selectedItem,
  name,
  onNameChange,
  code,
  onCodeChange,
  groupName,
  onGroupNameChange,
  description,
  onDescriptionChange,
  errors = {},
}: WizardBasicStepProps) {
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="px-6 py-5">
        <div className="w-full space-y-4 text-xs">
          <div className="space-y-1.5">
            <Label>
              连接名称 <span className="text-destructive">*</span>
            </Label>
            <Input
              autoFocus
              aria-invalid={Boolean(errors.name)}
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder={`例如：业务 ${selectedItem.displayName}`}
            />
            {errors.name && <p className="text-[11px] text-destructive">{errors.name}</p>}
          </div>

          <div className="space-y-1.5">
            <Label>
              连接编码 <span className="text-destructive">*</span>
            </Label>
            <Input
              aria-invalid={Boolean(errors.code)}
              value={code}
              onChange={(e) => onCodeChange(e.target.value)}
              placeholder={`例如：conn_${selectedItem.providerCode}_prod`}
              className="font-mono"
            />
            {errors.code ? (
              <p className="text-[11px] text-destructive">{errors.code}</p>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                在服务编排节点中引用此连接的唯一标识（字母开头，支持字母、数字、下划线）
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label>所属分组</Label>
            <Input
              value={groupName}
              onChange={(e) => onGroupNameChange(e.target.value)}
              placeholder="核心业务 / 外部系统 / 基础设施"
            />
          </div>

          <div className="space-y-1.5">
            <Label>用途说明</Label>
            <Textarea
              rows={3}
              value={description}
              onChange={(e) => onDescriptionChange(e.target.value)}
              placeholder="描述该连接对接的系统环境、权限范围或注意事项..."
            />
          </div>
        </div>
      </div>
    </ScrollArea>
  );
}

interface WizardEndpointStepProps {
  selectedItem: ConnectorDescriptor;
  config: Record<string, unknown>;
  onConfigChange: (nextConfig: Record<string, unknown>) => void;
  secrets: Record<string, string>;
  onSecretChange: (key: string, value: string) => void;
  errors?: Record<string, string>;
}

export function WizardEndpointStep({
  selectedItem,
  config,
  onConfigChange,
  secrets,
  onSecretChange,
  errors = {},
}: WizardEndpointStepProps) {
  const sectionedFields = useMemo(() => {
    const groups = new Map<string, ConnectorFieldSpec[]>();
    for (const field of selectedItem.connectionFields) {
      if (!evaluateVisibleWhen(field.visibleWhen, config)) continue;
      const sec = field.section || 'basic';
      const list = groups.get(sec) ?? [];
      list.push(field);
      groups.set(sec, list);
    }
    return Array.from(groups.entries());
  }, [selectedItem.connectionFields, config]);

  const visibleSecrets = useMemo(
    () => selectedItem.secretFields.filter((sf) => evaluateVisibleWhen(sf.visibleWhen, config)),
    [selectedItem.secretFields, config],
  );

  if (selectedItem.providerCode === 'mysql') {
    const fieldMap = new Map(selectedItem.connectionFields.map((f) => [f.key, f]));
    const hostVal = getByDotPath(config, 'host');
    const portVal = getByDotPath(config, 'port') ?? fieldMap.get('port')?.defaultValue ?? 3306;
    const usernameVal = getByDotPath(config, 'username');
    const databaseVal = getByDotPath(config, 'database');
    const charsetField = fieldMap.get('charset');
    const charsetOptions = (charsetField?.options ?? ['utf8', 'utf8mb4', 'gbk', 'latin1']).map((opt) => ({
      value: opt,
      label: opt,
    }));
    const charsetVal = String(getByDotPath(config, 'charset') ?? charsetField?.defaultValue ?? 'utf8');

    return (
      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-5 px-6 py-5 text-xs">
          <div className="rounded-md bg-muted/50 px-3.5 py-2 text-xs font-medium text-foreground">
            服务地址&amp;安全
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-x-4">
              <Label className="justify-start text-xs font-normal text-foreground">
                数据库服务器 <span className="text-destructive">*</span>
              </Label>
              <div className="space-y-1">
                <Input
                  aria-invalid={Boolean(errors.host)}
                  value={hostVal === undefined || hostVal === null ? '' : String(hostVal)}
                  onChange={(e) => onConfigChange(setByDotPath(config, 'host', e.target.value))}
                  placeholder="请输入数据库服务器"
                />
                {errors.host && <p className="text-[11px] text-destructive">{errors.host}</p>}
              </div>
            </div>

            <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-x-4">
              <Label className="justify-start text-xs font-normal text-foreground">
                数据库端口 <span className="text-destructive">*</span>
              </Label>
              <div className="space-y-1">
                <Input
                  type="number"
                  aria-invalid={Boolean(errors.port)}
                  value={portVal === undefined || portVal === null ? '' : String(portVal)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    onConfigChange(setByDotPath(config, 'port', raw === '' ? '' : Number(raw)));
                  }}
                />
                {errors.port && <p className="text-[11px] text-destructive">{errors.port}</p>}
              </div>
            </div>

            <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-x-4">
              <Label className="justify-start text-xs font-normal text-foreground">
                用户名 <span className="text-destructive">*</span>
              </Label>
              <div className="space-y-1">
                <Input
                  aria-invalid={Boolean(errors.username)}
                  value={usernameVal === undefined || usernameVal === null ? '' : String(usernameVal)}
                  onChange={(e) => onConfigChange(setByDotPath(config, 'username', e.target.value))}
                  placeholder="请输入用户名"
                />
                {errors.username && <p className="text-[11px] text-destructive">{errors.username}</p>}
              </div>
            </div>

            <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-x-4">
              <Label className="justify-start text-xs font-normal text-foreground">
                密码 <span className="text-destructive">*</span>
              </Label>
              <div className="space-y-1">
                <Input
                  type="password"
                  aria-invalid={Boolean(errors['secret.password'])}
                  value={secrets.password ?? ''}
                  onChange={(e) => onSecretChange('password', e.target.value)}
                  placeholder="请输入密码"
                />
                {errors['secret.password'] && (
                  <p className="text-[11px] text-destructive">{errors['secret.password']}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-x-4">
              <Label className="justify-start text-xs font-normal text-foreground">
                数据库 <span className="text-destructive">*</span>
              </Label>
              <div className="space-y-1">
                <Input
                  aria-invalid={Boolean(errors.database)}
                  value={databaseVal === undefined || databaseVal === null ? '' : String(databaseVal)}
                  onChange={(e) => onConfigChange(setByDotPath(config, 'database', e.target.value))}
                  placeholder="请输入数据库"
                />
                {errors.database && <p className="text-[11px] text-destructive">{errors.database}</p>}
              </div>
            </div>

            <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-x-4">
              <Label className="justify-start text-xs font-normal text-foreground">
                连接编码 <span className="text-destructive">*</span>
              </Label>
              <div className="space-y-1">
                <SelectField
                  value={charsetVal}
                  onValueChange={(next) => onConfigChange(setByDotPath(config, 'charset', next))}
                  options={charsetOptions}
                  placeholder="请选择连接编码"
                />
                {errors.charset && <p className="text-[11px] text-destructive">{errors.charset}</p>}
              </div>
            </div>
          </div>
        </div>
      </ScrollArea>
    );
  }

  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="px-6 py-5">
        <div className="w-full space-y-5 text-xs">
          {sectionedFields.map(([section, fields]) => (
            <section key={section} className="space-y-3.5">
              <div className="border-b border-border/60 pb-1 text-[11px] font-semibold text-muted-foreground">
                {getDescriptorSectionLabel(section)}
              </div>
              <div className="space-y-3.5">
                {fields.map((field) => (
                  <DescriptorFieldControl
                    key={field.key}
                    field={field}
                    config={config}
                    error={errors[field.key]}
                    onChange={onConfigChange}
                  />
                ))}
              </div>
            </section>
          ))}

          {visibleSecrets.length > 0 && (
            <section className="space-y-3.5">
              <div className="border-b border-border/60 pb-1 text-[11px] font-semibold text-muted-foreground">
                加密凭证
              </div>
              <div className="space-y-3.5">
                {visibleSecrets.map((sf) => (
                  <div key={sf.key} className="space-y-1.5">
                    <Label>
                      {sf.label} {sf.required && <span className="text-destructive">*</span>}
                    </Label>
                    <Input
                      type="password"
                      aria-invalid={Boolean(errors[`secret.${sf.key}`])}
                      value={secrets[sf.key] ?? ''}
                      onChange={(e) => onSecretChange(sf.key, e.target.value)}
                      placeholder="留空可稍后在连接详情中补录（AES-256-GCM 加密保存）"
                      className="font-mono"
                    />
                    {errors[`secret.${sf.key}`] ? (
                      <p className="text-[11px] text-destructive">{errors[`secret.${sf.key}`]}</p>
                    ) : (
                      sf.description && <p className="text-[11px] text-muted-foreground">{sf.description}</p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </ScrollArea>
  );
}
