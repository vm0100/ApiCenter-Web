import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, PlusCircle, Search, Settings, Trash2 } from 'lucide-react';
import type { JsPackageDto, ScriptImportRef, ScriptModuleDto } from '../../types/apicenter';

interface ScriptImportsGearProps {
  imports: ScriptImportRef[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  onChange: (nextImports: ScriptImportRef[]) => void;
}

interface CatalogCandidate {
  key: string;
  type: 'script_module' | 'js_package';
  identifier: string;
  label: string;
  ref: ScriptImportRef;
}

function getImportKey(ref: ScriptImportRef): string {
  return ref.type === 'script_module'
    ? `mod:${ref.moduleCode}`
    : `pkg:${ref.packageName}`;
}

export function ScriptImportsGear({
  imports,
  scriptModules,
  jsPackages,
  onChange,
}: ScriptImportsGearProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [draftChecked, setDraftChecked] = useState<Set<string>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const catalog = useMemo<CatalogCandidate[]>(() => {
    const mods: CatalogCandidate[] = scriptModules.map((m) => ({
      key: `mod:${m.moduleCode}`,
      type: 'script_module',
      identifier: m.moduleCode,
      label: m.name || m.description || m.moduleCode,
      ref: { type: 'script_module', moduleCode: m.moduleCode },
    }));
    const pkgs: CatalogCandidate[] = jsPackages
      .filter((p) => p.enabled)
      .map((p) => ({
        key: `pkg:${p.packageName}`,
        type: 'js_package',
        identifier: p.defaultAlias,
        label: p.description || `${p.packageName} v${p.version}`,
        ref: { type: 'js_package', packageName: p.packageName, alias: p.defaultAlias },
      }));
    return [...mods, ...pkgs];
  }, [scriptModules, jsPackages]);

  const catalogByKey = useMemo(() => {
    const map = new Map<string, CatalogCandidate>();
    for (const item of catalog) map.set(item.key, item);
    return map;
  }, [catalog]);

  useEffect(() => {
    if (!popoverOpen && !pickerOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
        setPickerOpen(false);
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    return () => window.removeEventListener('mousedown', onMouseDown);
  }, [popoverOpen, pickerOpen]);

  const openPicker = () => {
    setDraftChecked(new Set(imports.map(getImportKey)));
    setSearch('');
    setPickerOpen(true);
  };

  const toggleDraftKey = (key: string) => {
    setDraftChecked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleConfirmAdd = () => {
    const nextImports: ScriptImportRef[] = [];
    for (const item of catalog) {
      if (draftChecked.has(item.key)) {
        nextImports.push(item.ref);
      }
    }
    onChange(nextImports);
    setPickerOpen(false);
  };

  const handleRemoveImport = (targetKey: string) => {
    onChange(imports.filter((ref) => getImportKey(ref) !== targetKey));
  };

  const handleCopyId = async (key: string, identifier: string) => {
    await navigator.clipboard.writeText(identifier);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500);
  };

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (item) =>
        item.identifier.toLowerCase().includes(q) || item.label.toLowerCase().includes(q),
    );
  }, [catalog, search]);

  return (
    <div ref={containerRef} className="relative flex items-center">
      <button
        type="button"
        onClick={() => {
          setPopoverOpen((o) => {
            if (o) setPickerOpen(false);
            return !o;
          });
        }}
        className={`relative inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] transition-colors ${
          popoverOpen
            ? 'bg-blue-50 text-[#2563eb]'
            : 'text-slate-500 hover:bg-slate-200/60 hover:text-slate-800'
        }`}
        title="脚本依赖配置"
      >
        <Settings className="h-3.5 w-3.5" />
        {imports.length > 0 && (
          <span className="font-mono text-[10px] font-semibold text-[#2563eb] tabular-nums">
            {imports.length}
          </span>
        )}
      </button>

      {/* Popover 1: Imported Scripts List */}
      {popoverOpen && (
        <div className="absolute right-0 top-full z-40 mt-2 w-72 rounded-lg border border-slate-200 bg-white shadow-xl">
          <div
            aria-hidden="true"
            className="absolute -top-1.5 right-3 h-3 w-3 rotate-45 border-l border-t border-slate-200 bg-white"
          />

          <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5">
            <span className="text-xs font-medium text-slate-500">引用脚本</span>
            <button
              type="button"
              onClick={openPicker}
              className="rounded-full p-0.5 text-[#2563eb] hover:bg-blue-50"
              title="引入脚本"
            >
              <PlusCircle className="h-4 w-4" />
            </button>
          </div>

          <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto py-1">
            {imports.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-400">
                暂未引入脚本依赖
              </div>
            ) : (
              imports.map((ref) => {
                const key = getImportKey(ref);
                const meta = catalogByKey.get(key);
                const identifier =
                  ref.type === 'script_module'
                    ? ref.moduleCode
                    : ref.alias || meta?.identifier || ref.packageName;
                const displayName =
                  meta?.label ?? (ref.type === 'script_module' ? ref.moduleCode : ref.packageName);
                const isCopied = copiedKey === key;

                return (
                  <div
                    key={key}
                    className="group flex items-center justify-between gap-2 px-3.5 py-2 hover:bg-blue-50/70"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-mono text-xs font-medium text-[#2563eb]">
                        {identifier}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-slate-500">
                        {displayName}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleCopyId(key, identifier)}
                        className="rounded p-1 text-slate-400 hover:bg-white hover:text-[#2563eb]"
                        title={isCopied ? '已复制' : '复制标识到剪贴板'}
                      >
                        {isCopied ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveImport(key)}
                        className="rounded p-1 text-slate-400 hover:bg-white hover:text-rose-600"
                        title="移除依赖"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Popover 2: Searchable Script Library Picker */}
      {pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/15 p-4 backdrop-blur-[1px]">
          <div className="flex w-full max-w-sm flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="border-b border-slate-100 px-4 py-3 text-sm font-medium text-slate-800">
              引入脚本
            </div>

            <div className="px-4 pt-3 pb-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="请输入脚本名称或ID搜索"
                  autoFocus
                  className="w-full rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#3b82f6] focus:outline-none"
                />
              </div>
            </div>

            <div className="max-h-72 flex-1 divide-y divide-slate-100 overflow-y-auto px-2 py-1">
              {filteredCatalog.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">未找到匹配的脚本</div>
              ) : (
                filteredCatalog.map((item) => {
                  const checked = draftChecked.has(item.key);
                  return (
                    <label
                      key={item.key}
                      className="flex cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 py-2.5 hover:bg-slate-50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-mono text-xs font-medium text-slate-900">
                            {item.identifier}
                          </span>
                          <span className="shrink-0 text-[10px] text-slate-400">
                            {item.type === 'script_module' ? '模块' : 'JS包'}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-slate-500">
                          {item.label}
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDraftKey(item.key)}
                        className="h-4 w-4 shrink-0 rounded border-slate-300 text-[#2563eb] focus:ring-[#3b82f6]"
                      />
                    </label>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-4 py-3 text-xs">
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="rounded-md border border-slate-200 bg-white px-3.5 py-1.5 text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmAdd}
                className="rounded-md bg-[#2563eb] px-4 py-1.5 font-medium text-white hover:bg-blue-700"
              >
                添加
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
