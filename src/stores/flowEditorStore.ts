import { create } from 'zustand';
import type {
  DragSource,
  DropTarget,
  ExecutionDetailDto,
  FlowDefinition,
  FlowDetailDto,
  FlowNode,
  ValidationDiagnostic,
} from '../types/apicenter';
import {
  canDropNode,
  cloneNodeWithNewIds,
  findNodeById,
  findNodeLocation,
  getSlotSteps,
  validateFlowDsl,
} from '../lib/flowUtils';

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
  cronEnabled: boolean;
  hasUnpublishedChanges: boolean;
  isDirty: boolean;
  saving: boolean;

  selectedNodeId: string | null;
  layoutMode: 'vertical' | 'horizontal';
  zoom: number;
  diagnosticsByNode: Record<string, ValidationDiagnostic[]>;

  past: FlowDefinition[];
  future: FlowDefinition[];
  clipboard: FlowNode | null;
  draggingSource: DragSource | null;
  debugOverlay: DebugOverlayState | null;

  loadFlow: (payload: FlowDetailDto) => void;
  selectNode: (nodeId: string | null) => void;
  insertNode: (target: DropTarget, node: FlowNode) => void;
  moveNode: (nodeId: string, target: DropTarget) => void;
  updateNode: (nodeId: string, updater: (node: FlowNode) => void) => void;
  updateDslMeta: (patch: Partial<Pick<FlowDefinition, 'name' | 'description' | 'tags' | 'settings'>>) => void;
  deleteNode: (nodeId: string) => void;
  duplicateNode: (nodeId: string) => void;
  toggleNodeDisabled: (nodeId: string) => void;
  copySelectedNode: () => void;
  pasteNode: () => void;
  undo: () => void;
  redo: () => void;
  setLayoutMode: (mode: 'vertical' | 'horizontal') => void;
  setZoom: (zoom: number) => void;
  setDraggingSource: (source: DragSource | null) => void;
  setDiagnostics: (diagnostics: ValidationDiagnostic[]) => void;
  setDebugOverlay: (overlay: DebugOverlayState | null) => void;
  setSaving: (saving: boolean) => void;
  markSaved: (newRowVersion: number, diagnostics: ValidationDiagnostic[]) => void;
  markPublished: (version: number) => void;
  markWithdrawn: () => void;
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
  cronEnabled: true,
  hasUnpublishedChanges: false,
  isDirty: false,
  saving: false,

  selectedNodeId: null,
  layoutMode: 'vertical',
  zoom: 1,
  diagnosticsByNode: {},

  past: [],
  future: [],
  clipboard: null,
  draggingSource: null,
  debugOverlay: null,

  loadFlow: (payload) => {
    const dsl = structuredClone(payload.draftDsl);
    set({
      flowId: payload.flowId,
      groupId: payload.groupId,
      flowCode: payload.code,
      flowName: payload.name,
      dsl,
      rowVersion: payload.rowVersion,
      latestVersion: payload.latestVersion,
      publishedVersion: payload.publishedVersion,
      isPublished: payload.isPublished,
      cronEnabled: payload.cronEnabled,
      hasUnpublishedChanges: payload.publishedVersion === null || payload.latestVersion > payload.publishedVersion,
      isDirty: false,
      saving: false,
      selectedNodeId: dsl.trigger.id,
      layoutMode: payload.layoutMode || 'vertical',
      zoom: 1,
      diagnosticsByNode: groupDiagnostics(validateFlowDsl(dsl)),
      past: [],
      future: [],
      debugOverlay: null,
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
    set({
      dsl: next,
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

  toggleNodeDisabled: (nodeId) => {
    const { dsl } = get();
    if (!dsl || nodeId === dsl.trigger.id || nodeId === dsl.response?.id) return;
    get().updateNode(nodeId, (n) => {
      n.disabled = !n.disabled;
    });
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
      past: pushPast(past, dsl),
      future: future.slice(1),
      isDirty: true,
      diagnosticsByNode: groupDiagnostics(validateFlowDsl(next)),
    });
  },

  setLayoutMode: (mode) => set({ layoutMode: mode }),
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
      hasUnpublishedChanges: false,
      isDirty: false,
    }),
  markWithdrawn: () =>
    set({
      isPublished: false,
      publishedVersion: null,
    }),
}));
