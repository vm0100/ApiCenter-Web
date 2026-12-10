import { Check, Search } from 'lucide-react';
import { Button } from '@/app/shared/components/ui/button';
import { Checkbox } from '@/app/shared/components/ui/checkbox';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { Textarea } from '@/app/shared/components/ui/textarea';
import { getConnectionProviderVisual } from '@/app/shared/lib/connectionVisuals';
import type { ConnectionDto, ConnectionTypeOptionDto } from '@/app/shared/types/apicenter';

const HTTP_AUTH_OPTIONS = [
  { value: 'bearer', label: 'Bearer Token' },
  { value: 'none', label: '无认证' },
];

interface WizardProviderStepProps {
  categories: Array<{ id: 'all' | ConnectionTypeOptionDto['category']; label: string }>;
  activeCategory: 'all' | ConnectionTypeOptionDto['category'];
  onCategoryChange: (cat: 'all' | ConnectionTypeOptionDto['category']) => void;
  searchText: string;
  onSearchTextChange: (text: string) => void;
  loadingCatalog: boolean;
  groupedCatalog: Array<[string, ConnectionTypeOptionDto[]]>;
  selectedProvider: ConnectionDto['providerType'] | '';
  onSelectProvider: (item: ConnectionTypeOptionDto) => void;
  onQuickNext: (item: ConnectionTypeOptionDto) => void;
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
                      const visual = getConnectionProviderVisual(item.providerType);
                      const Icon = visual.Icon;
                      const isSelected = selectedProvider === item.providerType;
                      return (
                        <button
                          key={item.providerType}
                          type="button"
                          onClick={() => onSelectProvider(item)}
                          onDoubleClick={() => onQuickNext(item)}
                          className={`group relative flex items-start gap-3.5 rounded-lg border p-4 text-left transition-all ${
                            isSelected
                              ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                              : 'border-border bg-card hover:border-primary/50 hover:bg-muted/30'
                          }`}
                        >
                          <div
                            className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg ${visual.bgClass}`}
                          >
                            <Icon className="h-4 w-4" />
                            <span className="mt-0.5 text-[9px] leading-none font-semibold opacity-95">
                              {visual.shortTag}
                            </span>
                          </div>
                          <div className="min-w-0 flex-1 pr-4">
                            <div className="text-[13px] font-semibold text-foreground">{item.title}</div>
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
  selectedItem: ConnectionTypeOptionDto;
  name: string;
  onNameChange: (v: string) => void;
  code: string;
  onCodeChange: (v: string) => void;
  groupName: string;
  onGroupNameChange: (v: string) => void;
  description: string;
  onDescriptionChange: (v: string) => void;
  errors?: Record<string, string>;
  onChangeType: () => void;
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
  onChangeType,
}: WizardBasicStepProps) {
  const selectedVisual = getConnectionProviderVisual(selectedItem.providerType);
  const SelectedIcon = selectedVisual.Icon;

  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="px-8 py-6">
        <div className="mb-6 flex items-center justify-between rounded-lg border border-border bg-muted/40 px-4 py-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-9 w-9 shrink-0 flex-col items-center justify-center rounded-lg ${selectedVisual.bgClass}`}
            >
              <SelectedIcon className="h-3.5 w-3.5" />
              <span className="mt-0.5 text-[8px] leading-none font-semibold">
                {selectedVisual.shortTag}
              </span>
            </div>
            <div>
              <div className="text-xs font-semibold text-foreground">{selectedItem.title}</div>
              <div className="text-[11px] text-muted-foreground">{selectedItem.description}</div>
            </div>
          </div>
          <Button type="button" variant="link" size="sm" onClick={onChangeType}>
            更换类型
          </Button>
        </div>

        <div className="max-w-lg space-y-4 text-xs">
          <div className="space-y-1.5">
            <Label>
              连接名称 <span className="text-destructive">*</span>
            </Label>
            <Input
              autoFocus
              aria-invalid={Boolean(errors.name)}
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder={
                selectedItem.kind === 'http'
                  ? '例如：CRM 开放接口'
                  : selectedItem.kind === 'redis'
                    ? '例如：共享业务缓存'
                    : '例如：ERP 订单生产库'
              }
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
              placeholder={
                selectedItem.kind === 'http'
                  ? 'crm_api'
                  : selectedItem.kind === 'redis'
                    ? 'shared_redis'
                    : 'erp_mysql'
              }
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
  selectedItem: ConnectionTypeOptionDto;
  name: string;
  code: string;
  groupName: string;
  baseUrl: string;
  onBaseUrlChange: (v: string) => void;
  timeoutMs: number;
  onTimeoutMsChange: (v: number) => void;
  authType: 'bearer' | 'none';
  onAuthTypeChange: (v: 'bearer' | 'none') => void;
  host: string;
  onHostChange: (v: string) => void;
  port: number;
  onPortChange: (v: number) => void;
  database: string;
  onDatabaseChange: (v: string) => void;
  username: string;
  onUsernameChange: (v: string) => void;
  readOnly: boolean;
  onReadOnlyChange: (v: boolean) => void;
  keyPrefix: string;
  onKeyPrefixChange: (v: string) => void;
  secretValue: string;
  onSecretValueChange: (v: string) => void;
  errors?: Record<string, string>;
  onEditBasic: () => void;
}

export function WizardEndpointStep({
  selectedItem,
  name,
  code,
  groupName,
  baseUrl,
  onBaseUrlChange,
  timeoutMs,
  onTimeoutMsChange,
  authType,
  onAuthTypeChange,
  host,
  onHostChange,
  port,
  onPortChange,
  database,
  onDatabaseChange,
  username,
  onUsernameChange,
  readOnly,
  onReadOnlyChange,
  keyPrefix,
  onKeyPrefixChange,
  secretValue,
  onSecretValueChange,
  errors = {},
  onEditBasic,
}: WizardEndpointStepProps) {
  const selectedVisual = getConnectionProviderVisual(selectedItem.providerType);
  const SelectedIcon = selectedVisual.Icon;

  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="px-8 py-6">
        <div className="mb-6 flex items-center justify-between rounded-lg border border-border bg-muted/40 px-4 py-3 text-xs">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={`flex h-9 w-9 shrink-0 flex-col items-center justify-center rounded-lg ${selectedVisual.bgClass}`}
            >
              <SelectedIcon className="h-3.5 w-3.5" />
              <span className="mt-0.5 text-[8px] leading-none font-semibold">
                {selectedVisual.shortTag}
              </span>
            </div>
            <div className="min-w-0">
              <div className="truncate font-semibold text-foreground">{name}</div>
              <div className="font-mono text-[11px] text-muted-foreground">
                {code} · {selectedItem.title} · {groupName}
              </div>
            </div>
          </div>
          <Button type="button" variant="link" size="sm" onClick={onEditBasic}>
            修改基础信息
          </Button>
        </div>

        <div className="max-w-lg space-y-4 text-xs">
          {selectedItem.kind === 'http' ? (
            <>
              <div className="space-y-1.5">
                <Label>
                  服务地址 (Base URL) <span className="text-destructive">*</span>
                </Label>
                <Input
                  autoFocus
                  aria-invalid={Boolean(errors.baseUrl)}
                  value={baseUrl}
                  onChange={(e) => onBaseUrlChange(e.target.value)}
                  placeholder="https://api.example.com"
                  className="font-mono"
                />
                {errors.baseUrl && <p className="text-[11px] text-destructive">{errors.baseUrl}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>认证模式</Label>
                  <SelectField
                    value={authType}
                    onValueChange={(v) => onAuthTypeChange(v as 'bearer' | 'none')}
                    options={HTTP_AUTH_OPTIONS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>超时时间 (ms)</Label>
                  <Input
                    type="number"
                    value={timeoutMs}
                    onChange={(e) => onTimeoutMsChange(Number(e.target.value))}
                    className="font-mono"
                  />
                </div>
              </div>
              {authType === 'bearer' && (
                <div className="space-y-1.5">
                  <Label>Bearer Token（加密保存）</Label>
                  <Input
                    type="password"
                    value={secretValue}
                    onChange={(e) => onSecretValueChange(e.target.value)}
                    placeholder="留空可稍后在连接详情中补录"
                    className="font-mono"
                  />
                </div>
              )}
            </>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2 space-y-1.5">
                  <Label>
                    主机地址 <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    autoFocus
                    aria-invalid={Boolean(errors.host)}
                    value={host}
                    onChange={(e) => onHostChange(e.target.value)}
                    placeholder="db.internal.example"
                    className="font-mono"
                  />
                  {errors.host && <p className="text-[11px] text-destructive">{errors.host}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label>
                    端口 <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    type="number"
                    aria-invalid={Boolean(errors.port)}
                    value={port}
                    onChange={(e) => onPortChange(Number(e.target.value))}
                    className="font-mono"
                  />
                  {errors.port && <p className="text-[11px] text-destructive">{errors.port}</p>}
                </div>
              </div>

              {selectedItem.kind === 'database' ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>
                        数据库名称 <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        aria-invalid={Boolean(errors.database)}
                        value={database}
                        onChange={(e) => onDatabaseChange(e.target.value)}
                        className="font-mono"
                      />
                      {errors.database && <p className="text-[11px] text-destructive">{errors.database}</p>}
                    </div>
                    <div className="space-y-1.5">
                      <Label>
                        用户名 <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        aria-invalid={Boolean(errors.username)}
                        value={username}
                        onChange={(e) => onUsernameChange(e.target.value)}
                        className="font-mono"
                      />
                      {errors.username && <p className="text-[11px] text-destructive">{errors.username}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <Checkbox
                      id="wizard-db-readonly"
                      checked={readOnly}
                      onCheckedChange={(checked) => onReadOnlyChange(Boolean(checked))}
                    />
                    <Label htmlFor="wizard-db-readonly" className="cursor-pointer font-normal text-foreground">
                      启用只读保护（禁止执行写 SQL）
                    </Label>
                  </div>
                </>
              ) : (
                <div className="space-y-1.5">
                  <Label>Key 前缀</Label>
                  <Input
                    value={keyPrefix}
                    onChange={(e) => onKeyPrefixChange(e.target.value)}
                    placeholder="ac:"
                    className="font-mono"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label>访问密码（加密保存）</Label>
                <Input
                  type="password"
                  value={secretValue}
                  onChange={(e) => onSecretValueChange(e.target.value)}
                  placeholder="留空可稍后在连接详情中补录"
                  className="font-mono"
                />
              </div>
            </>
          )}
        </div>
      </div>
    </ScrollArea>
  );
}
