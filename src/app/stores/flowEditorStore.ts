import { create } from 'zustand';
import type {
  DragSource,
  DropTarget,
  ExecutionDetailDto,
  FlowDefinition,
  FlowDetailDto,
  FlowNode,
  ValidationDiagnostic,
} from '@/app/shared/types/apicenter';
import {
  canDropNode,
  cloneNodeWithNewIds,
  findNodeById,
  findNodeLocation,
  getSlotSteps,
  validateFlowDsl,
} from '@/app/shared/lib/flowUtils';

export interface DebugOverlayState {
  executionId: string;
  detail: ExecutionDetailDto;
  activeIterations: Record<string, number>;
  selectedScopePath: string | null;
}

export interface FlowEditorState {
  flowId: string;
  groupId: string;
  flowCode: string;
  flowName: string;
  dsl: FlowDefinition | null;
  rowVersion: number;
  latestVersion: number;
  publishedVersion: number | null;
  isPublished: boolean;
  hasDraftVersion: boolean;
  cronEnabled: boolean;
  hasUnpublishedChanges: boolean;
  isDirty: boolean;
  saving: boolean;
  triggerSelected: boolean;

  selectedNodeId: string | null;
  zoom: number;
  diagnosticsByNode: Record<string, ValidationDiagnostic[]>;

  past: FlowDefinition[];
  future: FlowDefinition[];
  clipboard: FlowNode | null;
  draggingSource: DragSource | null;
  debugOverlay: DebugOverlayState | null;

  loadFlow: (payload: FlowDetailDto) => void;
  initNewFlow: (groupId?: string) => void;
  selectTriggerType: (triggerType: 'api' | 'cron') => void;
  clearTrigger: () => void;
  selectNode: (nodeId: string | null) => void;
  insertNode: (target: DropTarget, node: FlowNode) => void;
  moveNode: (nodeId: string, target: DropTarget) => void;
  updateNode: (nodeId: string, updater: (node: FlowNode) => void) => void;
  updateDslMeta: (patch: Partial<Pick<FlowDefinition, 'name' | 'description' | 'tags' | 'settings'>>) => void;
  deleteNode: (nodeId: string) => void;
  duplicateNode: (nodeId: string) => void;
  copySelectedNode: () => void;
  pasteNode: () => void;
  undo: () => void;
  redo: () => void;
  setZoom: (zoom: number) => void;
  setDraggingSource: (source: DragSource | null) => void;
  setDiagnostics: (diagnostics: ValidationDiagnostic[]) => void;
  setDebugOverlay: (overlay: DebugOverlayState | null) => void;
  setSaving: (saving: boolean) => void;
  markSaved: (newRowVersion: number, diagnostics: ValidationDiagnostic[]) => void;
  markPublished: (version: number) => void;
  markWithdrawn: () => void;
  activateDraft: (payload: FlowDetailDto) => void;
}

function groupDiagnostics(diags: ValidationDiagnostic[]): Record<string, ValidationDiagnostic[]> {
  const map: Record<string, ValidationDiagnostic[]> = {};
  for (const d of diags) {
    if (!map[d.nodeId]) map[d.nodeId] = [];
    map[d.nodeId].push(d);
  }
  return map;
}

function pushPast(past: FlowDefinition[], prev: FlowDefinition): FlowDefinition[] {
  const next = [...past, prev];
  return next.length > 50 ? next.slice(next.length - 50) : next;
}

export const useFlowEditorStore = create<FlowEditorState>((set, get) => ({
  flowId: '',
  groupId: '',
  flowCode: '',
  flowName: '',
  dsl: null,
  rowVersion: 1,
  latestVersion: 0,
  publishedVersion: null,
  isPublished: false,
  hasDraftVersion: true,
  cronEnabled: true,
  hasUnpublishedChanges: false,
  isDirty: false,
  saving: false,
  triggerSelected: true,

  selectedNodeId: null,
  zoom: 1,
  diagnosticsByNode: {},

  past: [],
  future: [],
  clipboard: null,
  draggingSource: null,
  debugOverlay: null,

  loadFlow: (payload) => {
    const dsl = structuredClone(payload.draftDsl);
    const resolvedName = (payload.name || dsl.name || dsl.trigger.name || '').trim();
    if (resolvedName) {
      dsl.name = resolvedName;
      dsl.trigger.name = resolvedName;
    }
    set({
      flowId: payload.flowId,
      groupId: payload.groupId,
      flowCode: payload.code,
      flowName: dsl.name,
      dsl,
      rowVersion: payload.rowVersion,
      latestVersion: payload.latestVersion,
      publishedVersion: payload.publishedVersion,
      isPublished: payload.isPublished,
      hasDraftVersion: payload.hasDraftVersion,
      cronEnabled: payload.cronEnabled,
      hasUnpublishedChanges: payload.hasDraftVersion,
      isDirty: false,
      saving: false,
      triggerSelected: true,
      selectedNodeId: dsl.trigger.id,
      zoom: 1,
      diagnosticsByNode: groupDiagnostics(validateFlowDsl(dsl)),
      past: [],
      future: [],
      debugOverlay: null,
    });
  },

  initNewFlow: (groupId = '') => {
    const blankDsl: FlowDefinition = {
      schemaVersion: '2.0',
      flowCode: '',
      name: '',
      triggerType: 'api',
      tags: [],
      description: '',
      settings: {
        timeoutMs: 30000,
        traceMode: 'all',
        traceSampleRate: 1,
        slowThresholdMs: 3000,
        maxNestingDepth: 16,
        maxNodeCount: 200,
        maxExecutedSteps: 2000,
      },
      trigger: {
        id: 'trigger_1',
        name: '',
        type: 'api_trigger',
        config: {
          method: 'POST',
          path: '/v1/new_api',
          parameters: [],
          body: {
            mode: 'raw',
            contentType: 'application/json',
            schema: { type: 'object', properties: {} },
          },
          auth: { type: 'none' },
        },
      },
      steps: [],
      response: null,
    };
    set({
      flowId: '',
      groupId,
      flowCode: '',
      flowName: '',
      dsl: blankDsl,
      rowVersion: 1,
      latestVersion: 0,
      publishedVersion: null,
      isPublished: false,
      hasDraftVersion: true,
      cronEnabled: false,
      hasUnpublishedChanges: true,
      isDirty: false,
      saving: false,
      triggerSelected: false,
      selectedNodeId: null,
      zoom: 1,
      diagnosticsByNode: {},
      past: [],
      future: [],
      debugOverlay: null,
    });
  },

  selectTriggerType: (triggerType) => {
    const { dsl, past, triggerSelected, flowId } = get();
    if (!dsl) return;
    if (triggerSelected && dsl.triggerType === triggerType) return;
    const next = structuredClone(dsl);
    next.triggerType = triggerType;
    const preservedName = next.trigger.name || next.name;
    if (triggerType === 'api') {
      next.trigger = {
        id: 'api_trigger_1',
        name: preservedName,
        type: 'api_trigger',
        config: {
          method: 'POST',
          path: '/v1/new_api',
          parameters: [],
          body: {
            mode: 'raw',
            contentType: 'application/json',
            schema: { type: 'object', properties: {} },
          },
          auth: { type: 'none' },
        },
      };
      next.response = next.response ?? {
        id: 'api_response_1',
        name: '返回数据',
        type: 'api_response',
        config: {
          statusCode: { sourceType: 'const', value: 200 },
          contentType: 'application/json',
          bodyMode: 'json',
          headers: {},
          body: {
            sourceType: 'object',
            properties: {
              ok: { sourceType: 'const', value: true },
            },
          },
        },
      };
    } else {
      next.trigger = {
        id: 'cron_trigger_1',
        name: preservedName,
        type: 'cron_trigger',
        config: {
          cronExpression: '*/15 * * * *',
          timeZone: 'Asia/Shanghai',
          enabled: true,
          concurrencyPolicy: 'skip',
          maxQueueSize: 3,
          maxConcurrency: 1,
          misfirePolicy: 'ignore',
          misfireGraceSeconds: 60,
        },
      };
      next.response = null;
    }
    set({
      dsl: next,
      triggerSelected: true,
      cronEnabled: triggerType === 'cron',
      selectedNodeId: next.trigger.id,
      past: triggerSelected || Boolean(flowId) ? pushPast(past, dsl) : past,
      future: [],
      isDirty: true,
      hasUnpublishedChanges: true,
      diagnosticsByNode: groupDiagnostics(validateFlowDsl(next)),
    });
  },

  clearTrigger: () => {
    const { dsl } = get();
    if (!dsl) return;
    set({
      triggerSelected: false,
      selectedNodeId: dsl.trigger.id,
      isDirty: true,
      hasUnpublishedChanges: true,
      diagnosticsByNode: {},
    });
  },

  selectNode: (nodeId) => set({ selectedNodeId: nodeId }),

  insertNode: (target, node) => {
    const { dsl, past } = get();
    if (!dsl) return;
    const check = canDropNode(dsl, { kind: 'palette', nodeType: node.type }, target);
    if (!check.allowed) return;
    const next = structuredClone(dsl);
    const arr = getSlotSteps(next, target.parentNodeId, target.slot);
    if (!arr) return;
    const idx = Math.max(0, Math.min(arr.length, target.index));
    arr.splice(idx, 0, node);
    set({
      dsl: next,
      past: pushPast(past, dsl),
      future: [],
      selectedNodeId: node.id,
      isDirty: true,
      hasUnpublishedChanges: true,
      diagnosticsByNode: groupDiagnostics(validateFlowDsl(next)),
    });
  },

  moveNode: (nodeId, target) => {
    const { dsl, past } = get();
    if (!dsl) return;
    const check = canDropNode(dsl, { kind: 'canvas', nodeId }, target);
    if (!check.allowed) return;
    const next = structuredClone(dsl);
    const oldLoc = findNodeLocation(next, nodeId);
    if (!oldLoc) return;
    const oldArr = getSlotSteps(next, oldLoc.parentNodeId, oldLoc.slot);
    if (!oldArr) return;
    const [moving] = oldArr.splice(oldLoc.index, 1);
    const newArr = getSlotSteps(next, target.parentNodeId, target.slot);
    if (!newArr || !moving) return;
    let insertIdx = target.index;
    if (oldLoc.parentNodeId === target.parentNodeId && oldLoc.slot === target.slot && oldLoc.index < insertIdx) {
      insertIdx -= 1;
    }
    newArr.splice(Math.max(0, Math.min(newArr.length, insertIdx)), 0, moving);
    set({
      dsl: next,
      past: pushPast(past, dsl),
      future: [],
      selectedNodeId: moving.id,
      isDirty: true,
      hasUnpublishedChanges: true,
      diagnosticsByNode: groupDiagnostics(validateFlowDsl(next)),
    });
  },

  updateNode: (nodeId, updater) => {
    const { dsl, past } = get();
    if (!dsl) return;
    const next = structuredClone(dsl);
    let target: FlowNode | null = null;
    if (next.trigger.id === nodeId) target = next.trigger;
    else if (next.response?.id === nodeId) target = next.response;
    else target = findNodeById(next.steps, nodeId);
    if (!target) return;
    updater(target);
    if (next.trigger.id === nodeId) {
      next.name = target.name;
    }
    set({
      dsl: next,
      flowName: next.name,
      past: pushPast(past, dsl),
      future: [],
      selectedNodeId: target.id,
      isDirty: true,
      hasUnpublishedChanges: true,
      diagnosticsByNode: groupDiagnostics(validateFlowDsl(next)),
    });
  },

  updateDslMeta: (patch) => {
    const { dsl, past } = get();
    if (!dsl) return;
    const next = structuredClone(dsl);
    Object.assign(next, patch);
    set({
      dsl: next,
      flowName: next.name,
      past: pushPast(past, dsl),
      future: [],
      isDirty: true,
      hasUnpublishedChanges: true,
      diagnosticsByNode: groupDiagnostics(validateFlowDsl(next)),
    });
  },

  deleteNode: (nodeId) => {
    const { dsl, past, selectedNodeId } = get();
    if (!dsl) return;
    if (nodeId === dsl.trigger.id || nodeId === dsl.response?.id) return;
    const next = structuredClone(dsl);
    const loc = findNodeLocation(next, nodeId);
    if (!loc) return;
    const arr = getSlotSteps(next, loc.parentNodeId, loc.slot);
    if (!arr) return;
    arr.splice(loc.index, 1);
    set({
      dsl: next,
      past: pushPast(past, dsl),
      future: [],
      selectedNodeId: selectedNodeId === nodeId ? next.trigger.id : selectedNodeId,
      isDirty: true,
      hasUnpublishedChanges: true,
      diagnosticsByNode: groupDiagnostics(validateFlowDsl(next)),
    });
  },

  duplicateNode: (nodeId) => {
    const { dsl } = get();
    if (!dsl || nodeId === dsl.trigger.id || nodeId === dsl.response?.id) return;
    const node = findNodeById(dsl.steps, nodeId);
    const loc = findNodeLocation(dsl, nodeId);
    if (!node || !loc) return;
    const fresh = cloneNodeWithNewIds(node, dsl);
    fresh.name = `${node.name} 副本`;
    get().insertNode({ parentNodeId: loc.parentNodeId, slot: loc.slot, index: loc.index + 1 }, fresh);
  },

  copySelectedNode: () => {
    const { dsl, selectedNodeId } = get();
    if (!dsl || !selectedNodeId) return;
    const node = findNodeById(dsl.steps, selectedNodeId);
    if (node) set({ clipboard: structuredClone(node) });
  },

  pasteNode: () => {
    const { dsl, clipboard, selectedNodeId } = get();
    if (!dsl || !clipboard) return;
    const fresh = cloneNodeWithNewIds(clipboard, dsl);
    const loc = selectedNodeId ? findNodeLocation(dsl, selectedNodeId) : null;
    if (loc) {
      get().insertNode({ parentNodeId: loc.parentNodeId, slot: loc.slot, index: loc.index + 1 }, fresh);
    } else {
      get().insertNode({ parentNodeId: 'root', slot: 'root', index: dsl.steps.length }, fresh);
    }
  },

  undo: () => {
    const { past, future, dsl } = get();
    if (!dsl || past.length === 0) return;
    const prev = past[past.length - 1];
    set({
      dsl: prev,
      flowName: prev.name,
      triggerSelected: true,
      past: past.slice(0, -1),
      future: [dsl, ...future].slice(0, 50),
      isDirty: true,
      diagnosticsByNode: groupDiagnostics(validateFlowDsl(prev)),
    });
  },

  redo: () => {
    const { past, future, dsl } = get();
    if (!dsl || future.length === 0) return;
    const next = future[0];
    set({
      dsl: next,
      flowName: next.name,
      triggerSelected: true,
      past: pushPast(past, dsl),
      future: future.slice(1),
      isDirty: true,
      diagnosticsByNode: groupDiagnostics(validateFlowDsl(next)),
    });
  },

  setZoom: (zoom) => set({ zoom: Math.min(2, Math.max(0.25, zoom)) }),
  setDraggingSource: (source) => set({ draggingSource: source }),
  setDiagnostics: (diagnostics) => set({ diagnosticsByNode: groupDiagnostics(diagnostics) }),
  setDebugOverlay: (overlay) => set({ debugOverlay: overlay }),
  setSaving: (saving) => set({ saving }),
  markSaved: (newRowVersion, diagnostics) =>
    set({
      rowVersion: newRowVersion,
      isDirty: false,
      saving: false,
      diagnosticsByNode: groupDiagnostics(diagnostics),
    }),
  markPublished: (version) =>
    set({
      latestVersion: Math.max(get().latestVersion, version),
      publishedVersion: version,
      isPublished: true,
      hasDraftVersion: false,
      hasUnpublishedChanges: false,
      isDirty: false,
    }),
  markWithdrawn: () =>
    set({
      isPublished: false,
      publishedVersion: null,
      hasDraftVersion: true,
    }),
  activateDraft: (payload) => {
    const dsl = structuredClone(payload.draftDsl);
    set({
      dsl,
      rowVersion: payload.rowVersion,
      hasDraftVersion: payload.hasDraftVersion,
      hasUnpublishedChanges: payload.hasDraftVersion,
      isDirty: false,
      past: [],
      future: [],
      diagnosticsByNode: groupDiagnostics(validateFlowDsl(dsl)),
    });
  },
}));
