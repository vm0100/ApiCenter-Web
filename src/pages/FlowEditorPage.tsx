import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Columns2,
  Crosshair,
  History,
  Maximize,
  Maximize2,
  Minimize2,
  PlusSquare,
  Redo2,
  Rocket,
  Rows2,
  Save,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { FlowCanvas } from '../components/canvas/FlowCanvas';
import { NodePalettePanel } from '../components/canvas/NodePalettePanel';
import { NodeConfigDrawer } from '../components/drawers/NodeConfigDrawer';
import {
  ANCHORED_TYPES,
  createDefaultNode,
  findAnyNodeInDsl,
  getChildStepArrays,
} from '../lib/flowUtils';
import { useFlowEditorStore } from '../stores/flowEditorStore';
import type {
  ConnectionDto,
  DropTarget,
  FlowDetailDto,
  FlowNode,
  FlowNodeType,
  GlobalVariableDto,
  JsPackageDto,
  ScriptModuleDto,
  ValidationDiagnostic,
} from '../types/apicenter';

type RightPanelMode = 'palette' | 'config' | null;

function flattenFlowNodes(dsl: FlowDetailDto['draftDsl']): Array<{ id: string; name: string; type: FlowNodeType }> {
  const out: Array<{ id: string; name: string; type: FlowNodeType }> = [
    { id: dsl.trigger.id, name: dsl.trigger.name, type: dsl.trigger.type },
  ];
  const walk = (nodes: FlowNode[]) => {
    for (const n of nodes) {
      out.push({ id: n.id, name: n.name, type: n.type });
      for (const childList of getChildStepArrays(n)) walk(childList);
    }
  };
  walk(dsl.steps);
  if (dsl.response) {
    out.push({ id: dsl.response.id, name: dsl.response.name, type: dsl.response.type });
  }
  return out;
}

export function FlowEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const store = useFlowEditorStore();
  const [rightMode, setRightMode] = useState<RightPanelMode>('palette');
  const [rightWide, setRightWide] = useState(false);
  const [activeInsertTarget, setActiveInsertTarget] = useState<DropTarget | null>(null);
  const [locatorOpen, setLocatorOpen] = useState(false);

  const [globalVars, setGlobalVars] = useState<GlobalVariableDto[]>([]);
  const [connections, setConnections] = useState<ConnectionDto[]>([]);
  const [scriptModules, setScriptModules] = useState<ScriptModuleDto[]>([]);
  const [jsPackages, setJsPackages] = useState<JsPackageDto[]>([]);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const showToast = (kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast((cur) => (cur?.text === text ? null : cur)), 3000);
  };

  useEffect(() => {
    if (!id) return;
    let active = true;
    setActiveInsertTarget(null);
    setRightMode('palette');
    Promise.all([
      apiRequest<FlowDetailDto>(`/flows/${id}`),
      apiRequest<{ items: GlobalVariableDto[] }>('/variables?pageSize=100'),
      apiRequest<{ items: ConnectionDto[] }>('/connections?pageSize=100'),
      apiRequest<{ items: ScriptModuleDto[] }>('/script-modules?pageSize=100'),
      apiRequest<JsPackageDto[]>('/js-packages'),
    ]).then(([flow, vRes, cRes, mRes, pkgList]) => {
      if (!active) return;
      store.loadFlow(flow);
      store.selectNode(null);
      setGlobalVars(vRes.items);
      setConnections(cRes.items);
      setScriptModules(mRes.items);
      setJsPackages(pkgList);
    });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Keyboard shortcuts: Cmd/Ctrl+S, Z, Shift+Z, C, V, Esc (cancel '+' slot), Delete/Backspace
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.tagName === 'SELECT';
      const mod = e.metaKey || e.ctrlKey;

      if (e.key === 'Escape') {
        if (activeInsertTarget) {
          setActiveInsertTarget(null);
          return;
        }
        if (locatorOpen) {
          setLocatorOpen(false);
          return;
        }
      }

      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
        return;
      }

      if (inInput) return;

      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        store.undo();
      } else if (mod && e.key.toLowerCase() === 'z' && e.shiftKey) {
        e.preventDefault();
        store.redo();
      } else if (mod && e.key.toLowerCase() === 'c') {
        store.copySelectedNode();
      } else if (mod && e.key.toLowerCase() === 'v') {
        store.pasteNode();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && store.selectedNodeId && store.dsl) {
        const sel = findAnyNodeInDsl(store.dsl, store.selectedNodeId);
        if (sel && !ANCHORED_TYPES.has(sel.type)) {
          e.preventDefault();
          store.deleteNode(sel.id);
          setRightMode(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.dsl, store.rowVersion, store.selectedNodeId, activeInsertTarget, locatorOpen]);

  const handleSave = async () => {
    if (!store.dsl || !id) return;
    store.setSaving(true);
    try {
      const res = await apiRequest<{ flow: FlowDetailDto; diagnostics: ValidationDiagnostic[] }>(`/flows/${id}`, {
        method: 'PUT',
        ifMatch: store.rowVersion,
        body: {
          draftDsl: store.dsl,
          name: store.dsl.name,
          description: store.dsl.description,
          tags: store.dsl.tags,
          layoutMode: store.layoutMode,
        },
      });
      store.markSaved(res.flow.rowVersion, res.diagnostics);
      showToast('ok', `草稿已保存 (v${res.flow.rowVersion})`);
    } catch (e) {
      store.setSaving(false);
      showToast('err', e instanceof Error ? e.message : '保存失败');
    }
  };

  const handleValidate = async () => {
    if (!store.dsl || !id) return;
    const res = await apiRequest<{ valid: boolean; diagnostics: ValidationDiagnostic[] }>(`/flows/${id}/validate`, {
      method: 'POST',
      body: { draftDsl: store.dsl },
    });
    store.setDiagnostics(res.diagnostics);
    if (res.valid) showToast('ok', '静态校验通过');
    else showToast('err', `发现 ${res.diagnostics.filter((d) => d.severity === 'error').length} 处错误`);
  };

  const handlePublish = async () => {
    if (!store.dsl || !id) return;
    try {
      if (store.isDirty) await handleSave();
      const res = await apiRequest<FlowDetailDto>(`/flows/${id}/publish`, {
        method: 'POST',
        body: { changeComment: `发布 v${store.latestVersion + 1}` },
      });
      const ver = res.publishedVersion ?? res.latestVersion;
      store.markPublished(ver);
      showToast('ok', `已发布 v${ver}`);
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : '发布失败');
    }
  };

  const handleWithdraw = async () => {
    if (!id) return;
    await apiRequest(`/flows/${id}/withdraw`, { method: 'POST' });
    store.markWithdrawn();
    showToast('ok', '编排已撤回下线');
  };

  const handleActivateInsertTarget = (target: DropTarget | null) => {
    setActiveInsertTarget(target);
    if (target) {
      store.selectNode(null);
      setRightWide(false);
      setRightMode('palette');
    }
  };

  const handlePickPaletteNode = (nodeType: FlowNodeType) => {
    if (!store.dsl) return;
    const newNode = createDefaultNode(nodeType, store.dsl);
    const target: DropTarget = activeInsertTarget ?? {
      parentNodeId: 'root',
      slot: 'root',
      index: store.dsl.steps.length,
    };
    store.insertNode(target, newNode);
    setActiveInsertTarget(null);
    setRightMode('config');
    setRightWide(false);
  };

  const handleSelectCanvasNode = (nodeId: string) => {
    setActiveInsertTarget(null);
    store.selectNode(nodeId);
    setRightMode('config');
    setRightWide(false);
  };

  const handleOpenNodeLibrary = () => {
    store.selectNode(null);
    setRightWide(false);
    setRightMode((cur) => (cur === 'palette' && !activeInsertTarget ? null : 'palette'));
  };

  const handleCloseRightPanel = () => {
    setActiveInsertTarget(null);
    store.selectNode(null);
    setRightMode(null);
  };

  const jumpToNode = (nodeId: string) => {
    handleSelectCanvasNode(nodeId);
    setLocatorOpen(false);
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-node-id="${CSS.escape(nodeId)}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    });
  };

  const selectedNode = useMemo(
    () => (store.dsl && store.selectedNodeId ? findAnyNodeInDsl(store.dsl, store.selectedNodeId) : null),
    [store.dsl, store.selectedNodeId],
  );

  const flatNodes = useMemo(() => (store.dsl ? flattenFlowNodes(store.dsl) : []), [store.dsl]);

  if (!store.dsl) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#f8fafc] text-xs text-slate-500">
        正在加载画布...
      </div>
    );
  }

  const rightPanelWidthClass = rightMode === 'config' && rightWide ? 'w-[620px]' : 'w-[380px]';

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#f8fafc] text-slate-800">
      {/* Compact Top Header */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/flows')}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回
          </button>
          <div className="h-4 w-px bg-slate-200" />
          <div className="flex items-center gap-2 min-w-0">
            <span className="truncate text-sm font-semibold text-slate-900">{store.dsl.name}</span>
            <span className="hidden font-mono text-[11px] text-slate-400 sm:inline">{store.flowCode}</span>
            <span className="text-slate-300">·</span>
            <span
              className={`text-[11px] font-medium ${
                store.isPublished ? 'text-emerald-600' : 'text-slate-500'
              }`}
            >
              {store.isPublished ? `已发布 v${store.publishedVersion}` : '未发布'}
            </span>
            {store.isDirty && (
              <>
                <span className="text-slate-300">·</span>
                <span className="text-[11px] font-medium text-amber-600">未保存</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => store.undo()}
            disabled={store.past.length === 0}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30"
            title="撤销 (Cmd/Ctrl+Z)"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => store.redo()}
            disabled={store.future.length === 0}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30"
            title="重做 (Cmd/Ctrl+Shift+Z)"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <div className="mx-1 h-4 w-px bg-slate-200" />
          <button
            type="button"
            onClick={handleOpenNodeLibrary}
            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
              rightMode === 'palette'
                ? 'border-blue-300 bg-blue-50 text-[#2563eb]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <PlusSquare className="h-3.5 w-3.5" />
            节点库
          </button>
          <button
            type="button"
            onClick={handleValidate}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            校验
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={store.saving}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Save className="h-3.5 w-3.5" />
            {store.saving ? '保存中' : '保存'}
          </button>
          <button
            type="button"
            onClick={handlePublish}
            className="inline-flex items-center gap-1 rounded-md bg-[#2563eb] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Rocket className="h-3.5 w-3.5" />
            发布
          </button>
          {store.isPublished && (
            <button
              type="button"
              onClick={handleWithdraw}
              className="rounded-md border border-amber-200 bg-amber-50/50 px-2.5 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-50"
            >
              撤回
            </button>
          )}
          <Link
            to={`/flows/${id}/versions`}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            title="历史版本"
          >
            <History className="h-4 w-4" />
          </Link>
        </div>
      </header>

      {/* Toast */}
      {toast && (
        <div
          className={`fixed left-1/2 top-14 z-50 -translate-x-1/2 rounded-lg border px-3.5 py-1.5 text-xs font-medium shadow-md ${
            toast.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Full-bleed Workspace: Clean Canvas + Context-Driven Right Panel */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          <FlowCanvas
            dsl={store.dsl}
            selectedNodeId={store.selectedNodeId}
            layoutMode={store.layoutMode}
            zoom={store.zoom}
            diagnosticsByNode={store.diagnosticsByNode}
            draggingSource={store.draggingSource}
            activeInsertTarget={activeInsertTarget}
            onSelectNode={handleSelectCanvasNode}
            onActivateInsertTarget={handleActivateInsertTarget}
            onInsertNode={(target, node) => {
              store.insertNode(target, node);
              setActiveInsertTarget(null);
              setRightMode('config');
              setRightWide(false);
            }}
            onMoveNode={(nodeId, target) => store.moveNode(nodeId, target)}
            onDeleteNode={(nodeId) => {
              store.deleteNode(nodeId);
              if (store.selectedNodeId === nodeId) setRightMode(null);
            }}
            onDuplicateNode={(nodeId) => store.duplicateNode(nodeId)}
            onToggleNodeDisabled={(nodeId) => store.toggleNodeDisabled(nodeId)}
            onSetDraggingSource={(src) => store.setDraggingSource(src)}
            onZoomChange={(z) => store.setZoom(z)}
          />

          {/* Bottom Floating Canvas Toolbar */}
          <div className="pointer-events-auto absolute bottom-3.5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-lg border border-slate-200 bg-white/95 px-2 py-1 text-xs shadow-sm backdrop-blur">
            <button
              type="button"
              onClick={() => store.setLayoutMode('vertical')}
              className={`rounded p-1.5 ${
                store.layoutMode === 'vertical' ? 'bg-blue-50 text-[#2563eb]' : 'text-slate-500 hover:bg-slate-100'
              }`}
              title="垂直视图"
            >
              <Rows2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => store.setLayoutMode('horizontal')}
              className={`rounded p-1.5 ${
                store.layoutMode === 'horizontal' ? 'bg-blue-50 text-[#2563eb]' : 'text-slate-500 hover:bg-slate-100'
              }`}
              title="水平视图"
            >
              <Columns2 className="h-3.5 w-3.5" />
            </button>
            <div className="mx-1 h-4 w-px bg-slate-200" />
            <button
              type="button"
              onClick={() => store.setZoom(store.zoom - 0.15)}
              className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
              title="缩小"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => store.setZoom(1)}
              className="w-11 rounded py-1 text-center font-mono text-[11px] text-slate-600 tabular-nums hover:bg-slate-100"
              title="重置 100%"
            >
              {Math.round(store.zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => store.setZoom(store.zoom + 0.15)}
              className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
              title="放大"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => store.setZoom(1)}
              className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
              title="适配 100%"
            >
              <Maximize className="h-3.5 w-3.5" />
            </button>

            <div className="mx-1 h-4 w-px bg-slate-200" />

            {/* Quick Node Locator */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setLocatorOpen((o) => !o)}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${
                  locatorOpen ? 'bg-blue-50 text-[#2563eb]' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                定位 ({flatNodes.length})
              </button>
              {locatorOpen && (
                <div className="absolute bottom-full right-0 mb-2 w-60 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg">
                  <div className="max-h-56 space-y-0.5 overflow-y-auto">
                    {flatNodes.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => jumpToNode(n.id)}
                        className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs hover:bg-blue-50 ${
                          store.selectedNodeId === n.id ? 'bg-blue-50 font-semibold text-[#2563eb]' : 'text-slate-700'
                        }`}
                      >
                        <span className="truncate">{n.name}</span>
                        <span className="ml-2 shrink-0 font-mono text-[10px] text-slate-400">{n.id}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Context-Driven Right Panel: Strictly Node Library (on '+') OR Node Config (on node click) */}
        {rightMode === 'palette' && (
          <aside className="flex h-full w-[340px] shrink-0 flex-col border-l border-slate-200 bg-white">
            <div className="flex h-10 shrink-0 items-center justify-between border-b border-slate-200 bg-[#f8fafc] px-3.5">
              <span className="text-xs font-semibold text-slate-800">节点库</span>
              <button
                type="button"
                onClick={handleCloseRightPanel}
                className="rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                title="关闭"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <NodePalettePanel
              dsl={store.dsl}
              activeInsertTarget={activeInsertTarget}
              onCancelInsertTarget={() => setActiveInsertTarget(null)}
              onPickNode={handlePickPaletteNode}
              onSetDraggingSource={(src) => store.setDraggingSource(src)}
            />
          </aside>
        )}

        {rightMode === 'config' && selectedNode && (
          <aside
            className={`flex h-full shrink-0 flex-col border-l border-slate-200 bg-white transition-[width] duration-150 ${rightPanelWidthClass}`}
          >
            <div className="flex h-10 shrink-0 items-center justify-between border-b border-slate-200 bg-[#f8fafc] px-3.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="truncate text-xs font-semibold text-slate-900">{selectedNode.name}</span>
                <span className="shrink-0 font-mono text-[10.5px] text-slate-400">{selectedNode.type}</span>
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setRightWide((w) => !w)}
                  className="rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                  title={rightWide ? '收窄面板' : '加宽面板'}
                >
                  {rightWide ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={handleCloseRightPanel}
                  className="rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                  title="关闭"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <NodeConfigDrawer
              dsl={store.dsl}
              node={selectedNode}
              globalVariables={globalVars}
              connections={connections}
              scriptModules={scriptModules}
              jsPackages={jsPackages}
              onUpdateNode={(nodeId, updater) => store.updateNode(nodeId, updater)}
              embedded
            />
          </aside>
        )}
      </div>
    </div>
  );
}
