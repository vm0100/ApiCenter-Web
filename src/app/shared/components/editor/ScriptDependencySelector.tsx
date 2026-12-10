import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, PackagePlus, Search, Settings, Trash2 } from 'lucide-react';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button, buttonVariants } from '@/app/shared/components/ui/button';
import { Checkbox } from '@/app/shared/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/shared/components/ui/dialog';
import { Input } from '@/app/shared/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/app/shared/components/ui/popover';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { cn } from '@/app/shared/lib/utils';
import type { EditorCompletionContext } from './monacoConfig';
import {
  extractScriptExports,
  type ScriptCompletionModule,
  type ScriptCompletionPackage,
} from './scriptExports';
import type {
  JsPackageDto,
  ScriptImportRef,
  ScriptModuleDep,
  ScriptModuleDto,
} from '@/app/shared/types/apicenter';

export interface ScriptCatalogCandidate {
  key: string;
  type: 'script_module' | 'js_package';
  identifier: string;
  refCode: string;
  label: string;
  ref: ScriptImportRef;
}

export function getScriptImportKey(ref: ScriptImportRef): string {
  return ref.type === 'script_module' ? `mod:${ref.moduleCode}` : `pkg:${ref.packageName}`;
}

export function importRefsToModuleDeps(refs: ScriptImportRef[]): ScriptModuleDep[] {
  return refs.map((ref) =>
    ref.type === 'script_module'
      ? { type: 'script_module', ref: ref.moduleCode }
      : { type: 'js_package', ref: ref.packageName, ...(ref.alias ? { alias: ref.alias } : {}) },
  );
}

export function moduleDepsToImportRefs(deps: ScriptModuleDep[]): ScriptImportRef[] {
  return deps.map((dep) =>
    dep.type === 'script_module'
      ? { type: 'script_module', moduleCode: dep.ref }
      : { type: 'js_package', packageName: dep.ref, ...(dep.alias ? { alias: dep.alias } : {}) },
  );
}

export function buildScriptImportCatalog(
  scriptModules: ScriptModuleDto[],
  jsPackages: JsPackageDto[],
  excludeModuleCode?: string,
): ScriptCatalogCandidate[] {
  const mods: ScriptCatalogCandidate[] = scriptModules
    .filter((m) => !excludeModuleCode || m.moduleCode !== excludeModuleCode)
    .map((m) => ({
      key: `mod:${m.moduleCode}`,
      type: 'script_module',
      identifier: m.moduleCode,
      refCode: m.moduleCode,
      label: m.name || m.description || m.moduleCode,
      ref: { type: 'script_module', moduleCode: m.moduleCode },
    }));

  const pkgs: ScriptCatalogCandidate[] = jsPackages
    .filter((p) => p.enabled)
    .map((p) => ({
      key: `pkg:${p.packageName}`,
      type: 'js_package',
      identifier: p.defaultAlias,
      refCode: p.packageName,
      label: p.description || `${p.packageName} v${p.version}`,
      ref: { type: 'js_package', packageName: p.packageName, alias: p.defaultAlias },
    }));

  return [...mods, ...pkgs];
}

export function buildScriptCompletionContext(
  imports: ScriptImportRef[],
  scriptModules: ScriptModuleDto[],
  jsPackages: JsPackageDto[],
): EditorCompletionContext {
  const modMap = new Map(scriptModules.map((m) => [m.moduleCode, m]));
  const pkgMap = new Map(jsPackages.map((p) => [p.packageName, p]));
  const jsModules: ScriptCompletionModule[] = [];
  const activePackages: ScriptCompletionPackage[] = [];

  for (const ref of imports) {
    if (ref.type === 'script_module') {
      const m = modMap.get(ref.moduleCode);
      jsModules.push({
        code: ref.moduleCode,
        name: m?.name,
        description: m?.description ?? undefined,
        exports: extractScriptExports(m?.code, m?.dtsContent),
      });
    } else {
      const p = pkgMap.get(ref.packageName);
      activePackages.push({
        alias: ref.alias || p?.defaultAlias || ref.packageName,
        packageName: ref.packageName,
        description: p?.description ?? undefined,
        exports: extractScriptExports(p?.bundleCode, p?.dtsContent),
      });
    }
  }

  return {
    jsModules,
    jsPackages: activePackages,
  };
}

export function buildScriptInsertSnippet(
  identifier: string,
  insertFormat: 'identifier' | 'require',
): string {
  if (insertFormat === 'require') {
    const safeVar = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(identifier) ? identifier : 'mod';
    return `const ${safeVar} = require('${identifier}');\n`;
  }
  return identifier;
}

interface ScriptDependencyManagerProps {
  imports: ScriptImportRef[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  excludeModuleCode?: string;
  insertFormat?: 'identifier' | 'require';
  onChange: (nextImports: ScriptImportRef[]) => void;
  listMaxHeightClass?: string;
}

export function ScriptDependencyManager({
  imports,
  scriptModules,
  jsPackages,
  excludeModuleCode,
  insertFormat = 'identifier',
  onChange,
  listMaxHeightClass = '',
}: ScriptDependencyManagerProps) {
  const [search, setSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pendingKeys, setPendingKeys] = useState<Set<string>>(() => new Set());

  const catalog = useMemo(
    () => buildScriptImportCatalog(scriptModules, jsPackages, excludeModuleCode),
    [scriptModules, jsPackages, excludeModuleCode],
  );

  const catalogByKey = useMemo(() => {
    const map = new Map<string, ScriptCatalogCandidate>();
    for (const item of catalog) map.set(item.key, item);
    return map;
  }, [catalog]);

  const importedKeys = useMemo(() => new Set(imports.map(getScriptImportKey)), [imports]);

  const importedItems = useMemo<ScriptCatalogCandidate[]>(
    () =>
      imports.map((ref) => {
        const key = getScriptImportKey(ref);
        const found = catalogByKey.get(key);
        if (found) return found;
        const identifier =
          ref.type === 'script_module' ? ref.moduleCode : ref.alias || ref.packageName;
        const refCode = ref.type === 'script_module' ? ref.moduleCode : ref.packageName;
        return {
          key,
          type: ref.type,
          identifier,
          refCode,
          label: refCode,
          ref,
        };
      }),
    [imports, catalogByKey],
  );

  const filteredImported = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return importedItems;
    return importedItems.filter(
      (item) =>
        item.identifier.toLowerCase().includes(q) ||
        item.refCode.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q),
    );
  }, [importedItems, search]);

  const unimportedCatalog = useMemo(
    () => catalog.filter((item) => !importedKeys.has(item.key)),
    [catalog, importedKeys],
  );

  const filteredUnimported = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return unimportedCatalog;
    return unimportedCatalog.filter(
      (item) =>
        item.identifier.toLowerCase().includes(q) ||
        item.refCode.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q),
    );
  }, [unimportedCatalog, pickerSearch]);

  const handlePickerOpenChange = (open: boolean) => {
    setPickerOpen(open);
    if (open) {
      setPickerSearch('');
      setPendingKeys(new Set());
    }
  };

  const togglePendingKey = (key: string) => {
    setPendingKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleConfirmAdd = () => {
    if (pendingKeys.size === 0) {
      setPickerOpen(false);
      return;
    }
    const added = unimportedCatalog.filter((item) => pendingKeys.has(item.key)).map((item) => item.ref);
    if (added.length > 0) {
      onChange([...imports, ...added]);
    }
    setPendingKeys(new Set());
    setPickerOpen(false);
  };

  const handleRemove = (key: string) => {
    onChange(imports.filter((ref) => getScriptImportKey(ref) !== key));
  };

  const handleCopy = async (key: string, identifier: string) => {
    const text = buildScriptInsertSnippet(identifier, insertFormat).trim();
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1.5 px-3 pt-2.5 pb-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            size="sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索已引用脚本..."
            className="pl-8"
          />
        </div>

        <Popover open={pickerOpen} onOpenChange={handlePickerOpenChange}>
          <PopoverTrigger
            className={cn(
              buttonVariants({ variant: 'outline', size: 'icon-sm' }),
              'shrink-0 text-muted-foreground hover:text-foreground',
            )}
            title="添加脚本引用"
            aria-label="添加脚本引用"
          >
            <Settings className="h-3.5 w-3.5" />
          </PopoverTrigger>
          <PopoverContent align="end" side="bottom" sideOffset={6} className="w-80 gap-0 overflow-hidden p-0">
            <div className="border-b border-border bg-muted/30 px-3 py-2 text-xs font-semibold text-foreground">
              添加脚本引用
            </div>
            <div className="px-3 pt-2.5 pb-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  size="sm"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="搜索未引入的脚本或 JS 包..."
                  className="pl-8"
                />
              </div>
            </div>
            <ScrollArea className="max-h-60">
              <div className="divide-y divide-border/60 px-2 pb-2">
                {filteredUnimported.length === 0 ? (
                  <div className="py-7 text-center text-xs text-muted-foreground">
                    {unimportedCatalog.length === 0 ? '所有可用脚本均已引入' : '未找到匹配的未引入脚本'}
                  </div>
                ) : (
                  filteredUnimported.map((item) => (
                    <label
                      key={item.key}
                      className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 hover:bg-muted/50"
                    >
                      <Checkbox
                        checked={pendingKeys.has(item.key)}
                        onCheckedChange={() => togglePendingKey(item.key)}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-mono text-xs font-medium text-foreground">
                            {item.identifier}
                          </span>
                          <Badge variant="outline" className="h-4 px-1 text-[10px]">
                            {item.type === 'script_module' ? '模块' : 'JS包'}
                          </Badge>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          {item.label}
                        </div>
                      </div>
                    </label>
                  ))
                )}
              </div>
            </ScrollArea>
            <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/40 px-3 py-2">
              <Button type="button" variant="outline" size="xs" onClick={() => setPickerOpen(false)}>
                取消
              </Button>
              <Button
                type="button"
                size="xs"
                disabled={pendingKeys.size === 0}
                onClick={handleConfirmAdd}
              >
                确认
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      </div>

      <ScrollArea className={`min-h-0 flex-1 ${listMaxHeightClass}`}>
        <div className="divide-y divide-border/60 px-2 pb-2">
          {filteredImported.length === 0 ? (
            <div className="px-3 py-10 text-center text-xs text-muted-foreground">
              {imports.length === 0 ? '暂无已引用的脚本，点击右上角齿轮添加' : '未找到匹配的已引用脚本'}
            </div>
          ) : (
            filteredImported.map((item) => {
              const isCopied = copiedKey === item.key;
              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-2 rounded-md px-2 py-2 hover:bg-muted/50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-mono text-xs font-medium text-foreground">
                        {item.identifier}
                      </span>
                      <Badge variant="outline" className="h-4 px-1 text-[10px]">
                        {item.type === 'script_module' ? '模块' : 'JS包'}
                      </Badge>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {item.label}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => handleCopy(item.key, item.identifier)}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-primary"
                      title={isCopied ? '已复制' : '复制引用代码'}
                      aria-label={`复制 ${item.identifier}`}
                    >
                      {isCopied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(item.key)}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                      title="移除引用"
                      aria-label={`移除 ${item.identifier}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

interface ScriptDependencyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  imports: ScriptImportRef[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  excludeModuleCode?: string;
  insertFormat?: 'identifier' | 'require';
  onConfirm: (nextImports: ScriptImportRef[]) => void;
}

export function ScriptDependencyDialog({
  open,
  onOpenChange,
  title = '引用共享脚本与依赖包',
  imports,
  scriptModules,
  jsPackages,
  excludeModuleCode,
  insertFormat = 'identifier',
  onConfirm,
}: ScriptDependencyDialogProps) {
  const [draftImports, setDraftImports] = useState<ScriptImportRef[]>(imports);

  useEffect(() => {
    if (open) setDraftImports(imports);
  }, [open, imports]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <PackagePlus className="h-4 w-4 text-primary" />
            <DialogTitle>{title}</DialogTitle>
          </div>
        </DialogHeader>

        <ScriptDependencyManager
          imports={draftImports}
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          excludeModuleCode={excludeModuleCode}
          insertFormat={insertFormat}
          onChange={setDraftImports}
          listMaxHeightClass="max-h-72"
        />

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            type="button"
            onClick={() => {
              onConfirm(draftImports);
              onOpenChange(false);
            }}
          >
            确认
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
