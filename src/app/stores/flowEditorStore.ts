import { create } from 'zustand';
import type {
  DragSource,
  DropTarget,
  FlowDefinition,
  FlowDetailDto,
  FlowNode,
  FlowSettings,
  ValidationDiagnostic,
} from '@/app/shared/types/apicenter';
import {
  canDropNode,
  cloneNodeWithNewIds,
  collectAllNodeIds,
  findNodeById,
  findNodeLocation,
  generateNodeId,
  getSlotSteps,
  isDescendantNode,
} from '@/app/shared/lib/flowUtils';

interface FlowEditorState {
  flowId: string;
  groupId: string;
  dsl: FlowDefinition | null;
  rowVersion: number;
  isPublished: boolean;
  hasDraftVersion: boolean;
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

  loadFlow: (payload: FlowDetailDto) => void;
  initNewFlow: (templateDsl: FlowDefinition, groupId?: string) => void;
  setGroupId: (groupId: string) => void;
  applyTriggerTemplate: (templateDsl: FlowDefinition) => void;
  clearTrigger: () => void;
  selectNode: (nodeId: string | null) => void;
  insertNode: (target: DropTarget, node: FlowNode) => void;
  moveNode: (nodeId: string, target: DropTarget) => void;
  updateNode: (nodeId: string, updater: (node: FlowNode) => void) => void;
  updateSettings: (updater: (settings: FlowSettings) => void) => void;
  deleteNode: (nodeId: string) => void;
  duplicateNode: (nodeId: string) => void;
  copySelectedNode: () => void;
  pasteNode: () => void;
  undo: () => void;
  redo: () => void;
  setZoom: (zoom: number) => void;
  setDraggingSource: (source: DragSource | null) => void;
  setSaving: (saving: boolean) => void;
  setDiagnostics: (diagnostics: ValidationDiagnostic[]) => void;
  markSaved: (newRowVersion: number, diagnostics: ValidationDiagnostic[], savedDsl?: FlowDefinition) => void;
  markPublished: () => void;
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
  dsl: null,
  rowVersion: 1,
  isPublished: false,
  hasDraftVersion: true,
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
      dsl,
      rowVersion: payload.rowVersion,
      isPublished: payload.isPublished,
      hasDraftVersion: payload.hasDraftVersion,
      isDirty: false,
      saving: false,
      triggerSelected: true,
      selectedNodeId: dsl.trigger.id,
      zoom: 1,
      diagnosticsByNode: {},
      past: [],
      future: [],
    });
  },

  initNewFlow: (templateDsl, groupId = '') => {
    set({
      flowId: '',
      groupId,
      dsl: structuredClone(templateDsl),
      rowVersion: 1,
      isPublished: false,
      hasDraftVersion: true,
      isDirty: false,
      saving: false,
      triggerSelected: false,
      selectedNodeId: null,
      zoom: 1,
      diagnosticsByNode: {},
      past: [],
      future: [],
    });
  },

  setGroupId: (groupId) => {
    if (get().groupId === groupId) return;
    set({ groupId, isDirty: true });
  },

  applyTriggerTemplate: (templateDsl) => {
    const { dsl, past, triggerSelected, flowId } = get();
    if (!dsl) return;
    if (triggerSelected && dsl.triggerType === templateDsl.triggerType) return;
    const next = structuredClone(dsl);
    const preservedName = next.trigger.name.trim() || next.name.trim();
    const defaultTriggerName =
      templateDsl.trigger.name.trim() ||
      (templateDsl.triggerType === 'cron' ? '定时触发1' : 'API 请求1');
    const resolvedName = preservedName || defaultTriggerName;
    next.triggerType = templateDsl.triggerType;
    next.trigger = structuredClone(templateDsl.trigger);
    next.name = resolvedName;
    next.trigger.name = resolvedName;
    next.response =
      templateDsl.triggerType === 'api'
        ? next.response ?? structuredClone(templateDsl.response)
        : null;
    set({
      dsl: next,
      triggerSelected: true,
      selectedNodeId: next.trigger.id,
      past: triggerSelected || Boolean(flowId) ? pushPast(past, dsl) : past,
      future: [],
      isDirty: true,
    });
  },

  clearTrigger: () => {
    const { dsl } = get();
    if (!dsl) return;
    set({
      triggerSelected: false,
      selectedNodeId: dsl.trigger.id,
      isDirty: true,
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
    const inserted = structuredClone(node);
    const existingIds = collectAllNodeIds(next);
    if (!inserted.id || existingIds.has(inserted.id)) {
      inserted.id = generateNodeId(inserted.type, existingIds);
    }
    const idx = Math.max(0, Math.min(arr.length, target.index));
    arr.splice(idx, 0, inserted);
    set({
      dsl: next,
      past: pushPast(past, dsl),
      future: [],
      selectedNodeId: inserted.id,
      isDirty: true,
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
    const originalId = target.id;
    updater(target);
    target.id = originalId;
    if (target === next.trigger) {
      next.name = target.name;
    }
    set({
      dsl: next,
      past: pushPast(past, dsl),
      future: [],
      selectedNodeId: target.id,
      isDirty: true,
    });
  },

  updateSettings: (updater) => {
    const { dsl, past } = get();
    if (!dsl) return;
    const next = structuredClone(dsl);
    updater(next.settings);
    set({
      dsl: next,
      past: pushPast(past, dsl),
      future: [],
      isDirty: true,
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
    const [removed] = arr.splice(loc.index, 1);
    const selectionDeleted =
      removed && selectedNodeId ? isDescendantNode(removed, selectedNodeId) : false;
    set({
      dsl: next,
      past: pushPast(past, dsl),
      future: [],
      selectedNodeId: selectionDeleted ? next.trigger.id : selectedNodeId,
      isDirty: true,
    });
  },

  duplicateNode: (nodeId) => {
    const { dsl } = get();
    if (!dsl || nodeId === dsl.trigger.id || nodeId === dsl.response?.id) return;
    const node = findNodeById(dsl.steps, nodeId);
    const loc = findNodeLocation(dsl, nodeId);
    if (!node || !loc) return;
    const siblings = getSlotSteps(dsl, loc.parentNodeId, loc.slot) ?? dsl.steps;
    const fresh = cloneNodeWithNewIds(node, dsl, siblings);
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
    const loc = selectedNodeId ? findNodeLocation(dsl, selectedNodeId) : null;
    const siblings = loc ? (getSlotSteps(dsl, loc.parentNodeId, loc.slot) ?? dsl.steps) : dsl.steps;
    const fresh = cloneNodeWithNewIds(clipboard, dsl, siblings);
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
      triggerSelected: true,
      past: past.slice(0, -1),
      future: [dsl, ...future].slice(0, 50),
      isDirty: true,
    });
  },

  redo: () => {
    const { past, future, dsl } = get();
    if (!dsl || future.length === 0) return;
    const next = future[0];
    set({
      dsl: next,
      triggerSelected: true,
      past: pushPast(past, dsl),
      future: future.slice(1),
      isDirty: true,
    });
  },

  setZoom: (zoom) => set({ zoom: Math.min(2, Math.max(0.25, zoom)) }),
  setDraggingSource: (source) => set({ draggingSource: source }),
  setSaving: (saving) => set({ saving }),
  setDiagnostics: (diagnostics) => set({ diagnosticsByNode: groupDiagnostics(diagnostics) }),
  markSaved: (newRowVersion, diagnostics, savedDsl) =>
    set({
      ...(savedDsl ? { dsl: structuredClone(savedDsl) } : {}),
      rowVersion: newRowVersion,
      isDirty: false,
      saving: false,
      diagnosticsByNode: groupDiagnostics(diagnostics),
    }),
  markPublished: () =>
    set({
      isPublished: true,
      hasDraftVersion: false,
      isDirty: false,
    }),
  activateDraft: (payload) => {
    const dsl = structuredClone(payload.draftDsl);
    set({
      dsl,
      rowVersion: payload.rowVersion,
      hasDraftVersion: payload.hasDraftVersion,
      isDirty: false,
      past: [],
      future: [],
      diagnosticsByNode: {},
    });
  },
}));
