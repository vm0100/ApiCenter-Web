import { type UIEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Loader2, Search } from 'lucide-react';
import { resolveConnectionOptions } from '@/app/modules/connections/api';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/app/shared/components/ui/popover';
import { setByDotPath } from '@/app/shared/lib/connectorSchemaUtils';
import { toast } from '@/app/shared/lib/toast';
import type { ActionUiField, ConnectorSelectOption } from '@/app/shared/types/apicenter';
import { stripSchemaPrefix } from './shared';

const DYNAMIC_SELECT_PAGE_SIZE = 20;

export function DynamicSelectWidget({
  field,
  value,
  onChange,
  onUpdateConfig,
  props,
  connectionCode,
  settingsContext,
  readOnly,
}: {
  field: ActionUiField;
  value: string;
  onChange: (next: string) => void;
  onUpdateConfig: (updater: (draft: Record<string, unknown>) => Record<string, unknown>) => void;
  props: Record<string, unknown>;
  connectionCode: string;
  settingsContext: Record<string, unknown>;
  readOnly: boolean;
}) {
  const optionKey = typeof props.optionKey === 'string' ? props.optionKey : '';
  const clearPathsOnChange = Array.isArray(props.clearPathsOnChange)
    ? props.clearPathsOnChange.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    : [];
  const [open, setOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [options, setOptions] = useState<ConnectorSelectOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const requestIdRef = useRef(0);

  const selfSettingKey = field.bindPath.startsWith('settings.')
    ? field.bindPath.slice('settings.'.length)
    : null;
  const filteredSettingsContextJson = useMemo(() => {
    if (!selfSettingKey) return JSON.stringify(settingsContext);
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(settingsContext)) {
      if (k !== selfSettingKey) next[k] = v;
    }
    return JSON.stringify(next);
  }, [selfSettingKey, settingsContext]);

  const stableSettingsContext = useMemo(
    () => JSON.parse(filteredSettingsContextJson) as Record<string, unknown>,
    [filteredSettingsContextJson],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchPage = useCallback(
    async (offset: number, keyword: string, append: boolean) => {
      if (!connectionCode || !optionKey) {
        setOptions([]);
        setHasMore(false);
        return;
      }

      const requestId = ++requestIdRef.current;
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }

      try {
        const queryContext: Record<string, unknown> = {
          ...stableSettingsContext,
          offset,
          limit: DYNAMIC_SELECT_PAGE_SIZE + 1,
        };
        if (keyword) {
          queryContext.keyword = keyword;
        }
        const list = await resolveConnectionOptions(connectionCode, optionKey, queryContext, false);
        if (requestId !== requestIdRef.current) return;

        const nextHasMore = list.length > DYNAMIC_SELECT_PAGE_SIZE;
        const pageItems = nextHasMore ? list.slice(0, DYNAMIC_SELECT_PAGE_SIZE) : list;
        setHasMore(nextHasMore);
        setOptions((prev) => {
          if (!append) return pageItems;
          const seen = new Set(prev.map((item) => item.value));
          const merged = [...prev];
          for (const item of pageItems) {
            if (!seen.has(item.value)) {
              seen.add(item.value);
              merged.push(item);
            }
          }
          return merged;
        });
      } catch (e) {
        if (requestId === requestIdRef.current) {
          toast.error(e instanceof Error ? e.message : String(e));
        }
      } finally {
        if (requestId === requestIdRef.current) {
          if (append) {
            setLoadingMore(false);
          } else {
            setLoading(false);
          }
        }
      }
    },
    [connectionCode, optionKey, stableSettingsContext],
  );

  useEffect(() => {
    void fetchPage(0, debouncedKeyword, false);
  }, [fetchPage, debouncedKeyword]);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );
  const selectedLabel = selectedOption ? selectedOption.label : value ? stripSchemaPrefix(value) : '';
  const selectedDescription = selectedOption?.description ?? null;

  const handleSelectOption = (next: string) => {
    setOpen(false);
    if (clearPathsOnChange.length === 0 || next === value) {
      onChange(next);
      return;
    }

    onUpdateConfig((prev) => {
      let updated = setByDotPath(prev, field.bindPath, next);
      for (const path of clearPathsOnChange) {
        updated = setByDotPath(updated, path, undefined);
      }
      return updated;
    });
  };

  const handleListScroll = (e: UIEvent<HTMLDivElement>) => {
    if (!hasMore || loading || loadingMore) return;
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 32) {
      void fetchPage(options.length, debouncedKeyword, true);
    }
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-3">
        <Label className="w-20 shrink-0 text-xs text-muted-foreground whitespace-nowrap">
          {field.label} {field.required && <span className="text-destructive">*</span>}
        </Label>
        <div className="min-w-0 flex-1">
          <Popover
            open={open}
            onOpenChange={(nextOpen) => {
              if (readOnly) return;
              setOpen(nextOpen);
              if (!nextOpen && searchInput) {
                setSearchInput('');
              }
            }}
          >
            <PopoverTrigger
              type="button"
              disabled={readOnly}
              aria-label={field.label}
              title={
                value
                  ? selectedDescription
                    ? `${selectedLabel} (${selectedDescription})`
                    : selectedLabel
                  : `请选择${field.label}`
              }
              className="flex h-[30px] w-full items-center justify-between gap-1.5 rounded-md border border-border bg-card pr-2 pl-2.5 text-left text-xs text-foreground transition-colors outline-none select-none hover:border-input focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
            >
              {value ? (
                <span className="flex min-w-0 flex-1 items-baseline gap-1.5 truncate">
                  <span className="truncate font-mono text-xs">{selectedLabel}</span>
                  {selectedDescription && (
                    <span className="truncate text-[11px] text-muted-foreground">{selectedDescription}</span>
                  )}
                </span>
              ) : (
                <span className="truncate text-muted-foreground">
                  {loading ? '加载选项中...' : `请选择${field.label}`}
                </span>
              )}
              <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
            </PopoverTrigger>

            <PopoverContent
              align="start"
              className="w-[var(--anchor-width)] min-w-[260px] gap-1.5 p-1.5"
            >
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
                <Input
                  size="sm"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={`搜索${field.label}或注释...`}
                  className="pl-6 text-[11px]"
                />
              </div>

              <div
                onScroll={handleListScroll}
                className="max-h-60 overflow-y-auto overscroll-contain"
              >
                {loading && options.length === 0 ? (
                  <div className="flex items-center justify-center gap-1.5 py-6 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>加载中...</span>
                  </div>
                ) : options.length === 0 ? (
                  <div className="py-6 text-center text-xs text-muted-foreground">
                    {debouncedKeyword ? '未找到匹配项' : '暂无可选项'}
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {options.map((opt) => {
                      const selected = opt.value === value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => handleSelectOption(opt.value)}
                          title={opt.description ? `${opt.label} (${opt.description})` : opt.label}
                          className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                            selected
                              ? 'bg-accent font-medium text-accent-foreground'
                              : 'hover:bg-accent/60'
                          }`}
                        >
                          <span className="flex min-w-0 flex-1 items-baseline gap-1.5 truncate">
                            <span className="shrink-0 font-mono text-xs">{opt.label}</span>
                            {opt.description && (
                              <span className="truncate text-[11px] text-muted-foreground">
                                {opt.description}
                              </span>
                            )}
                          </span>
                          {selected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                        </button>
                      );
                    })}
                    {loadingMore && (
                      <div className="flex items-center justify-center gap-1 py-1.5 text-[11px] text-muted-foreground">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span>加载更多...</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>
      {field.hint && <p className="pl-[92px] text-[11px] text-muted-foreground">{field.hint}</p>}
    </div>
  );
}
