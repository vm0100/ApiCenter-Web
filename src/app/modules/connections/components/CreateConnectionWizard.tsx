import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { createConnection, listConnectorDescriptors } from '@/app/modules/connections/api';
import {
  WizardBasicStep,
  WizardEndpointStep,
  WizardProviderStep,
} from '@/app/modules/connections/components/ConnectionWizardSteps';
import { Button } from '@/app/shared/components/ui/button';
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from '@/app/shared/components/ui/sheet';
import {
  buildDefaultConfigFromDescriptor,
  evaluateVisibleWhen,
  getByDotPath,
  getConnectorCategoryLabel,
} from '@/app/shared/lib/connectorSchemaUtils';
import { toast } from '@/app/shared/lib/toast';
import type { ConnectionDto, ConnectorDescriptor, SecretFieldPatch } from '@/app/shared/types/apicenter';

interface CreateConnectionWizardProps {
  open: boolean;
  onClose: () => void;
  onCreated: (connection: ConnectionDto) => void;
}

export function CreateConnectionWizard({ open, onClose, onCreated }: CreateConnectionWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [catalog, setCatalog] = useState<ConnectorDescriptor[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchText, setSearchText] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<string>('');

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [groupName, setGroupName] = useState('默认分组');
  const [description, setDescription] = useState('');

  const [config, setConfig] = useState<Record<string, unknown>>({});
  const [secrets, setSecrets] = useState<Record<string, string>>({});

  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const applyDescriptorDefaults = (item: ConnectorDescriptor) => {
    setConfig(buildDefaultConfigFromDescriptor(item));
    setSecrets({});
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
    setGroupName('默认分组');
    setDescription('');
    setConfig({});
    setSecrets({});
    setFieldErrors({});

    let active = true;
    setLoadingCatalog(true);
    listConnectorDescriptors()
      .then((list) => {
        if (!active) return;
        setCatalog(list);
        if (list.length > 0) {
          setSelectedProvider(list[0].providerCode);
          applyDescriptorDefaults(list[0]);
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
    const seen = new Map<string, string>();
    for (const item of catalog) {
      if (!seen.has(item.category)) {
        seen.set(item.category, getConnectorCategoryLabel(item.category));
      }
    }
    return [
      { id: 'all', label: '全部连接器' },
      ...Array.from(seen.entries()).map(([id, label]) => ({ id, label })),
    ];
  }, [catalog]);

  const selectedItem = useMemo(
    () => catalog.find((item) => item.providerCode === selectedProvider) ?? catalog[0] ?? null,
    [catalog, selectedProvider],
  );

  const groupedCatalog = useMemo(() => {
    const kw = searchText.trim().toLowerCase();
    const filtered = catalog.filter((item) => {
      if (activeCategory !== 'all' && item.category !== activeCategory) return false;
      if (!kw) return true;
      return (
        item.displayName.toLowerCase().includes(kw) ||
        item.providerCode.toLowerCase().includes(kw) ||
        item.description.toLowerCase().includes(kw) ||
        item.category.toLowerCase().includes(kw)
      );
    });
    const groups = new Map<string, ConnectorDescriptor[]>();
    for (const item of filtered) {
      const catLabel = getConnectorCategoryLabel(item.category);
      const list = groups.get(catLabel) ?? [];
      list.push(item);
      groups.set(catLabel, list);
    }
    return Array.from(groups.entries());
  }, [catalog, activeCategory, searchText]);

  const handleSelectProvider = (item: ConnectorDescriptor) => {
    setSelectedProvider(item.providerCode);
    applyDescriptorDefaults(item);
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
    const nextErrors: Record<string, string> = {};

    for (const field of selectedItem.connectionFields) {
      if (!evaluateVisibleWhen(field.visibleWhen, config)) continue;
      const val = getByDotPath(config, field.key);
      const isEmpty =
        val === undefined ||
        val === null ||
        (typeof val === 'string' && !val.trim()) ||
        (field.fieldType === 'number' && typeof val === 'number' && Number.isNaN(val));

      if (field.required && isEmpty) {
        nextErrors[field.key] = `请输入${field.label}`;
      } else if (field.key === 'baseUrl' && typeof val === 'string' && val.trim() && !/^https?:\/\//i.test(val.trim())) {
        nextErrors[field.key] = '服务地址需以 http:// 或 https:// 开头';
      } else if (field.key === 'port' && typeof val === 'number' && (val < 1 || val > 65535)) {
        nextErrors[field.key] = '端口须在 1 – 65535 之间';
      }
    }

    for (const sf of selectedItem.secretFields) {
      if (!evaluateVisibleWhen(sf.visibleWhen, config)) continue;
      if (sf.required && !(secrets[sf.key] ?? '').trim()) {
        nextErrors[`secret.${sf.key}`] = `请输入${sf.label}`;
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    const secretPatches: Record<string, SecretFieldPatch> = {};
    for (const sf of selectedItem.secretFields) {
      if (!evaluateVisibleWhen(sf.visibleWhen, config)) continue;
      const val = (secrets[sf.key] ?? '').trim();
      if (val) {
        secretPatches[sf.key] = { mode: 'set', value: val };
      }
    }

    try {
      const created = await createConnection({
        code: code.trim(),
        name: name.trim(),
        providerType: selectedItem.providerCode,
        groupName: groupName.trim() || '默认分组',
        description: description.trim(),
        config,
        secrets: secretPatches,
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
              config={config}
              onConfigChange={(next) => {
                setConfig(next);
                setFieldErrors({});
              }}
              secrets={secrets}
              onSecretChange={(k, v) => {
                setSecrets((prev) => ({ ...prev, [k]: v }));
                clearFieldError(`secret.${k}`);
              }}
              errors={fieldErrors}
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
