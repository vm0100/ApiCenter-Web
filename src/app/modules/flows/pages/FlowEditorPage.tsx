import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useParams } from 'react-router';
import { Loader2 } from 'lucide-react';
import {
  createFlow,
  createFlowDraft,
  debugFlow,
  debugFlowStream,
  getFlowTemplate,
  publishFlow,
  updateFlowDraft,
  validateFlowDraft,
  type DebugStreamEventFrame,
} from '../api';
import { toast } from '@/app/shared/lib/toast';
import {
  isFilledParamMappingSpec,
  normalizeDeleteConditionOperator,
  requiresDeleteConditionValue,
} from '@/app/shared/lib/connectorSchemaUtils';
import {
  ANCHORED_TYPES,
  findAnyNodeInDsl,
  getChildStepArrays,
  getSlotSteps,
  instantiateConnectorNode,
  instantiateNodeFromDescriptor,
  normalizeConditionRuleConstValues,
} from '@/app/shared/lib/flowUtils';
import { useFlowEditorStore } from '@/app/stores/flowEditorStore';
import type {
  ConnectionDto,
  DropTarget,
  FlowDetailDto,
  FlowNode,
  FlowNodeType,
} from '@/app/shared/types/apicenter';
import type { FlowDebugPayload } from '@/app/shared/lib/debugParams';
import { FlowCanvas } from '../components/canvas/FlowCanvas';
import { FlowDebugDialog } from '../components/editor/FlowDebugDialog';
import { FlowCanvasZoomBar, type FlatFlowNode } from '../components/editor/FlowCanvasZoomBar';
import { FlowEditorRightPanel } from '../components/editor/FlowEditorRightPanel';
import { FlowEditorToolbarActions } from '../components/editor/FlowEditorToolbarActions';
import { RunSettingsDialog } from '../components/editor/RunSettingsDialog';
import { FlowWorkspaceHeader } from '../components/workspace/FlowWorkspaceHeader';
import { useFlowWorkspaceContext } from '../components/workspace/FlowWorkspaceLayout';
import { useFlowEditorResources, type RightPanelMode } from '../hooks/useFlowEditorResources';

function flattenFlowNodes(dsl: FlowDetailDto['draftDsl']): FlatFlowNode[] {
  const out: FlatFlowNode[] = [
    { id: dsl.trigger.id, name: dsl.trigger.name, type: dsl.trigger.type },
  ];
  const walk = (nodes: FlowNode[]) => {
    for (const n of nodes) {
      out.push({ id: n.id, name: n.name, type: n.type });
      for (const list of getChildStepArrays(n)) walk(list);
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
  const location = useLocation();
  const workspace = useFlowWorkspaceContext();
  const isNewMode = !id;

  const store = useFlowEditorStore();
  const [rightMode, setRightMode] = useState<RightPanelMode>(null);
  const [activeInsertTarget, setActiveInsertTarget] = useState<DropTarget | null>(null);
  const [locatorOpen, setLocatorOpen] = useState(false);
  const [activatingEdit, setActivatingEdit] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [debugging, setDebugging] = useState(false);
  const [debugStreamEvents, setDebugStreamEvents] = useState<DebugStreamEventFrame[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [loadingTemplate, setLoadingTemplate] = useState(isNewMode);

  const lastValidatedDslRef = useRef<FlowDetailDto['draftDsl'] | null>(null);
  const validationSeqRef = useRef(0);
  const blurValidateTimerRef = useRef<number | null>(null);

  const isEditing = isNewMode || !store.isPublished || store.hasDraftVersion;
  const pendingTrigger = isEditing && !store.triggerSelected;
  const canvasReady = isNewMode
    ? Boolean(store.dsl && store.flowId === '' && !loadingTemplate)
    : Boolean(store.dsl && store.flowId === id && !workspace?.loadingFlow);

  const {
    nodeDescriptors,
    loadingDescriptors,
    globalVars,
    connections,
    connectorDescriptors,
    scriptModules,
    jsPackages,
    groupTree,
  } = useFlowEditorResources({
    rightMode,
    pendingTrigger,
    settingsOpen,
  });

  useEffect(() => {
    setActiveInsertTarget(null);
    setRightMode(null);

    if (!isNewMode) {
      setLoadingTemplate(false);
      return;
    }

    let active = true;
    setLoadingTemplate(true);
    const stateGroupId =
      (location.state as { groupId?: string } | null)?.groupId ?? '';

    getFlowTemplate()
      .then((template) => {
        if (!active) return;
        useFlowEditorStore.getState().initNewFlow(template, stateGroupId);
      })
      .catch((e) => {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setLoadingTemplate(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isNewMode]);

  useEffect(() => {
    if (isNewMode || !id || !workspace?.flow || workspace.flow.flowId !== id) return;
    const editorStore = useFlowEditorStore.getState();
    const needsSync =
      editorStore.flowId !== workspace.flow.flowId ||
      editorStore.rowVersion !== workspace.flow.rowVersion ||
      editorStore.isPublished !== workspace.flow.isPublished ||
      editorStore.hasDraftVersion !== workspace.flow.hasDraftVersion ||
      !editorStore.dsl;

    if (needsSync) {
      editorStore.loadFlow(workspace.flow);
      editorStore.selectNode(null);
    }
  }, [id, isNewMode, workspace?.flow]);

  useEffect(() => {
    if (!workspace) return;
    if (!canvasReady || !store.dsl) {
      workspace.setHeaderOverride(null);
      return;
    }
    workspace.setHeaderOverride({
      flowName: store.dsl.trigger.name || store.dsl.name,
      triggerType: store.dsl.triggerType,
      isPublished: store.isPublished,
      hasDraftVersion: store.hasDraftVersion,
      isDirty: isEditing && store.isDirty,
      pendingTrigger,
    });
  }, [
    workspace,
    canvasReady,
    store.dsl,
    store.isPublished,
    store.hasDraftVersion,
    store.isDirty,
    isEditing,
    pendingTrigger,
  ]);

  useEffect(() => {
    return () => {
      workspace?.setHeaderOverride(null);
    };
  }, [workspace]);

  const runValidationIfNeeded = useCallback(
    async (force = false) => {
      const currentDsl = useFlowEditorStore.getState().dsl;
      if (!canvasReady || !currentDsl || !isEditing || pendingTrigger) return;
      if (!force && lastValidatedDslRef.current === currentDsl) return;

      lastValidatedDslRef.current = currentDsl;
      const seq = ++validationSeqRef.current;
      try {
        const res = await validateFlowDraft(currentDsl);
        if (seq === validationSeqRef.current) {
          useFlowEditorStore.getState().setDiagnostics(res.diagnostics);
        }
      } catch (e) {
        if (seq === validationSeqRef.current) {
          toast.error(e instanceof Error ? e.message : String(e));
        }
      }
    },
    [canvasReady, isEditing, pendingTrigger],
  );

  const scheduleBlurValidation = useCallback(() => {
    if (blurValidateTimerRef.current !== null) {
      window.clearTimeout(blurValidateTimerRef.current);
    }
    blurValidateTimerRef.current = window.setTimeout(() => {
      blurValidateTimerRef.current = null;
      void runValidationIfNeeded(false);
    }, 150);
  }, [runValidationIfNeeded]);

  useEffect(() => {
    return () => {
      if (blurValidateTimerRef.current !== null) {
        window.clearTimeout(blurValidateTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!canvasReady || !isEditing || pendingTrigger) return;
    if (!useFlowEditorStore.getState().dsl) return;
    void runValidationIfNeeded(true);
  }, [canvasReady, isEditing, pendingTrigger, id, runValidationIfNeeded]);

  useEffect(() => {
    void runValidationIfNeeded(false);
  }, [store.selectedNodeId, rightMode, runValidationIfNeeded]);

  const handleSelectTriggerType = async (triggerType: 'api' | 'cron') => {
    try {
      const template = await getFlowTemplate(triggerType);
      store.applyTriggerTemplate(template);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '加载触发器模板失败');
    }
  };

  const handleStartEdit = async () => {
    if (!id) return;
    setActivatingEdit(true);
    try {
      const draftFlow = await createFlowDraft(id);
      store.activateDraft(draftFlow);
      workspace?.syncFlow(draftFlow);
      toast.success('已创建编辑草稿，开始编辑');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '激活编辑失败');
    } finally {
      setActivatingEdit(false);
    }
  };

  const ensureReadyToPersist = (): boolean => {
    if (!store.dsl) return false;
    if (pendingTrigger) {
      store.selectNode(store.dsl.trigger.name);
      setRightMode('config');
      toast.error('请先点击第一个节点选择 HTTP 或 Cron 触发方式');
      return false;
    }
    if (!(store.dsl.trigger.name || store.dsl.name).trim()) {
      store.selectNode(store.dsl.trigger.name);
      setRightMode('config');
      toast.error('请输入编排名称');
      return false;
    }

    const findInvalidDbDelete = (nodes: FlowNode[]): { nodeId: string; message: string } | null => {
      for (const node of nodes) {
        const nodePath = node.id;
        if (
          node.type === 'connector_invoke' &&
          node.config.mode === 'action' &&
          node.config.actionCode === 'db_delete'
        ) {
          const table = node.config.settings?.table;
          if (typeof table !== 'string' || !table.trim()) {
            return {
              nodeId: nodePath,
              message: `节点「${node.name || nodePath}」的删除动作必须选择目标数据表`,
            };
          }

          const rawConditions = node.config.inputs?.conditions;
          if (!Array.isArray(rawConditions) || rawConditions.length === 0) {
            return {
              nodeId: nodePath,
              message: `节点「${node.name || nodePath}」的删除动作至少需要添加一条条件才能保存`,
            };
          }

          for (let i = 0; i < rawConditions.length; i++) {
            const cond = rawConditions[i];
            if (!cond || typeof cond !== 'object' || Array.isArray(cond)) {
              return {
                nodeId: nodePath,
                message: `节点「${node.name || nodePath}」第 ${i + 1} 条删除条件格式无效`,
              };
            }

            const condRec = cond as Record<string, unknown>;
            const fieldName = typeof condRec.field === 'string' ? condRec.field.trim() : '';
            if (!fieldName) {
              return {
                nodeId: nodePath,
                message: `节点「${node.name || nodePath}」第 ${i + 1} 条删除条件尚未选择列`,
              };
            }

            const normalizedOp = normalizeDeleteConditionOperator(condRec.operator);
            if (!normalizedOp) {
              return {
                nodeId: nodePath,
                message: `节点「${node.name || nodePath}」第 ${i + 1} 条删除条件操作符无效`,
              };
            }

            if (requiresDeleteConditionValue(normalizedOp)) {
              const val = condRec.value;
              const isValidSpec =
                val &&
                typeof val === 'object' &&
                !Array.isArray(val) &&
                'sourceType' in val
                  ? isFilledParamMappingSpec(val as Parameters<typeof isFilledParamMappingSpec>[0])
                  : val !== undefined &&
                    val !== null &&
                    (typeof val === 'string' ? val.trim().length > 0 : true);
              if (!isValidSpec) {
                return {
                  nodeId: nodePath,
                  message: `节点「${node.name || nodePath}」第 ${i + 1} 条删除条件 (${fieldName} ${normalizedOp}) 尚未填写条件值`,
                };
              }
            }
          }
        }

        for (const list of getChildStepArrays(node)) {
          const nested = findInvalidDbDelete(list);
          if (nested) return nested;
        }
      }
      return null;
    };

    const invalidDbDelete = findInvalidDbDelete(store.dsl.steps);
    if (invalidDbDelete) {
      store.selectNode(invalidDbDelete.nodeId);
      setRightMode('config');
      toast.error(invalidDbDelete.message);
      return false;
    }

    return true;
  };

  const createNewFlowOnServer = async (): Promise<FlowDetailDto | null> => {
    if (!store.dsl) return null;
    const cleanName = (store.dsl.trigger.name || store.dsl.name).trim();
    const draftDslToCreate = normalizeConditionRuleConstValues(
      {
        ...store.dsl,
        name: cleanName,
        flowCode: store.dsl.flowCode,
        trigger: {
          ...store.dsl.trigger,
          name: cleanName,
        },
      },
      globalVars,
    );
    return createFlow({
      name: cleanName,
      triggerType: store.dsl.triggerType,
      groupId: store.groupId || undefined,
      description: store.dsl.description,
      tags: store.dsl.tags,
      layoutMode: 'vertical',
      draftDsl: draftDslToCreate,
    });
  };

  const handleSave = async (): Promise<boolean> => {
    if (!store.dsl || !isEditing) return false;
    if (!ensureReadyToPersist()) return false;

    store.setSaving(true);
    try {
      const cleanName = (store.dsl.trigger.name || store.dsl.name).trim();
      const draftDslToSave = normalizeConditionRuleConstValues(
        {
          ...store.dsl,
          name: cleanName,
          trigger: {
            ...store.dsl.trigger,
            name: cleanName,
          },
        },
        globalVars,
      );

      lastValidatedDslRef.current = draftDslToSave;
      const validationRes = await validateFlowDraft(draftDslToSave);
      store.setDiagnostics(validationRes.diagnostics);
      const blockingErrors = validationRes.diagnostics.filter((d) => d.severity === 'error');
      if (blockingErrors.length > 0) {
        const firstError = blockingErrors[0];
        if (firstError.nodeId) {
          store.selectNode(firstError.nodeId);
          setRightMode('config');
        }
        store.setSaving(false);
        toast.error(`保存失败：存在 ${blockingErrors.length} 处校验错误，请先修复（${firstError.message}）`);
        return false;
      }

      if (isNewMode) {
        const created = await createNewFlowOnServer();
        if (!created) {
          store.setSaving(false);
          return false;
        }
        store.loadFlow(created);
        toast.success('编排已保存');
        navigate(`/flows/${created.flowId}/editor`, {
          replace: true,
          state: { initialFlow: created },
        });
        return true;
      }

      const res = await updateFlowDraft(
        id!,
        {
          draftDsl: draftDslToSave,
          name: cleanName,
          groupId: store.groupId || undefined,
          description: store.dsl.description,
          tags: store.dsl.tags,
          layoutMode: 'vertical',
        },
        store.rowVersion,
      );
      store.markSaved(res.flow.rowVersion, res.diagnostics, draftDslToSave);
      workspace?.syncFlow(res.flow);
      toast.success('草稿已保存');
      return true;
    } catch (e) {
      store.setSaving(false);
      toast.error(e instanceof Error ? e.message : '保存失败');
      return false;
    }
  };

  const keydownRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keydownRef.current = (e: KeyboardEvent) => {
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
      void handleSave();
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
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && store.selectedNodeId !== null && store.dsl) {
      const sel = findAnyNodeInDsl(store.dsl, store.selectedNodeId);
      if (sel && !ANCHORED_TYPES.has(sel.type)) {
        e.preventDefault();
        store.deleteNode(store.selectedNodeId);
        setRightMode(null);
      }
    }
  };

  useEffect(() => {
    const listener = (e: KeyboardEvent) => keydownRef.current(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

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
        const saved = await handleSave();
        if (!saved) return;
      }

      const res = await publishFlow(targetFlowId!, '发布版本');
      if (isNewMode) {
        store.loadFlow(res);
        setActiveInsertTarget(null);
        setRightMode(null);
        store.selectNode(null);
        toast.success('编排已发布');
        navigate(`/flows/${res.flowId}/editor`, {
          replace: true,
          state: { initialFlow: res },
        });
      } else {
        store.markPublished();
        workspace?.syncFlow(res);
        setActiveInsertTarget(null);
        setRightMode(null);
        store.selectNode(null);
        toast.success('编排已发布');
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '发布失败');
    }
  };

  const handleOpenDebug = () => {
    if (!store.dsl) return;
    if (pendingTrigger) {
      store.selectNode(store.dsl.trigger.name);
      setRightMode('config');
      toast.error('请先点击第一个节点选择 HTTP 或 Cron 触发方式');
      return;
    }
    setDebugOpen(true);
  };

  const handleConfirmDebug = async (payload: FlowDebugPayload) => {
    if (!store.dsl) return;
    setDebugging(true);
    setDebugStreamEvents([]);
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

      const { scheduledTime, ...debugInput } = payload;
      const debugPayload = {
        draftDsl: normalizeConditionRuleConstValues(store.dsl, globalVars),
        ...(scheduledTime ? { triggerTime: scheduledTime } : {}),
        input: debugInput,
      };
      const isSseFlow =
        store.dsl.trigger.type === 'api_trigger' &&
        store.dsl.trigger.config.responseMode === 'sse';
      const res = isSseFlow
        ? await debugFlowStream(targetFlowId!, debugPayload, {
            onEvent: (frame) => setDebugStreamEvents((prev) => [...prev, frame]),
          })
        : await debugFlow(targetFlowId!, debugPayload);
      setDebugOpen(false);
      navigate(`/executions/${res.executionId}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '调试执行失败');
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

  const insertNodeByType = (target: DropTarget, nodeType: FlowNodeType) => {
    if (!store.dsl || !isEditing || pendingTrigger) return;
    const descriptor = nodeDescriptors.find((d) => d.type === nodeType);
    if (!descriptor) return;
    const siblings = getSlotSteps(store.dsl, target.parentNodeId, target.slot) ?? store.dsl.steps;
    const newNode = instantiateNodeFromDescriptor(descriptor, store.dsl, siblings);
    store.insertNode(target, newNode);
    setActiveInsertTarget(null);
    setRightMode('config');
  };

  const handlePickPaletteNode = (nodeType: FlowNodeType) => {
    if (!store.dsl || !isEditing || pendingTrigger) return;
    const target: DropTarget = activeInsertTarget ?? {
      parentNodeId: 'root',
      slot: 'root',
      index: store.dsl.steps.length,
    };
    insertNodeByType(target, nodeType);
  };

  const insertConnectionNode = (target: DropTarget, connectionCode: string) => {
    if (!store.dsl || !isEditing || pendingTrigger) return;
    const descriptor = nodeDescriptors.find((d) => d.type === 'connector_invoke');
    const connection = connections.find((c) => c.code === connectionCode);
    if (!descriptor || !connection) return;
    const siblings = getSlotSteps(store.dsl, target.parentNodeId, target.slot) ?? store.dsl.steps;
    const newNode = instantiateConnectorNode(descriptor, store.dsl, connection, siblings);
    store.insertNode(target, newNode);
    setActiveInsertTarget(null);
    setRightMode('config');
  };

  const handlePickPaletteConnection = (conn: ConnectionDto) => {
    if (!store.dsl || !isEditing || pendingTrigger) return;
    const target: DropTarget = activeInsertTarget ?? {
      parentNodeId: 'root',
      slot: 'root',
      index: store.dsl.steps.length,
    };
    insertConnectionNode(target, conn.code);
  };

  const handleSelectCanvasNode = (nodeId: string) => {
    setActiveInsertTarget(null);
    if (pendingTrigger && store.dsl) {
      store.selectNode(store.dsl.trigger.name);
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
    () => (store.dsl && store.selectedNodeId !== null ? findAnyNodeInDsl(store.dsl, store.selectedNodeId) : null),
    [store.dsl, store.selectedNodeId],
  );

  const flatNodes = useMemo(() => (store.dsl ? flattenFlowNodes(store.dsl) : []), [store.dsl]);

  const rightActions =
    canvasReady && store.dsl ? (
      <FlowEditorToolbarActions
        isEditing={isEditing}
        pendingTrigger={pendingTrigger}
        activatingEdit={activatingEdit}
        saving={store.saving}
        canUndo={store.past.length > 0}
        canRedo={store.future.length > 0}
        onUndo={() => store.undo()}
        onRedo={() => store.redo()}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenDebug={handleOpenDebug}
        onSave={() => void handleSave()}
        onPublish={() => void handlePublish()}
        onStartEdit={() => void handleStartEdit()}
      />
    ) : null;

  const editorBody = (
    <>
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          {!canvasReady || !store.dsl ? (
            <div className="flex flex-1 items-center justify-center bg-[radial-gradient(var(--border)_1px,transparent_1px)] bg-[length:18px_18px] text-xs text-muted-foreground">
              <div className="inline-flex items-center gap-2 rounded-lg border border-border bg-card/95 px-3.5 py-2 shadow-2xs">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                <span>正在加载画布...</span>
              </div>
            </div>
          ) : (
            <>
              <FlowCanvas
                dsl={store.dsl}
                selectedNodeId={store.selectedNodeId}
                zoom={store.zoom}
                readOnly={!isEditing}
                pendingTrigger={pendingTrigger}
                diagnosticsByNode={isEditing && !pendingTrigger ? store.diagnosticsByNode : {}}
                draggingSource={isEditing && !pendingTrigger ? store.draggingSource : null}
                activeInsertTarget={isEditing && !pendingTrigger ? activeInsertTarget : null}
                connections={connections}
                connectorDescriptors={connectorDescriptors}
                onSelectNode={handleSelectCanvasNode}
                onActivateInsertTarget={handleActivateInsertTarget}
                onInsertNode={insertNodeByType}
                onInsertConnection={insertConnectionNode}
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

              <FlowCanvasZoomBar
                zoom={store.zoom}
                pendingTrigger={pendingTrigger}
                selectedNodeId={store.selectedNodeId}
                flatNodes={flatNodes}
                locatorOpen={locatorOpen}
                onZoomChange={(z) => store.setZoom(z)}
                onToggleLocator={() => setLocatorOpen((o) => !o)}
                onJumpToNode={jumpToNode}
              />
            </>
          )}
        </div>

        <FlowEditorRightPanel
          canvasReady={canvasReady}
          dsl={store.dsl}
          isEditing={isEditing}
          pendingTrigger={pendingTrigger}
          rightMode={rightMode}
          selectedNode={selectedNode}
          selectedNodeId={store.selectedNodeId}
          diagnostics={
            isEditing && !pendingTrigger && store.selectedNodeId !== null
              ? (store.diagnosticsByNode[store.selectedNodeId] ?? [])
              : []
          }
          nodeDescriptors={nodeDescriptors}
          loadingDescriptors={loadingDescriptors}
          globalVariables={globalVars}
          connections={connections}
          connectorDescriptors={connectorDescriptors}
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          activeInsertTarget={activeInsertTarget}
          autoFocusName={Boolean(isNewMode && store.dsl && !store.dsl.trigger.name.trim())}
          onPickNode={handlePickPaletteNode}
          onPickConnection={handlePickPaletteConnection}
          onSetDraggingSource={(src) => store.setDraggingSource(src)}
          onSelectTriggerType={(triggerType) => void handleSelectTriggerType(triggerType)}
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
          onFieldBlur={scheduleBlurValidation}
          onClose={handleCloseRightPanel}
        />
      </div>

      {canvasReady && store.dsl && (
        <FlowDebugDialog
          open={debugOpen}
          onOpenChange={setDebugOpen}
          trigger={store.dsl.trigger}
          mode="debug"
          running={debugging}
          streamEvents={debugStreamEvents}
          onConfirm={handleConfirmDebug}
        />
      )}
      {canvasReady && store.dsl && settingsOpen && (
        <RunSettingsDialog
          settings={store.dsl.settings}
          triggerType={store.dsl.triggerType}
          groupId={store.groupId}
          groupTree={groupTree}
          onOpenChange={setSettingsOpen}
          onApply={(next) => {
            store.updateSettings((settings) => {
              settings.traceMode = next.traceMode;
              settings.timeoutMs = next.timeoutMs;
              settings.slowThresholdMs = next.slowThresholdMs;
              settings.traceSampleRate = next.traceSampleRate;
            });
            store.setGroupId(next.groupId);
            setSettingsOpen(false);
          }}
        />
      )}
    </>
  );

  if (workspace) {
    return (
      <>
        {workspace.actionsPortalEl && rightActions
          ? createPortal(rightActions, workspace.actionsPortalEl)
          : null}
        {editorBody}
      </>
    );
  }

  return (
    <div className="flex h-screen w-full min-w-[1024px] flex-col overflow-hidden bg-background text-foreground">
      <FlowWorkspaceHeader
        flowId={store.flowId}
        flowName={canvasReady && store.dsl ? store.dsl.trigger.name || store.dsl.name : ''}
        triggerType={canvasReady && store.dsl ? store.dsl.triggerType : 'api'}
        isPublished={false}
        hasDraftVersion
        isDirty={canvasReady && isEditing && store.isDirty}
        activeTab="editor"
        hideWorkspaceTabs
        pendingTrigger={canvasReady ? pendingTrigger : true}
        rightActions={rightActions}
      />
      {editorBody}
    </div>
  );
}
