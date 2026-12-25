import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Code2, Folder, FolderPlus, Package, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import {
  createJsPackage,
  createScriptGroup,
  createScriptModule,
  deleteJsPackage,
  deleteScriptModule,
  listJsPackages,
  listScriptGroups,
  listScriptModules,
  setJsPackageEnabled,
  updateJsPackage,
} from '@/app/modules/scripts/api';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Card, CardContent, CardFooter } from '@/app/shared/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/shared/components/ui/dialog';
import { Input } from '@/app/shared/components/ui/input';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { Separator } from '@/app/shared/components/ui/separator';
import { Tabs, TabsList, TabsTrigger } from '@/app/shared/components/ui/tabs';
import { invalidateScriptTypingsCache } from '@/app/shared/editor';
import { toast } from '@/app/shared/lib/toast';
import { cn } from '@/app/shared/lib/utils';
import type { JsPackageDto, ScriptGroupDto, ScriptModuleDto } from '@/app/shared/types/apicenter';
import {
  ImportJsPackageDialog,
  NewScriptGroupDialog,
  NewScriptModuleDialog,
  ReplaceJsPackageDialog,
  type NewJsPackageForm,
  type NewScriptModuleForm,
  type ReplaceJsPackageForm,
} from '../components/ScriptDialogs';

export function ScriptsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const tab = location.pathname.includes('/packages') ? 'packages' : 'modules';

  const [groups, setGroups] = useState<ScriptGroupDto[]>([]);
  const [modules, setModules] = useState<ScriptModuleDto[]>([]);
  const [packages, setPackages] = useState<JsPackageDto[]>([]);
  const [selectedGroupName, setSelectedGroupName] = useState<string>('');
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(true);

  const [showGroupModal, setShowGroupModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');

  const [showNewMod, setShowNewMod] = useState(false);
  const [newMod, setNewMod] = useState<NewScriptModuleForm>({
    name: '',
    moduleCode: '',
    groupName: '通用脚本',
    description: '',
  });

  const [showNewPkg, setShowNewPkg] = useState(false);
  const [newPkg, setNewPkg] = useState<NewJsPackageForm>({
    packageName: '',
    defaultAlias: '',
    version: '1.0.0',
    description: '',
    bundleCode: '',
    moduleFormat: 'cjs',
  });

  const [replacingPkg, setReplacingPkg] = useState<JsPackageDto | null>(null);
  const [replaceForm, setReplaceForm] = useState<ReplaceJsPackageForm>({
    version: '',
    defaultAlias: '',
    description: '',
    bundleCode: '',
  });
  const [replacing, setReplacing] = useState(false);

  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'module'; item: ScriptModuleDto }
    | { kind: 'package'; item: JsPackageDto }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  const loadCurrentTab = useCallback(
    async (isActive: () => boolean = () => true) => {
      setLoading(true);
      try {
        const trimmedKw = keyword.trim() || undefined;
        if (tab === 'modules') {
          const [gList, mRes] = await Promise.all([
            listScriptGroups(),
            listScriptModules({
              pageSize: 100,
              groupName: selectedGroupName || undefined,
              keyword: trimmedKw,
            }),
          ]);
          if (!isActive()) return;
          setGroups(gList);
          setModules(mRes.items);
        } else {
          const pkgList = await listJsPackages({ keyword: trimmedKw });
          if (!isActive()) return;
          setPackages(pkgList);
        }
      } catch (e) {
        if (isActive()) toast.error(e instanceof Error ? e.message : String(e));
      } finally {
        if (isActive()) setLoading(false);
      }
    },
    [tab, selectedGroupName, keyword],
  );

  useEffect(() => {
    let active = true;
    const delay = keyword ? 150 : 0;
    const timer = setTimeout(() => {
      void loadCurrentTab(() => active);
    }, delay);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [keyword, loadCurrentTab]);

  const groupOptions = useMemo(() => {
    if (groups.length === 0) {
      return [{ value: '通用脚本', label: '通用脚本' }];
    }
    return groups.map((g) => ({ value: g.name, label: g.name }));
  }, [groups]);

  const totalModuleCount = useMemo(
    () => groups.reduce((sum, g) => sum + g.scriptCount, 0),
    [groups],
  );

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) return;
    try {
      await createScriptGroup(newGroupName.trim());
      setNewGroupName('');
      setShowGroupModal(false);
      toast.success('脚本分组已创建');
      await loadCurrentTab();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const openCreateModModal = () => {
    const defaultGroup = selectedGroupName || groups[0]?.name || '通用脚本';
    setNewMod({ name: '', moduleCode: '', groupName: defaultGroup, description: '' });
    setShowNewMod(true);
  };

  const handleCreateModule = async () => {
    if (!newMod.moduleCode.trim()) return;
    try {
      const created = await createScriptModule({
        moduleCode: newMod.moduleCode.trim(),
        name: newMod.name.trim() || newMod.moduleCode.trim(),
        groupName: newMod.groupName || '通用脚本',
        description: newMod.description.trim(),
      });
      setShowNewMod(false);
      toast.success('脚本模块已创建');
      navigate(`/scripts/modules/${created.moduleId}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      if (pendingDelete.kind === 'module') {
        await deleteScriptModule(pendingDelete.item.moduleId);
        invalidateScriptTypingsCache();
        toast.success('脚本模块已删除');
      } else {
        await deleteJsPackage(pendingDelete.item.packageId);
        invalidateScriptTypingsCache();
        toast.success('JS 包已删除');
      }
      setPendingDelete(null);
      await loadCurrentTab();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setDeleting(false);
    }
  };

  const handleCreatePkg = async () => {
    if (!newPkg.packageName.trim() || !newPkg.defaultAlias.trim()) return;
    try {
      await createJsPackage({
        packageName: newPkg.packageName.trim(),
        defaultAlias: newPkg.defaultAlias.trim(),
        version: newPkg.version.trim() || '1.0.0',
        description: newPkg.description.trim(),
        bundleCode: newPkg.bundleCode,
        moduleFormat: newPkg.moduleFormat,
      });
      setShowNewPkg(false);
      setNewPkg({
        packageName: '',
        defaultAlias: '',
        version: '1.0.0',
        description: '',
        bundleCode: '',
        moduleFormat: 'cjs',
      });
      toast.success('JS 包已导入');
      await loadCurrentTab();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const openReplacePkgModal = (p: JsPackageDto) => {
    setReplacingPkg(p);
    setReplaceForm({
      version: p.version,
      defaultAlias: p.defaultAlias,
      description: p.description ?? '',
      bundleCode: p.bundleCode ?? '',
    });
  };

  const handleReplacePkg = async () => {
    if (!replacingPkg || !replaceForm.version.trim() || !replaceForm.defaultAlias.trim()) return;
    setReplacing(true);
    try {
      await updateJsPackage(replacingPkg.packageId, {
        version: replaceForm.version.trim(),
        defaultAlias: replaceForm.defaultAlias.trim(),
        description: replaceForm.description.trim(),
        bundleCode: replaceForm.bundleCode,
      });
      setReplacingPkg(null);
      invalidateScriptTypingsCache();
      toast.success('JS 包版本已更新');
      await loadCurrentTab();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setReplacing(false);
    }
  };

  const togglePkg = async (p: JsPackageDto) => {
    try {
      await setJsPackageEnabled(p.packageId, !p.enabled);
      toast.success(p.enabled ? 'JS 包已停用' : 'JS 包已启用');
      await loadCurrentTab();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-background">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="text-sm font-semibold whitespace-nowrap text-foreground">共享脚本库</h1>
          <Separator orientation="vertical" className="h-4" />
          <Tabs
            value={tab}
            onValueChange={(next) => navigate(next === 'packages' ? '/scripts/packages' : '/scripts/modules')}
          >
            <TabsList className="h-7">
              <TabsTrigger value="modules" className="px-2.5 text-xs data-active:text-primary">
                脚本模块
              </TabsTrigger>
              <TabsTrigger value="packages" className="px-2.5 text-xs data-active:text-primary">
                第三方 JS 包
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder={tab === 'modules' ? '搜索脚本名称或标识' : '搜索包名或别名'}
              className="w-56 pl-8"
            />
          </div>

          <Button
            type="button"
            onClick={() => (tab === 'modules' ? openCreateModModal() : setShowNewPkg(true))}
          >
            <Plus className="h-3.5 w-3.5" />
            {tab === 'modules' ? '新建脚本' : '导入 JS 包'}
          </Button>
        </div>
      </header>

      {tab === 'modules' ? (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <aside className="flex w-52 shrink-0 flex-col border-r border-border bg-card p-2.5">
            <div className="mb-1.5 flex items-center justify-between px-2">
              <span className="text-[11px] font-semibold text-muted-foreground">脚本分组</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => setShowGroupModal(true)}
                title="新建分组"
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </Button>
            </div>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setSelectedGroupName('')}
              className={cn(
                'h-8 w-full justify-between px-2.5 font-medium',
                selectedGroupName === ''
                  ? 'bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                  : 'text-foreground',
              )}
            >
              <span className="flex items-center gap-2 truncate">
                <Folder className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">全部分组</span>
              </span>
              <span className="font-mono text-[11px] opacity-70 tabular-nums">{totalModuleCount}</span>
            </Button>
            <ScrollArea className="mt-0.5 min-h-0 flex-1">
              <div className="space-y-0.5">
                {groups.map((g) => (
                  <Button
                    key={g.groupId}
                    type="button"
                    variant="ghost"
                    onClick={() => setSelectedGroupName(g.name)}
                    className={cn(
                      'h-8 w-full justify-between px-2.5 font-medium',
                      selectedGroupName === g.name
                        ? 'bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                        : 'text-foreground',
                    )}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Folder className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{g.name}</span>
                    </span>
                    <span className="font-mono text-[11px] opacity-70 tabular-nums">{g.scriptCount}</span>
                  </Button>
                ))}
              </div>
            </ScrollArea>
          </aside>

          <section className="min-w-0 flex-1 overflow-auto p-4">
            {loading ? (
              <Card className="flex h-full items-center justify-center text-xs text-muted-foreground">
                正在加载脚本列表...
              </Card>
            ) : modules.length === 0 ? (
              <Card className="flex h-full flex-col items-center justify-center border-dashed text-xs text-muted-foreground">
                <p>暂无匹配的脚本模块</p>
                <Button type="button" onClick={openCreateModModal} className="mt-3">
                  新建脚本
                </Button>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {modules.map((m) => (
                  <Card
                    key={m.moduleId}
                    size="sm"
                    onClick={() => navigate(`/scripts/modules/${m.moduleId}`)}
                    className="group cursor-pointer gap-0 py-0 transition-all hover:border-primary/40 hover:shadow-sm"
                  >
                    <CardContent className="flex items-center gap-3 p-4">
                      <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-primary text-primary-foreground">
                        <Code2 className="h-4 w-4" />
                        <span className="mt-0.5 text-[9px] leading-none font-semibold opacity-95">JS</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-semibold text-foreground group-hover:text-primary">
                          {m.name}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                          {m.moduleCode}
                        </div>
                      </div>
                    </CardContent>

                    <CardFooter className="mt-auto justify-between bg-card px-4 py-2 text-[11px]">
                      <Badge variant="secondary">{m.groupName}</Badge>
                      <div className="flex items-center gap-1.5">
                        <span className="shrink-0 text-muted-foreground tabular-nums">
                          {m.referenceCount > 0 ? `被引用 ${m.referenceCount} 次` : '暂未引用'}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPendingDelete({ kind: 'module', item: m });
                          }}
                          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          title="删除"
                          aria-label={`删除 ${m.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </CardFooter>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto p-4">
          {loading ? (
            <Card className="flex h-full items-center justify-center text-xs text-muted-foreground">
              正在加载第三方 JS 包...
            </Card>
          ) : packages.length === 0 ? (
            <Card className="flex h-full flex-col items-center justify-center border-dashed text-xs text-muted-foreground">
              <p>暂无匹配的第三方 JS 包</p>
              <Button type="button" onClick={() => setShowNewPkg(true)} className="mt-3">
                导入 JS 包
              </Button>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {packages.map((p) => (
                <Card key={p.packageId} size="sm" className="gap-0 py-0">
                  <CardContent className="flex items-start gap-3 p-4">
                    <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-teal-700 text-white">
                      <Package className="h-4 w-4" />
                      <span className="mt-0.5 text-[9px] leading-none font-semibold opacity-95">PKG</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="truncate font-mono text-[13px] font-semibold text-foreground">
                          {p.packageName}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                          v{p.version}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-primary">
                        别名：{p.defaultAlias}
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">
                        {p.description || '托管单文件 JS 工具包'}
                      </p>
                    </div>
                  </CardContent>

                  <CardFooter className="mt-auto justify-between bg-card px-4 py-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => togglePkg(p)}
                      className="cursor-pointer"
                    >
                      <Badge variant={p.enabled ? 'success' : 'secondary'}>
                        {p.enabled ? '已启用' : '已停用'}
                      </Badge>
                    </button>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => openReplacePkgModal(p)}
                        className="text-primary hover:bg-primary/10 hover:text-primary"
                      >
                        <RefreshCw className="h-3 w-3" />
                        更新版本
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => setPendingDelete({ kind: 'package', item: p })}
                        className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        title="删除"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      <NewScriptGroupDialog
        open={showGroupModal}
        onOpenChange={setShowGroupModal}
        value={newGroupName}
        onChange={setNewGroupName}
        onSubmit={handleCreateGroup}
      />

      <NewScriptModuleDialog
        open={showNewMod}
        onOpenChange={setShowNewMod}
        form={newMod}
        setForm={setNewMod}
        groupOptions={groupOptions}
        onSubmit={handleCreateModule}
      />

      <ImportJsPackageDialog
        open={showNewPkg}
        onOpenChange={setShowNewPkg}
        form={newPkg}
        setForm={setNewPkg}
        onSubmit={handleCreatePkg}
      />

      <ReplaceJsPackageDialog
        pkg={replacingPkg}
        onClose={() => setReplacingPkg(null)}
        form={replaceForm}
        setForm={setReplaceForm}
        replacing={replacing}
        onSubmit={handleReplacePkg}
      />

      <Dialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setPendingDelete(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {pendingDelete?.kind === 'package' ? '删除第三方 JS 包' : '删除脚本模块'}
            </DialogTitle>
            <DialogDescription>
              {pendingDelete?.kind === 'module'
                ? `确定删除「${pendingDelete.item.name}」(${pendingDelete.item.moduleCode}) 吗？删除后将无法恢复。`
                : pendingDelete?.kind === 'package'
                  ? `确定删除「${pendingDelete.item.packageName}」吗？删除后将无法恢复。`
                  : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={deleting}
              onClick={() => setPendingDelete(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={deleting}
              onClick={confirmDelete}
            >
              {deleting ? '删除中...' : '确认删除'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
