import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Bug, ChevronLeft, Maximize2, Minimize2, Play, Save } from 'lucide-react';
import {
  getScriptModule,
  listJsPackages,
  listScriptModules,
  testScriptModule,
  updateScriptModule,
} from '@/app/modules/scripts/api';
import {
  extractScriptExports,
  importRefsToModuleDeps,
  invalidateScriptTypingsCache,
  LightCodeBlock,
  LightCodeEditor,
  moduleDepsToImportRefs,
  ScriptWorkspaceEditor,
} from '@/app/shared/editor';
import { Button } from '@/app/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/app/shared/components/ui/dialog';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { toast } from '@/app/shared/lib/toast';
import { cn } from '@/app/shared/lib/utils';
import type {
  JsPackageDto,
  ScriptModuleDep,
  ScriptModuleDto,
} from '@/app/shared/types/apicenter';

export function ScriptDetailPage() {
  const { moduleId } = useParams<{ moduleId: string }>();
  const navigate = useNavigate();

  const [mod, setMod] = useState<ScriptModuleDto | null>(null);
  const [allModules, setAllModules] = useState<ScriptModuleDto[]>([]);
  const [allPackages, setAllPackages] = useState<JsPackageDto[]>([]);
  const [editName, setEditName] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editDeps, setEditDeps] = useState<ScriptModuleDep[]>([]);
  const [loadFailed, setLoadFailed] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!moduleId) return;
    let active = true;
    setLoadFailed(null);
    Promise.all([
      getScriptModule(moduleId),
      listScriptModules({ pageSize: 100 }),
      listJsPackages(),
    ])
      .then(([detail, modulesRes, pkgList]) => {
        if (!active) return;
        setMod(detail);
        setAllModules(modulesRes.items);
        setAllPackages(pkgList);
        setEditName(detail.name);
        setEditCode(detail.code ?? '');
        setEditDeps(detail.deps ?? []);
        const exportsList = extractScriptExports(detail.code, detail.dtsContent).map((e) => e.name);
        setTestExport(exportsList[0] ?? 'run');
      })
      .catch((e) => {
        if (!active) return;
        const msg = e instanceof Error ? e.message : String(e);
        setLoadFailed(msg);
        toast.error(msg);
      });
    return () => {
      active = false;
    };
  }, [moduleId]);

  const exportCandidates = useMemo(
    () => extractScriptExports(editCode, mod?.dtsContent).map((e) => e.name),
    [editCode, mod?.dtsContent],
  );

  const [showTestModal, setShowTestModal] = useState(false);
  const [testExport, setTestExport] = useState('');
  const [testExportError, setTestExportError] = useState<string | null>(null);
  const [testArgs, setTestArgs] = useState('[{"userId":"U10086"},"secret_key",900]');
  const [testArgsError, setTestArgsError] = useState<string | null>(null);
  const [testOutput, setTestOutput] = useState<string | null>(null);
  const [testRuntimeError, setTestRuntimeError] = useState<string | null>(null);
  const [runningTest, setRunningTest] = useState(false);

  const importRefs = useMemo(() => moduleDepsToImportRefs(editDeps), [editDeps]);

  const handleSave = async () => {
    if (!mod) return;
    setSaving(true);
    try {
      const updated = await updateScriptModule(
        mod.moduleId,
        {
          name: editName.trim() || mod.name,
          groupName: mod.groupName,
          description: mod.description ?? '',
          code: editCode,
          dtsContent: mod.dtsContent ?? null,
          deps: editDeps,
        },
        mod.rowVersion,
      );
      setMod(updated);
      setEditDeps(updated.deps ?? []);
      invalidateScriptTypingsCache();
      toast.success('已保存并生效');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const openTestModal = () => {
    if (!testExport.trim() && exportCandidates.length > 0) {
      setTestExport(exportCandidates[0]);
    }
    setTestExportError(null);
    setTestArgsError(null);
    setTestRuntimeError(null);
    setShowTestModal(true);
  };

  const handleRunTest = async () => {
    if (!mod) return;
    setTestExportError(null);
    setTestArgsError(null);
    setTestRuntimeError(null);
    setTestOutput(null);

    if (!testExport.trim()) {
      setTestExportError('请输入导出函数名');
      return;
    }

    let args: unknown;
    try {
      args = JSON.parse(testArgs || '[]');
      if (!Array.isArray(args)) {
        setTestArgsError('入参必须为 JSON 数组，例如 [1, "abc"]');
        return;
      }
    } catch {
      setTestArgsError('入参 JSON 格式错误');
      return;
    }

    setRunningTest(true);
    try {
      const res = await testScriptModule(mod.moduleId, {
        exportName: testExport.trim(),
        args,
        codeOverride: editCode,
        depsOverride: editDeps,
      });
      if (res.succeeded) {
        setTestRuntimeError(null);
        setTestOutput(
          JSON.stringify(
            {
              succeeded: res.succeeded,
              durationMs: res.durationMs,
              output: res.output,
              logs: res.logs,
            },
            null,
            2,
          ),
        );
      } else {
        setTestRuntimeError(res.error?.message || '脚本执行失败');
        setTestOutput(null);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setTestRuntimeError(msg);
      toast.error(msg);
    } finally {
      setRunningTest(false);
    }
  };

  if (!mod) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-background text-xs text-muted-foreground">
        {loadFailed || '正在加载脚本模块...'}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex flex-col bg-card',
        isFullscreen ? 'fixed inset-0 z-40 h-screen w-screen' : 'h-full w-full',
      )}
    >
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 text-xs">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon-xs"
            onClick={() => navigate('/scripts/modules')}
            className="rounded-full text-muted-foreground"
            title="返回共享脚本库"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <Link to="/scripts/modules" className="shrink-0 text-muted-foreground hover:text-foreground">
            共享脚本库
          </Link>
          <span className="shrink-0 text-border">/</span>
          <Input
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            size="sm"
            className="w-44 min-w-0 border-transparent bg-transparent px-1.5 text-sm font-semibold text-foreground shadow-none hover:border-border hover:bg-muted/40 focus-visible:border-ring focus-visible:bg-card"
          />
          <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{mod.moduleCode}</span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={openTestModal}>
            <Bug className="h-3.5 w-3.5 text-primary" />
            调试
          </Button>
          <Button type="button" size="sm" disabled={saving} onClick={handleSave}>
            <Save className="h-3.5 w-3.5" />
            {saving ? '保存中...' : '保存'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => setIsFullscreen((prev) => !prev)}
            className="text-muted-foreground hover:text-foreground"
            title={isFullscreen ? '退出全屏' : '全屏'}
            aria-label={isFullscreen ? '退出全屏' : '全屏'}
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </Button>
        </div>
      </header>

      <ScriptWorkspaceEditor
        value={editCode}
        onChange={setEditCode}
        placeholder="编写共享脚本模块，使用 export default { ... } 导出方法"
        imports={importRefs}
        onImportsChange={(nextImports) => setEditDeps(importRefsToModuleDeps(nextImports))}
        scriptModules={allModules}
        jsPackages={allPackages}
        excludeModuleCode={mod.moduleCode}
        scriptInsertFormat="identifier"
      />

      <Dialog open={showTestModal} onOpenChange={setShowTestModal}>
        <DialogContent className="max-h-[85vh] sm:max-w-2xl">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <Bug className="h-3.5 w-3.5 text-primary" />
              <DialogTitle>调试</DialogTitle>
              <span className="font-mono text-[11px] text-muted-foreground">{mod.moduleCode}</span>
            </div>
          </DialogHeader>

          <div className="flex-1 space-y-3 overflow-y-auto p-5">
            <div className="space-y-1">
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Label htmlFor="script-test-export" className="mb-1 block text-[11px] text-muted-foreground">
                    导出函数 *
                  </Label>
                  <Input
                    id="script-test-export"
                    value={testExport}
                    aria-invalid={Boolean(testExportError)}
                    onChange={(e) => {
                      setTestExport(e.target.value);
                      if (testExportError) setTestExportError(null);
                    }}
                    placeholder="例如：run"
                    className="font-mono"
                  />
                </div>
                <Button
                  type="button"
                  disabled={runningTest}
                  onClick={handleRunTest}
                  className="shrink-0 bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <Play className="h-3.5 w-3.5" />
                  {runningTest ? '运行中...' : '运行'}
                </Button>
              </div>
              {testExportError && (
                <p className="text-[11px] text-destructive">{testExportError}</p>
              )}
            </div>

            {exportCandidates.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-muted-foreground">检测到导出：</span>
                {exportCandidates.map((ex) => (
                  <Button
                    key={ex}
                    type="button"
                    variant={testExport === ex ? 'default' : 'outline'}
                    size="xs"
                    onClick={() => {
                      setTestExport(ex);
                      setTestExportError(null);
                    }}
                    className="font-mono"
                  >
                    {ex}
                  </Button>
                ))}
              </div>
            )}

            <div className="space-y-1">
              <LightCodeEditor
                value={testArgs}
                onChange={(v) => {
                  setTestArgs(v);
                  if (testArgsError) setTestArgsError(null);
                }}
                headerTitle="入参数组 (JSON Array)"
                language="JSON"
                rows={4}
              />
              {testArgsError && <p className="text-[11px] text-destructive">{testArgsError}</p>}
            </div>

            {testRuntimeError ? (
              <LightCodeBlock
                title="执行异常"
                tone="error"
                language="Text"
                code={testRuntimeError}
                maxHeightClass="max-h-48"
              />
            ) : testOutput ? (
              <LightCodeBlock
                title="执行输出"
                tone="success"
                language="JSON"
                code={testOutput}
                maxHeightClass="max-h-64"
              />
            ) : (
              <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-border bg-muted/30 text-[11px] text-muted-foreground">
                输入参数并点击「运行」，实时调试当前编辑器中的代码
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
