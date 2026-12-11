import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { createConnection, listConnectionTypes } from '@/app/modules/connections/api';
import {
  WizardBasicStep,
  WizardEndpointStep,
  WizardProviderStep,
} from '@/app/modules/connections/components/ConnectionWizardSteps';
import { Button } from '@/app/shared/components/ui/button';
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from '@/app/shared/components/ui/sheet';
import { toast } from '@/app/shared/lib/toast';
import type { ConnectionDto, ConnectionTypeOptionDto, SecretFieldPatch } from '@/app/shared/types/apicenter';

interface CreateConnectionWizardProps {
  open: boolean;
  onClose: () => void;
  onCreated: (connection: ConnectionDto) => void;
}

export function CreateConnectionWizard({ open, onClose, onCreated }: CreateConnectionWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [catalog, setCatalog] = useState<ConnectionTypeOptionDto[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [activeCategory, setActiveCategory] = useState<'all' | ConnectionTypeOptionDto['category']>('all');
  const [searchText, setSearchText] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<ConnectionDto['providerType'] | ''>('');

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [groupName, setGroupName] = useState('');
  const [description, setDescription] = useState('');

  const [baseUrl, setBaseUrl] = useState('');
  const [timeoutMs, setTimeoutMs] = useState(0);
  const [authType, setAuthType] = useState<'bearer' | 'none'>('bearer');
  const [host, setHost] = useState('');
  const [port, setPort] = useState(0);
  const [database, setDatabase] = useState('');
  const [username, setUsername] = useState('');
  const [readOnly, setReadOnly] = useState(false);
  const [keyPrefix, setKeyPrefix] = useState('');
  const [secretValue, setSecretValue] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const applyTypeDefaults = (item: ConnectionTypeOptionDto) => {
    const cfg = item.defaultConfig ?? {};
    setGroupName(item.defaultGroupName);
    setPort(Number(cfg.port ?? item.defaultPort));
    if (item.kind === 'http') {
      setBaseUrl(String(cfg.baseUrl ?? ''));
      setTimeoutMs(Number(cfg.timeoutMs ?? 0));
      setAuthType(cfg.authType === 'none' ? 'none' : 'bearer');
    } else if (item.kind === 'redis') {
      setHost(String(cfg.host ?? ''));
      setKeyPrefix(String(cfg.keyPrefix ?? ''));
    } else {
      setHost(String(cfg.host ?? ''));
      setDatabase(String(cfg.database ?? ''));
      setUsername(String(cfg.username ?? ''));
      setReadOnly(Boolean(cfg.readOnly));
    }
  };

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setActiveCategory('all');
    setSearchText('');
    setName('');
    setCode('');
    setDescription('');
    setSecretValue('');
    setFieldErrors({});

    let active = true;
    setLoadingCatalog(true);
    listConnectionTypes()
      .then((types) => {
        if (!active) return;
        setCatalog(types);
        if (types.length > 0) {
          setSelectedProvider(types[0].providerType);
          applyTypeDefaults(types[0]);
        }
      })
      .catch((e) => {
        if (!active) return;
        toast.error(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setLoadingCatalog(false);
      });

    return () => {
      active = false;
    };
  }, [open]);

  const categories = useMemo(() => {
    const seen = new Map<ConnectionTypeOptionDto['category'], string>();
    for (const item of catalog) {
      if (!seen.has(item.category)) {
        seen.set(item.category, item.categoryLabel);
      }
    }
    return [
      { id: 'all' as const, label: '全部连接器' },
      ...Array.from(seen.entries()).map(([id, label]) => ({ id, label })),
    ];
  }, [catalog]);

  const selectedItem = useMemo(
    () => catalog.find((item) => item.providerType === selectedProvider) ?? catalog[0] ?? null,
    [catalog, selectedProvider],
  );

  const groupedCatalog = useMemo(() => {
    const kw = searchText.trim().toLowerCase();
    const filtered = catalog.filter((item) => {
      if (activeCategory !== 'all' && item.category !== activeCategory) return false;
      if (!kw) return true;
      return (
        item.title.toLowerCase().includes(kw) ||
        item.providerType.toLowerCase().includes(kw) ||
        item.description.toLowerCase().includes(kw) ||
        item.keywords.some((k) => k.includes(kw))
      );
    });
    const groups = new Map<string, ConnectionTypeOptionDto[]>();
    for (const item of filtered) {
      const list = groups.get(item.categoryLabel) ?? [];
      list.push(item);
      groups.set(item.categoryLabel, list);
    }
    return Array.from(groups.entries());
  }, [catalog, activeCategory, searchText]);

  const handleSelectProvider = (item: ConnectionTypeOptionDto) => {
    setSelectedProvider(item.providerType);
    applyTypeDefaults(item);
  };

  const handleNextFromStep1 = () => {
    if (!selectedItem) {
      toast.warning('请先选择连接器类型');
      return;
    }
    setStep(2);
  };

  const handleNextFromStep2 = () => {
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = '请输入连接名称';
    if (!code.trim()) {
      nextErrors.code = '请输入连接编码';
    } else if (!/^[a-zA-Z][a-zA-Z0-9_-]{1,63}$/.test(code.trim())) {
      nextErrors.code = '需以字母开头，仅支持字母、数字、下划线或短横线';
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }
    setFieldErrors({});
    setStep(3);
  };

  const handleSubmit = async () => {
    if (!selectedItem) return;
    const kind = selectedItem.kind;
    const nextErrors: Record<string, string> = {};
    if (kind === 'http') {
      if (!baseUrl.trim()) {
        nextErrors.baseUrl = '请输入服务地址 (Base URL)';
      } else if (!/^https?:\/\//i.test(baseUrl.trim())) {
        nextErrors.baseUrl = '服务地址需以 http:// 或 https:// 开头';
      }
    } else {
      if (!host.trim()) nextErrors.host = '请输入主机地址';
      if (!port || Number.isNaN(Number(port)) || Number(port) < 1 || Number(port) > 65535) {
        nextErrors.port = '端口须在 1 – 65535 之间';
      }
      if (kind === 'database') {
        if (!database.trim()) nextErrors.database = '请输入数据库名称';
        if (!username.trim()) nextErrors.username = '请输入用户名';
      }
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    const defaultCfg = selectedItem.defaultConfig ?? {};
    const config =
      kind === 'http'
        ? {
            baseUrl: baseUrl.trim(),
            timeoutMs: Number(timeoutMs) || Number(defaultCfg.timeoutMs ?? 8000),
            authType,
          }
        : kind === 'redis'
          ? {
              host: host.trim(),
              port: Number(port) || selectedItem.defaultPort,
              database: Number(defaultCfg.database ?? 0),
              keyPrefix: keyPrefix.trim() || String(defaultCfg.keyPrefix ?? ''),
            }
          : {
              host: host.trim(),
              port: Number(port) || selectedItem.defaultPort,
              database: database.trim(),
              username: username.trim(),
              readOnly,
            };
    const secretKey = kind === 'http' ? 'bearerToken' : 'password';
    const secrets: Record<string, SecretFieldPatch> = secretValue.trim()
      ? { [secretKey]: { mode: 'set', value: secretValue.trim() } }
      : {};

    try {
      const created = await createConnection({
        code: code.trim(),
        name: name.trim(),
        providerType: selectedItem.providerType,
        groupName: groupName.trim() || selectedItem.defaultGroupName,
        description: description.trim(),
        config,
        secrets,
      });
      toast.success(`连接「${created.name}」已创建`);
      onCreated(created);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSubmitting(false);
    }
  };

  const steps: Array<{ num: 1 | 2 | 3; label: string }> = [
    { num: 1, label: '选择连接器' },
    { num: 2, label: '基础信息设置' },
    { num: 3, label: '服务地址与凭证' },
  ];

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent side="right" size="xl" minWidth={580} className="gap-0 p-0">
        <SheetHeader className="px-6 py-3.5">
          <SheetTitle>新建连接</SheetTitle>
        </SheetHeader>

        <div className="flex h-12 shrink-0 items-center border-b border-border bg-card px-6">
          <div className="flex w-full items-center justify-center gap-6">
            {steps.map((s, idx) => {
              const active = step === s.num;
              const completed = step > s.num;
              return (
                <div key={s.num} className="flex items-center gap-6">
                  <button
                    type="button"
                    disabled={s.num > step}
                    onClick={() => s.num < step && setStep(s.num)}
                    className={`flex items-center gap-2 text-xs whitespace-nowrap transition-colors ${
                      active
                        ? 'font-semibold text-foreground'
                        : completed
                          ? 'cursor-pointer font-medium text-foreground/80 hover:text-primary'
                          : 'cursor-default text-muted-foreground'
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums ${
                        active
                          ? 'bg-primary text-primary-foreground'
                          : completed
                            ? 'bg-primary/10 text-primary'
                            : 'border border-border bg-card text-muted-foreground'
                      }`}
                    >
                      {completed ? <Check className="h-3 w-3" /> : s.num}
                    </span>
                    <span>{s.label}</span>
                  </button>
                  {idx < steps.length - 1 && (
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/50" />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex min-h-0 flex-1 overflow-hidden">
          {step === 1 && (
            <WizardProviderStep
              categories={categories}
              activeCategory={activeCategory}
              onCategoryChange={setActiveCategory}
              searchText={searchText}
              onSearchTextChange={setSearchText}
              loadingCatalog={loadingCatalog}
              groupedCatalog={groupedCatalog}
              selectedProvider={selectedProvider}
              onSelectProvider={handleSelectProvider}
              onQuickNext={(item) => {
                handleSelectProvider(item);
                setStep(2);
              }}
            />
          )}

          {step === 2 && selectedItem && (
            <WizardBasicStep
              selectedItem={selectedItem}
              name={name}
              onNameChange={(v) => {
                setName(v);
                clearFieldError('name');
              }}
              code={code}
              onCodeChange={(v) => {
                setCode(v);
                clearFieldError('code');
              }}
              groupName={groupName}
              onGroupNameChange={setGroupName}
              description={description}
              onDescriptionChange={setDescription}
              errors={fieldErrors}
            />
          )}

          {step === 3 && selectedItem && (
            <WizardEndpointStep
              selectedItem={selectedItem}
              name={name}
              code={code}
              groupName={groupName}
              baseUrl={baseUrl}
              onBaseUrlChange={(v) => {
                setBaseUrl(v);
                clearFieldError('baseUrl');
              }}
              timeoutMs={timeoutMs}
              onTimeoutMsChange={setTimeoutMs}
              authType={authType}
              onAuthTypeChange={setAuthType}
              host={host}
              onHostChange={(v) => {
                setHost(v);
                clearFieldError('host');
              }}
              port={port}
              onPortChange={(v) => {
                setPort(v);
                clearFieldError('port');
              }}
              database={database}
              onDatabaseChange={(v) => {
                setDatabase(v);
                clearFieldError('database');
              }}
              username={username}
              onUsernameChange={(v) => {
                setUsername(v);
                clearFieldError('username');
              }}
              readOnly={readOnly}
              onReadOnlyChange={setReadOnly}
              keyPrefix={keyPrefix}
              onKeyPrefixChange={setKeyPrefix}
              secretValue={secretValue}
              onSecretValueChange={setSecretValue}
              errors={fieldErrors}
              onEditBasic={() => setStep(2)}
            />
          )}
        </div>

        <SheetFooter className="flex-row items-center justify-between bg-card px-6 py-3 sm:justify-between">
          <div className="text-[11px] text-muted-foreground tabular-nums">步骤 {step} / 3</div>
          <div className="flex items-center gap-2.5">
            <Button type="button" variant="outline" onClick={onClose}>
              取消
            </Button>
            {step > 1 && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setFieldErrors({});
                  setStep((step - 1) as 1 | 2);
                }}
              >
                上一步
              </Button>
            )}
            {step === 1 && (
              <Button type="button" onClick={handleNextFromStep1}>
                下一步
              </Button>
            )}
            {step === 2 && (
              <Button type="button" onClick={handleNextFromStep2}>
                下一步
              </Button>
            )}
            {step === 3 && (
              <Button type="button" disabled={submitting} onClick={handleSubmit}>
                {submitting ? '创建中...' : '创建并查看详情'}
              </Button>
            )}
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
