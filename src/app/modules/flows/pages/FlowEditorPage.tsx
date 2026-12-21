import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useParams } from 'react-router';
import {
  Bug,
  Clock,
  Crosshair,
  Globe,
  Loader2,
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
import {
  createFlow,
  createFlowDraft,
  debugFlow,
  getFlowTemplate,
  listNodeDescriptors,
  publishFlow,
  updateFlowDraft,
  validateFlowDraft,
} from '../api';
import { listConnections } from '@/app/modules/connections/api';
import { listJsPackages, listScriptModules } from '@/app/modules/scripts/api';
import { listVariables } from '@/app/modules/variables/api';
import { Button } from '@/app/shared/components/ui/button';
import { LeftResizeHandle, useResizablePanelWidth } from '@/app/shared/components/ui/resize-handle';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { Separator } from '@/app/shared/components/ui/separator';
import { toast } from '@/app/shared/lib/toast';
import {
  isFilledParamMappingSpec,
  normalizeDeleteConditionOperator,
  requiresDeleteConditionValue,
} from '@/app/shared/lib/connectorSchemaUtils';
import {
  ANCHORED_TYPES,
  combineNodePath,
  findAnyNodeInDsl,
  getChildStepSlots,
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
  GlobalVariableDto,
  JsPackageDto,
  NodeDescriptorDto,
  ScriptModuleDto,
} from '@/app/shared/types/apicenter';
import type { FlowDebugPayload } from '@/app/shared/lib/debugParams';
import { FlowCanvas } from '../components/canvas/FlowCanvas';
import { NodePalettePanel } from '../components/canvas/NodePalettePanel';
import { FlowDebugDialog } from '../components/dialogs/FlowDebugDialog';
import { NodeConfigDrawer } from '../components/drawers/NodeConfigDrawer';
import { FlowWorkspaceHeader } from '../components/header/FlowWorkspaceHeader';
import { useFlowWorkspaceContext } from '../components/layout/FlowWorkspaceLayout';

type RightPanelMode = 'palette' | 'config' | null;

function flattenFlowNodes(dsl: FlowDetailDto['draftDsl']): Array<{ id: string; name: string; type: FlowNodeType }> {
  const out: Array<{ id: string; name: string; type: FlowNodeType }> = [
    { id: dsl.trigger.name, name: dsl.trigger.name, type: dsl.trigger.type },
  ];
  const walk = (nodes: FlowNode[], parentPath: string | null) => {
    for (const n of nodes) {
      const nodePath = combineNodePath(parentPath, n.name);
      out.push({ id: nodePath, name: n.name, type: n.type });
      for (const slot of getChildStepSlots(n, nodePath)) walk(slot.steps, slot.segmentPath);
    }
  };
  walk(dsl.steps, null);
  if (dsl.response) {
    out.push({ id: dsl.response.name, name: dsl.response.name, type: dsl.response.type });
  }
  return out;
}

const DRAWER_WIDTH_STORAGE_KEY = 'apicenter_flow_drawer_width';

export function FlowEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const workspace = useFlowWorkspaceContext();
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
  const [loadingTemplate, setLoadingTemplate] = useState(isNewMode);

  const [nodeDescriptors, setNodeDescriptors] = useState<NodeDescriptorDto[]>([]);
  const [loadingDescriptors, setLoadingDescriptors] = useState(false);
  const [globalVars, setGlobalVars] = useState<GlobalVariableDto[]>([]);
  const [connections, setConnections] = useState<ConnectionDto[]>([]);
  const [scriptModules, setScriptModules] = useState<ScriptModuleDto[]>([]);
  const [jsPackages, setJsPackages] = useState<JsPackageDto[]>([]);

  const descriptorsRequestedRef = useRef(false);
  const configAssetsRequestedRef = useRef(false);
  const lastValidatedDslRef = useRef<FlowDetailDto['draftDsl'] | null>(null);
  const validationSeqRef = useRef(0);
  const blurValidateTimerRef = useRef<number | null>(null);

  const isEditing = isNewMode || !store.isPublished || store.hasDraftVersion;
  const pendingTrigger = isEditing && !store.triggerSelected;
  const canvasReady = isNewMode
    ? Boolean(store.dsl && store.flowId === '' && !loadingTemplate)
    : Boolean(store.dsl && store.flowId === id && !workspace?.loadingFlow);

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
    if (rightMode !== 'palette' && rightMode !== 'config') return;
    if (descriptorsRequestedRef.current) return;
    descriptorsRequestedRef.current = true;
    setLoadingDescriptors(true);
    listNodeDescriptors()
      .then((descriptors) => {
        setNodeDescriptors(descriptors);
      })
      .catch((e) => {
        descriptorsRequestedRef.current = false;
        toast.error(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        setLoadingDescriptors(false);
      });
  }, [rightMode]);

  useEffect(() => {
    if (rightMode !== 'config' || pendingTrigger) return;
    if (configAssetsRequestedRef.current) return;
    configAssetsRequestedRef.current = true;
    Promise.all([
      listVariables({ pageSize: 100 }),
      listConnections({ pageSize: 100 }),
      listScriptModules({ pageSize: 100 }),
      listJsPackages(),
    ])
      .then(([vRes, cRes, mRes, pkgList]) => {
        setGlobalVars(vRes.items);
        setConnections(cRes.items);
        setScriptModules(mRes.items);
        setJsPackages(pkgList);
      })
      .catch((e) => {
        configAssetsRequestedRef.current = false;
        toast.error(e instanceof Error ? e.message : String(e));
      });
  }, [rightMode, pendingTrigger]);

  useEffect(() => {
    if (rightMode !== 'palette') return;
    let active = true;
    listConnections({ pageSize: 100 })
      .then((res) => {
        if (active) setConnections(res.items);
      })
      .catch((e) => {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, [rightMode]);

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

    const findInvalidDbDelete = (nodes: FlowNode[], parentPath: string | null = null): { nodeId: string; message: string } | null => {
      for (const node of nodes) {
        const nodePath = combineNodePath(parentPath, node.name);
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

        for (const slot of getChildStepSlots(node, nodePath)) {
          const nested = findInvalidDbDelete(slot.steps, slot.segmentPath);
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
      const res = await debugFlow(targetFlowId!, {
        draftDsl: normalizeConditionRuleConstValues(store.dsl, globalVars),
        ...(scheduledTime ? { triggerTime: scheduledTime } : {}),
        input: debugInput,
      });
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
    ) : null;

  const triggerDescriptors = nodeDescriptors.filter(
    (d) => d.type === 'api_trigger' || d.type === 'cron_trigger',
  );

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
            </>
          )}
        </div>

        {canvasReady && store.dsl && isEditing && !pendingTrigger && rightMode === 'palette' && (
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
            {loadingDescriptors && nodeDescriptors.length === 0 ? (
              <div className="flex flex-1 items-center justify-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>正在加载节点目录...</span>
              </div>
            ) : (
              <NodePalettePanel
                dsl={store.dsl}
                descriptors={nodeDescriptors}
                connections={connections}
                activeInsertTarget={activeInsertTarget}
                onPickNode={handlePickPaletteNode}
                onPickConnection={handlePickPaletteConnection}
                onSetDraggingSource={(src) => store.setDraggingSource(src)}
              />
            )}
          </aside>
        )}

        {canvasReady && store.dsl && pendingTrigger && rightMode === 'config' && (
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
              {loadingDescriptors && triggerDescriptors.length === 0 ? (
                <div className="flex items-center justify-center gap-1.5 py-12 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>正在加载触发方式...</span>
                </div>
              ) : (
                triggerDescriptors.map((desc) => {
                  const isApi = desc.type === 'api_trigger';
                  return (
                    <button
                      key={desc.type}
                      type="button"
                      onClick={() => void handleSelectTriggerType(isApi ? 'api' : 'cron')}
                      className={
                        isApi
                          ? 'group flex w-full items-start gap-3.5 rounded-lg border border-border bg-card p-4 text-left transition-all hover:border-primary hover:bg-primary/5'
                          : 'group flex w-full items-start gap-3.5 rounded-lg border border-border bg-card p-4 text-left transition-all hover:border-amber-500 hover:bg-amber-50/40'
                      }
                    >
                      <div
                        className={
                          isApi
                            ? 'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground'
                            : 'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-600 text-white'
                        }
                      >
                        {isApi ? <Globe className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div
                          className={
                            isApi
                              ? 'text-[13px] font-semibold text-foreground group-hover:text-primary'
                              : 'text-[13px] font-semibold text-foreground group-hover:text-amber-700'
                          }
                        >
                          {desc.label}
                        </div>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                          {desc.description}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>
        )}

        {canvasReady && store.dsl && !pendingTrigger && rightMode === 'config' && selectedNode && (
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
              nodePath={store.selectedNodeId}
              diagnostics={
                isEditing && !pendingTrigger && store.selectedNodeId !== null
                  ? (store.diagnosticsByNode[store.selectedNodeId] ?? [])
                  : []
              }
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
              onFieldBlur={scheduleBlurValidation}
              onClose={handleCloseRightPanel}
              readOnly={!isEditing}
            />
          </aside>
        )}
      </div>

      {canvasReady && store.dsl && (
        <FlowDebugDialog
          open={debugOpen}
          onOpenChange={setDebugOpen}
          trigger={store.dsl.trigger}
          mode="debug"
          running={debugging}
          onConfirm={handleConfirmDebug}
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
