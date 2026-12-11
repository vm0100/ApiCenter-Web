import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import {
  Bug,
  Clock,
  Crosshair,
  Globe,
  Maximize,
  Pencil,
  Redo2,
  Rocket,
  Save,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiRequest } from '@/app/core/http/client';
import { Button } from '@/app/shared/components/ui/button';
import { LeftResizeHandle, useResizablePanelWidth } from '@/app/shared/components/ui/resize-handle';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { Separator } from '@/app/shared/components/ui/separator';
import { toast } from '@/app/shared/lib/toast';
import {
  ANCHORED_TYPES,
  createDefaultNode,
  findAnyNodeInDsl,
  getChildStepArrays,
} from '@/app/shared/lib/flowUtils';
import { useFlowEditorStore } from '@/app/stores/flowEditorStore';
import type {
  ConnectionDto,
  DropTarget,
  FlowDetailDto,
  FlowNode,
  FlowNodeType,
  GlobalVariableDto,
  JsPackageDto,
  NodeDescriptorDto,
  ScriptModuleDto,
  ValidationDiagnostic,
} from '@/app/shared/types/apicenter';
import type { FlowDebugPayload } from '@/app/shared/lib/debugParams';
import { FlowCanvas } from '../components/canvas/FlowCanvas';
import { NodePalettePanel } from '../components/canvas/NodePalettePanel';
import { FlowDebugDialog } from '../components/dialogs/FlowDebugDialog';
import { NodeConfigDrawer } from '../components/drawers/NodeConfigDrawer';
import { FlowWorkspaceHeader } from '../components/header/FlowWorkspaceHeader';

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

const DRAWER_WIDTH_STORAGE_KEY = 'apicenter_flow_drawer_width';

export function FlowEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const isNewMode = !id;

  const store = useFlowEditorStore();
  const [rightMode, setRightMode] = useState<RightPanelMode>(null);
  const {
    width: drawerWidth,
    dragging: drawerDragging,
    handleResizeStart: startResizeDrawer,
    stepWidth: stepDrawerWidth,
  } = useResizablePanelWidth({
    initialWidth: 500,
    minWidth: 380,
    maxWidth: 1080,
    viewportMargin: 240,
    storageKey: DRAWER_WIDTH_STORAGE_KEY,
  });
  const [activeInsertTarget, setActiveInsertTarget] = useState<DropTarget | null>(null);
  const [locatorOpen, setLocatorOpen] = useState(false);
  const [activatingEdit, setActivatingEdit] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [debugging, setDebugging] = useState(false);

  const [nodeDescriptors, setNodeDescriptors] = useState<NodeDescriptorDto[]>([]);
  const [globalVars, setGlobalVars] = useState<GlobalVariableDto[]>([]);
  const [connections, setConnections] = useState<ConnectionDto[]>([]);
  const [scriptModules, setScriptModules] = useState<ScriptModuleDto[]>([]);
  const [jsPackages, setJsPackages] = useState<JsPackageDto[]>([]);

  const isEditing = isNewMode || !store.isPublished || store.hasDraftVersion;
  const pendingTrigger = isEditing && !store.triggerSelected;

  const showToast = (kind: 'ok' | 'err', text: string) => {
    if (kind === 'ok') toast.success(text);
    else toast.error(text);
  };

  useEffect(() => {
    let active = true;
    setActiveInsertTarget(null);
    setRightMode(null);

    const loadAux = Promise.all([
      apiRequest<NodeDescriptorDto[]>('/node-descriptors'),
      apiRequest<{ items: GlobalVariableDto[] }>('/variables?pageSize=100'),
      apiRequest<{ items: ConnectionDto[] }>('/connections?pageSize=100'),
      apiRequest<{ items: ScriptModuleDto[] }>('/script-modules?pageSize=100'),
      apiRequest<JsPackageDto[]>('/js-packages'),
    ]);

    if (!id) {
      const stateGroupId =
        (location.state as { groupId?: string } | null)?.groupId ?? '';
      store.initNewFlow(stateGroupId);
      loadAux
        .then(([descriptors, vRes, cRes, mRes, pkgList]) => {
          if (!active) return;
          setNodeDescriptors(descriptors);
          setGlobalVars(vRes.items);
          setConnections(cRes.items);
          setScriptModules(mRes.items);
          setJsPackages(pkgList);
        })
        .catch((e) => {
          if (active) toast.error(e instanceof Error ? e.message : String(e));
        });
    } else {
      Promise.all([apiRequest<FlowDetailDto>(`/flows/${id}`), loadAux])
        .then(([flow, [descriptors, vRes, cRes, mRes, pkgList]]) => {
          if (!active) return;
          store.loadFlow(flow);
          store.selectNode(null);
          setNodeDescriptors(descriptors);
          setGlobalVars(vRes.items);
          setConnections(cRes.items);
          setScriptModules(mRes.items);
          setJsPackages(pkgList);
        })
        .catch((e) => {
          if (active) toast.error(e instanceof Error ? e.message : String(e));
        });
    }

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      const inEditableOrOverlay = Boolean(
        target?.closest(
          'input, textarea, select, [contenteditable], .monaco-editor, [data-slot="monaco-code-editor"], [role="dialog"], [data-slot="dialog-content"], aside',
        ),
      );
      const hasOpenDialog = Boolean(document.querySelector('[role="dialog"]'));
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

      if (!isEditing) return;

      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
        return;
      }

      if (inEditableOrOverlay || hasOpenDialog) return;

      const key = e.key.toLowerCase();
      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        store.undo();
      } else if (mod && key === 'z' && e.shiftKey) {
        e.preventDefault();
        store.redo();
      } else if (mod && key === 'c') {
        if (window.getSelection()?.toString()) return;
        store.copySelectedNode();
      } else if (mod && key === 'v') {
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
  }, [store.dsl, store.rowVersion, store.selectedNodeId, activeInsertTarget, locatorOpen, isEditing, pendingTrigger]);

  const handleStartEdit = async () => {
    if (!id) return;
    setActivatingEdit(true);
    try {
      const draftFlow = await apiRequest<FlowDetailDto>(`/flows/${id}/draft`, {
        method: 'POST',
      });
      store.activateDraft(draftFlow);
      showToast('ok', '已创建编辑草稿，开始编辑');
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : '激活编辑失败');
    } finally {
      setActivatingEdit(false);
    }
  };

  const ensureReadyToPersist = (): boolean => {
    if (!store.dsl) return false;
    if (pendingTrigger) {
      store.selectNode(store.dsl.trigger.id);
      setRightMode('config');
      showToast('err', '请先点击第一个节点选择 HTTP 或 Cron 触发方式');
      return false;
    }
    if (!(store.dsl.trigger.name || store.dsl.name).trim()) {
      store.selectNode(store.dsl.trigger.id);
      setRightMode('config');
      showToast('err', '请输入编排名称');
      return false;
    }
    return true;
  };

  const createNewFlowOnServer = async (): Promise<FlowDetailDto | null> => {
    if (!store.dsl) return null;
    const cleanName = (store.dsl.trigger.name || store.dsl.name).trim();
    return apiRequest<FlowDetailDto>('/flows', {
      method: 'POST',
      body: {
        name: cleanName,
        triggerType: store.dsl.triggerType,
        groupId: store.groupId || undefined,
        draftDsl: {
          ...store.dsl,
          name: cleanName,
          flowCode: cleanName,
          trigger: {
            ...store.dsl.trigger,
            name: cleanName,
          },
        },
      },
    });
  };

  const handleSave = async () => {
    if (!store.dsl || !isEditing) return;
    if (!ensureReadyToPersist()) return;

    store.setSaving(true);
    try {
      if (isNewMode) {
        const created = await createNewFlowOnServer();
        if (!created) return;
        store.loadFlow(created);
        showToast('ok', '编排已保存');
        navigate(`/flows/${created.flowId}/editor`, { replace: true });
        return;
      }

      const cleanName = (store.dsl.trigger.name || store.dsl.name).trim();
      const res = await apiRequest<{ flow: FlowDetailDto; diagnostics: ValidationDiagnostic[] }>(`/flows/${id}`, {
        method: 'PUT',
        ifMatch: store.rowVersion,
        body: {
          draftDsl: {
            ...store.dsl,
            name: cleanName,
            trigger: {
              ...store.dsl.trigger,
              name: cleanName,
            },
          },
          name: cleanName,
          description: store.dsl.description,
          tags: store.dsl.tags,
          layoutMode: 'vertical',
        },
      });
      store.markSaved(res.flow.rowVersion, res.diagnostics);
      showToast('ok', '草稿已保存');
    } catch (e) {
      store.setSaving(false);
      showToast('err', e instanceof Error ? e.message : '保存失败');
    }
  };

  const handlePublish = async () => {
    if (!store.dsl || !isEditing) return;
    if (!ensureReadyToPersist()) return;

    try {
      let targetFlowId = id;
      if (isNewMode) {
        const created = await createNewFlowOnServer();
        if (!created) return;
        targetFlowId = created.flowId;
      } else if (store.isDirty) {
        await handleSave();
      }

      const res = await apiRequest<FlowDetailDto>(`/flows/${targetFlowId}/publish`, {
        method: 'POST',
        body: { changeComment: '发布版本' },
      });
      const ver = res.publishedVersion ?? res.latestVersion;
      if (isNewMode) {
        store.loadFlow(res);
        setActiveInsertTarget(null);
        setRightMode(null);
        store.selectNode(null);
        showToast('ok', '编排已发布');
        navigate(`/flows/${res.flowId}/editor`, { replace: true });
      } else {
        store.markPublished(ver);
        setActiveInsertTarget(null);
        setRightMode(null);
        store.selectNode(null);
        showToast('ok', '编排已发布');
      }
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : '发布失败');
    }
  };

  const handleOpenDebug = () => {
    if (!store.dsl) return;
    if (pendingTrigger) {
      store.selectNode(store.dsl.trigger.id);
      setRightMode('config');
      showToast('err', '请先点击第一个节点选择 HTTP 或 Cron 触发方式');
      return;
    }
    setDebugOpen(true);
  };

  const handleConfirmDebug = async (payload: FlowDebugPayload) => {
    if (!store.dsl) return;
    setDebugging(true);
    try {
      let targetFlowId = id;
      if (isNewMode) {
        if (!ensureReadyToPersist()) {
          setDebugOpen(false);
          return;
        }
        const created = await createNewFlowOnServer();
        if (!created) return;
        targetFlowId = created.flowId;
        store.loadFlow(created);
      }

      const res = await apiRequest<{ executionId: string; traceId: string; status: string }>(
        `/flows/${targetFlowId}/debug`,
        {
          method: 'POST',
          body: {
            dsl: store.dsl,
            input: payload,
          },
        },
      );
      setDebugOpen(false);
      navigate(`/executions/${res.executionId}`);
    } catch (e) {
      showToast('err', e instanceof Error ? e.message : '调试执行失败');
    } finally {
      setDebugging(false);
    }
  };

  const handleActivateInsertTarget = (target: DropTarget | null) => {
    if (!isEditing || pendingTrigger) return;
    setActiveInsertTarget(target);
    if (target) {
      store.selectNode(null);
      setRightMode('palette');
    }
  };

  const handlePickPaletteNode = (nodeType: FlowNodeType) => {
    if (!store.dsl || !isEditing || pendingTrigger) return;
    const newNode = createDefaultNode(nodeType, store.dsl);
    const target: DropTarget = activeInsertTarget ?? {
      parentNodeId: 'root',
      slot: 'root',
      index: store.dsl.steps.length,
    };
    store.insertNode(target, newNode);
    setActiveInsertTarget(null);
    setRightMode('config');
  };

  const handleSelectCanvasNode = (nodeId: string) => {
    setActiveInsertTarget(null);
    if (pendingTrigger && store.dsl) {
      store.selectNode(store.dsl.trigger.id);
      setRightMode('config');
      return;
    }
    store.selectNode(nodeId);
    setRightMode('config');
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
      <div className="flex h-screen items-center justify-center bg-background text-xs text-muted-foreground">
        正在加载画布...
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full min-w-[1024px] flex-col overflow-hidden bg-background text-foreground">
      <FlowWorkspaceHeader
        flowId={store.flowId}
        flowName={store.dsl.trigger.name || store.dsl.name}
        triggerType={store.dsl.triggerType}
        isPublished={store.isPublished}
        hasDraftVersion={store.hasDraftVersion}
        isDirty={isEditing && store.isDirty}
        activeTab="editor"
        hideWorkspaceTabs={isNewMode}
        pendingTrigger={pendingTrigger}
        rightActions={
          !isEditing ? (
            <>
              {!pendingTrigger && (
                <Button type="button" variant="outline" size="sm" onClick={handleOpenDebug}>
                  <Bug className="h-3.5 w-3.5" />
                  调试
                </Button>
              )}
              <Button type="button" size="sm" disabled={activatingEdit} onClick={handleStartEdit}>
                <Pencil className="h-3.5 w-3.5" />
                {activatingEdit ? '准备中...' : '编辑'}
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => store.undo()}
                disabled={store.past.length === 0}
                title="撤销 (Cmd/Ctrl+Z)"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => store.redo()}
                disabled={store.future.length === 0}
                title="重做 (Cmd/Ctrl+Shift+Z)"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </Button>
              <Separator orientation="vertical" className="mx-0.5 h-4" />
              {!pendingTrigger && (
                <Button type="button" variant="outline" size="sm" onClick={handleOpenDebug}>
                  <Bug className="h-3.5 w-3.5" />
                  调试
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" onClick={handleSave} disabled={store.saving}>
                <Save className="h-3.5 w-3.5" />
                {store.saving ? '保存中' : '保存'}
              </Button>
              <Button type="button" size="sm" onClick={handlePublish}>
                <Rocket className="h-3.5 w-3.5" />
                发布
              </Button>
            </>
          )
        }
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          <FlowCanvas
            dsl={store.dsl}
            selectedNodeId={store.selectedNodeId}
            zoom={store.zoom}
            readOnly={!isEditing}
            pendingTrigger={pendingTrigger}
            diagnosticsByNode={isEditing && !pendingTrigger ? store.diagnosticsByNode : {}}
            draggingSource={isEditing && !pendingTrigger ? store.draggingSource : null}
            activeInsertTarget={isEditing && !pendingTrigger ? activeInsertTarget : null}
            onSelectNode={handleSelectCanvasNode}
            onActivateInsertTarget={handleActivateInsertTarget}
            onInsertNode={(target, node) => {
              if (!isEditing || pendingTrigger) return;
              store.insertNode(target, node);
              setActiveInsertTarget(null);
              setRightMode('config');
            }}
            onMoveNode={(nodeId, target) => {
              if (isEditing && !pendingTrigger) store.moveNode(nodeId, target);
            }}
            onDeleteNode={(nodeId) => {
              if (!isEditing) return;
              store.deleteNode(nodeId);
              if (store.selectedNodeId === nodeId) setRightMode(null);
            }}
            onDuplicateNode={(nodeId) => {
              if (isEditing) store.duplicateNode(nodeId);
            }}
            onSetDraggingSource={(src) => {
              if (isEditing) store.setDraggingSource(src);
            }}
            onZoomChange={(z) => store.setZoom(z)}
          />

          <div className="pointer-events-auto absolute bottom-3.5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-border bg-card/95 px-1.5 py-1 text-xs shadow-sm backdrop-blur">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => store.setZoom(store.zoom - 0.15)}
              title="缩小"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => store.setZoom(1)}
              className="w-11 font-mono text-[11px] tabular-nums"
              title="重置 100%"
            >
              {Math.round(store.zoom * 100)}%
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => store.setZoom(store.zoom + 0.15)}
              title="放大"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => store.setZoom(1)}
              title="适配 100%"
            >
              <Maximize className="h-3.5 w-3.5" />
            </Button>

            {!pendingTrigger && (
              <>
                <Separator orientation="vertical" className="mx-1 h-4" />
                <div className="relative">
                  <Button
                    type="button"
                    variant={locatorOpen ? 'secondary' : 'ghost'}
                    size="xs"
                    onClick={() => setLocatorOpen((o) => !o)}
                    className={locatorOpen ? 'bg-primary/10 text-primary' : ''}
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    定位 ({flatNodes.length})
                  </Button>
                  {locatorOpen && (
                    <div className="absolute right-0 bottom-full mb-2 w-60 rounded-lg border border-border bg-popover p-1.5 shadow-lg">
                      <ScrollArea className="max-h-56">
                        <div className="space-y-0.5">
                          {flatNodes.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => jumpToNode(n.id)}
                              className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs transition-colors hover:bg-primary/5 ${
                                store.selectedNodeId === n.id
                                  ? 'bg-primary/10 font-semibold text-primary'
                                  : 'text-foreground'
                              }`}
                            >
                              <span className="truncate">{n.name}</span>
                              <span className="ml-2 shrink-0 font-mono text-[10px] text-muted-foreground">
                                {n.id}
                              </span>
                            </button>
                          ))}
                        </div>
                      </ScrollArea>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {isEditing && !pendingTrigger && rightMode === 'palette' && (
          <aside
            style={{ width: `${drawerWidth}px`, minWidth: '380px' }}
            className="relative flex h-full shrink-0 flex-col border-l border-border bg-card"
          >
            <LeftResizeHandle
              onResizeStart={startResizeDrawer}
              onStep={stepDrawerWidth}
              dragging={drawerDragging}
              currentWidth={drawerWidth}
              minWidth={380}
              maxWidth={1080}
            />
            <div className="flex h-10 shrink-0 items-center justify-between border-b border-border bg-muted/40 px-3.5">
              <span className="text-xs font-semibold text-foreground">选择节点</span>
              <Button type="button" variant="ghost" size="icon-xs" onClick={handleCloseRightPanel} title="关闭">
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
            <NodePalettePanel
              dsl={store.dsl}
              descriptors={nodeDescriptors}
              activeInsertTarget={activeInsertTarget}
              onCancelInsertTarget={() => setActiveInsertTarget(null)}
              onPickNode={handlePickPaletteNode}
              onSetDraggingSource={(src) => store.setDraggingSource(src)}
            />
          </aside>
        )}

        {pendingTrigger && rightMode === 'config' && (
          <aside
            style={{ width: `${drawerWidth}px`, minWidth: '380px' }}
            className="relative flex h-full shrink-0 flex-col border-l border-border bg-card"
          >
            <LeftResizeHandle
              onResizeStart={startResizeDrawer}
              onStep={stepDrawerWidth}
              dragging={drawerDragging}
              currentWidth={drawerWidth}
              minWidth={380}
              maxWidth={1080}
            />
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
              <span className="text-sm font-semibold text-foreground">选择触发方式</span>
              <Button type="button" variant="ghost" size="icon-xs" onClick={handleCloseRightPanel} title="关闭">
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
              <button
                type="button"
                onClick={() => store.selectTriggerType('api')}
                className="group flex w-full items-start gap-3.5 rounded-lg border border-border bg-card p-4 text-left transition-all hover:border-primary hover:bg-primary/5"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <Globe className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold text-foreground group-hover:text-primary">
                    HTTP 接口
                  </div>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                    对外暴露动态 HTTP 路由，接收请求参数与请求体，执行编排并返回响应数据
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => store.selectTriggerType('cron')}
                className="group flex w-full items-start gap-3.5 rounded-lg border border-border bg-card p-4 text-left transition-all hover:border-amber-500 hover:bg-amber-50/40"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-600 text-white">
                  <Clock className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold text-foreground group-hover:text-amber-700">
                    Cron 定时任务
                  </div>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                    按 Cron 表达式周期自动调度执行，适用于数据同步、定时清理与巡检任务
                  </p>
                </div>
              </button>
            </div>
          </aside>
        )}

        {!pendingTrigger && rightMode === 'config' && selectedNode && (
          <aside
            style={{ width: `${drawerWidth}px`, minWidth: '380px' }}
            className="relative flex h-full shrink-0 flex-col border-l border-border bg-card"
          >
            <LeftResizeHandle
              onResizeStart={startResizeDrawer}
              onStep={stepDrawerWidth}
              dragging={drawerDragging}
              currentWidth={drawerWidth}
              minWidth={380}
              maxWidth={1080}
            />
            <NodeConfigDrawer
              dsl={store.dsl}
              node={selectedNode}
              nodeDescriptors={nodeDescriptors}
              globalVariables={globalVars}
              connections={connections}
              scriptModules={scriptModules}
              jsPackages={jsPackages}
              onUpdateNode={(nodeId, updater) => store.updateNode(nodeId, updater)}
              onDeleteTrigger={() => {
                store.clearTrigger();
                setActiveInsertTarget(null);
                setRightMode('config');
              }}
              onDeleteNode={(nodeId) => {
                store.deleteNode(nodeId);
                setRightMode(null);
              }}
              autoFocusName={isNewMode && !store.dsl.trigger.name.trim()}
              onClose={handleCloseRightPanel}
              readOnly={!isEditing}
            />
          </aside>
        )}
      </div>

      <FlowDebugDialog
        open={debugOpen}
        onOpenChange={setDebugOpen}
        trigger={store.dsl.trigger}
        mode="debug"
        running={debugging}
        onConfirm={handleConfirmDebug}
      />
    </div>
  );
}
