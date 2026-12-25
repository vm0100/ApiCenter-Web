import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Braces, ChevronLeft, ChevronRight, Package, Search } from 'lucide-react';
import { filterVariableTree, VariableTreeList } from '@/app/modules/flows/components/expression/VariableTreeList';
import { Input } from '@/app/shared/components/ui/input';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { Tabs, TabsList, TabsTrigger } from '@/app/shared/components/ui/tabs';
import type {
  JsPackageDto,
  ScriptImportRef,
  ScriptModuleDto,
  VariableTreeNode,
} from '@/app/shared/types/apicenter';
import { LightCodeEditor } from '../core/LightCodeEditor';
import type { EditorExtraLib } from '../core/monacoConfig';
import { buildStepDisplayMapFromVariables } from '../core/stepPillDecorations';
import { buildFlowContextDts } from './flowContextDts';
import { ScriptDependencyManager } from './ScriptDependencySelector';
import { getScriptTypingsCached } from './scriptTypingsClient';

export interface ScriptWorkspaceEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  variables?: VariableTreeNode[];
  imports: ScriptImportRef[];
  onImportsChange: (nextImports: ScriptImportRef[]) => void;
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  excludeModuleCode?: string;
  scriptInsertFormat?: 'identifier' | 'require';
}

export function ScriptWorkspaceEditor({
  value,
  onChange,
  placeholder,
  variables,
  imports,
  onImportsChange,
  scriptModules,
  jsPackages,
  excludeModuleCode,
  scriptInsertFormat = 'identifier',
}: ScriptWorkspaceEditorProps) {
  const hasContextVars = variables !== undefined;
  const mode = hasContextVars ? 'expression' : 'script_module';
  const [activeTab, setActiveTab] = useState<'vars' | 'scripts'>(
    hasContextVars ? 'vars' : 'scripts',
  );
  const [varSearch, setVarSearch] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [typingsLibs, setTypingsLibs] = useState<EditorExtraLib[]>([]);
  const insertFnRef = useRef<((text: string) => void) | null>(null);

  const handleInsertReady = useCallback((fn: ((text: string) => void) | null) => {
    insertFnRef.current = fn;
  }, []);

  const insertSnippet = useCallback(
    (text: string) => {
      if (insertFnRef.current) {
        insertFnRef.current(text);
      } else {
        onChange(`${value}${text}`);
      }
    },
    [onChange, value],
  );

  const filteredTree = useMemo(
    () => (variables ? filterVariableTree(variables, varSearch) : []),
    [variables, varSearch],
  );

  const importsKey = JSON.stringify(imports);
  const stableImports = useMemo(
    () => JSON.parse(importsKey) as ScriptImportRef[],
    [importsKey],
  );

  useEffect(() => {
    let cancelled = false;
    getScriptTypingsCached(mode, stableImports)
      .then((libs) => {
        if (!cancelled) {
          setTypingsLibs(libs);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTypingsLibs([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mode, stableImports]);

  const contextLibs = useMemo<EditorExtraLib[]>(
    () => (hasContextVars ? [buildFlowContextDts(variables)] : []),
    [hasContextVars, variables],
  );

  const extraLibs = useMemo<EditorExtraLib[]>(
    () => [...typingsLibs, ...contextLibs],
    [typingsLibs, contextLibs],
  );

  const stepDisplayMap = useMemo(
    () => buildStepDisplayMapFromVariables(variables),
    [variables],
  );

  const keepEditorFocusOnMouseDown = (e: MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.closest('input, textarea, select') || target.isContentEditable)) {
      return;
    }
    e.preventDefault();
  };

  return (
    <div className="relative flex min-h-0 flex-1 overflow-hidden">
      <div className="flex min-w-0 flex-1 flex-col">
        <LightCodeEditor
          value={value}
          onChange={onChange}
          language="JavaScript"
          placeholder={placeholder}
          extraLibs={extraLibs}
          stepDisplayMap={stepDisplayMap}
          onInsertReady={handleInsertReady}
          borderless
          hideHeader
          fillHeight
        />
      </div>

      {sidebarCollapsed ? (
        <button
          type="button"
          onMouseDown={keepEditorFocusOnMouseDown}
          onClick={() => setSidebarCollapsed(false)}
          className="absolute top-1/2 right-0 z-20 flex h-12 w-4 -translate-y-1/2 items-center justify-center rounded-l-md border border-r-0 border-border bg-card text-muted-foreground shadow-xs transition-colors hover:border-primary/40 hover:bg-accent hover:text-primary"
          title={hasContextVars ? '展开变量与脚本引用' : '展开脚本引用'}
          aria-label={hasContextVars ? '展开变量与脚本引用' : '展开脚本引用'}
        >
          <ChevronLeft className="h-3 w-3" />
        </button>
      ) : (
        <aside
          onMouseDown={keepEditorFocusOnMouseDown}
          className="relative flex w-[300px] shrink-0 flex-col border-l border-border bg-muted/20"
        >
          <button
            type="button"
            onMouseDown={keepEditorFocusOnMouseDown}
            onClick={() => setSidebarCollapsed(true)}
            className="absolute top-1/2 left-0 z-20 flex h-11 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-xs transition-colors hover:border-primary/40 hover:bg-accent hover:text-primary"
            title="收起右侧面板"
            aria-label="收起右侧面板"
          >
            <ChevronRight className="h-3 w-3" />
          </button>

          {hasContextVars ? (
            <div className="shrink-0 border-b border-border px-2.5 py-2">
              <Tabs
                value={activeTab}
                onValueChange={(v) => setActiveTab(v as 'vars' | 'scripts')}
              >
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="vars" className="gap-1 text-xs">
                    <Braces className="h-3 w-3" />
                    变量引用
                  </TabsTrigger>
                  <TabsTrigger value="scripts" className="gap-1 text-xs">
                    <Package className="h-3 w-3" />
                    脚本引用
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          ) : (
            <div className="flex h-10 shrink-0 items-center border-b border-border px-3 text-xs font-semibold text-foreground">
              <span className="flex items-center gap-1.5">
                <Package className="h-3.5 w-3.5 text-primary" />
                脚本引用
              </span>
            </div>
          )}

          {hasContextVars && activeTab === 'vars' ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="shrink-0 px-3 pt-2.5 pb-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    size="sm"
                    value={varSearch}
                    onChange={(e) => setVarSearch(e.target.value)}
                    placeholder="搜索变量名称或路径..."
                    className="pl-8"
                  />
                </div>
              </div>
              <ScrollArea className="min-h-0 flex-1">
                <div className="px-1.5 pb-3">
                  {filteredTree.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">
                      暂无匹配的上游变量
                    </div>
                  ) : (
                    <VariableTreeList
                      nodes={filteredTree}
                      onSelect={insertSnippet}
                      forceExpand={Boolean(varSearch.trim())}
                    />
                  )}
                </div>
              </ScrollArea>
            </div>
          ) : (
            <ScriptDependencyManager
              imports={imports}
              scriptModules={scriptModules}
              jsPackages={jsPackages}
              excludeModuleCode={excludeModuleCode}
              insertFormat={scriptInsertFormat}
              onChange={onImportsChange}
            />
          )}
        </aside>
      )}
    </div>
  );
}
