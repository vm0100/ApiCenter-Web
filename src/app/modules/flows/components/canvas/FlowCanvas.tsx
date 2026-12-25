import { useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  GripVertical,
  Plus,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { ConnectorIconBadge } from '@/app/shared/components/ConnectorIconBadge';
import type {
  ConnectionDto,
  ConnectorDescriptor,
  DragSource,
  DropTarget,
  ExecutionNodeRecordDto,
  FlowDefinition,
  FlowNode,
  FlowNodeType,
  ProjectedNodeState,
  ValidationDiagnostic,
} from '@/app/shared/types/apicenter';
import {
  ANCHORED_TYPES,
  canDropNode,
  extractLoopIterationCounts,
} from '@/app/shared/lib/flowUtils';
import { formatCanvasNodeMeta, getNodeVisual, isTerminalNodeType } from './nodeVisuals';

interface FlowCanvasProps {
  dsl: FlowDefinition;
  selectedNodeId: string | null;
  zoom: number;
  readOnly?: boolean;
  pendingTrigger?: boolean;
  diagnosticsByNode?: Record<string, ValidationDiagnostic[]>;
  draggingSource?: DragSource | null;
  activeInsertTarget?: DropTarget | null;
  projectedStates?: Map<string, ProjectedNodeState>;
  replayNodes?: ExecutionNodeRecordDto[];
  activeIterations?: Record<string, number>;
  connections?: ConnectionDto[];
  connectorDescriptors?: ConnectorDescriptor[];
  onSelectNode: (nodeId: string) => void;
  onActivateInsertTarget?: (target: DropTarget | null) => void;
  onInsertNode?: (target: DropTarget, nodeType: FlowNodeType) => void;
  onInsertConnection?: (target: DropTarget, connectionCode: string) => void;
  onMoveNode?: (nodeId: string, target: DropTarget) => void;
  onDeleteNode?: (nodeId: string) => void;
  onDuplicateNode?: (nodeId: string) => void;
  onSetDraggingSource?: (source: DragSource | null) => void;
  onChangeLoopIteration?: (loopNodeId: string, iterIndex: number) => void;
  onZoomChange?: (nextZoom: number) => void;
}

function targetKey(t: DropTarget) {
  return `${t.parentNodeId}::${t.slot}::${t.index}`;
}

interface NodeDropContext {
  beforeTarget?: DropTarget;
  afterTarget?: DropTarget;
  insideTarget?: DropTarget;
}

const NO_OP_REASON = '目标位置未变化';
const AUTO_SCROLL_EDGE_PX = 64;
const AUTO_SCROLL_MAX_STEP_PX = 18;

export function FlowCanvas({
  dsl,
  selectedNodeId,
  zoom,
  readOnly = false,
  pendingTrigger = false,
  diagnosticsByNode = {},
  draggingSource = null,
  activeInsertTarget = null,
  projectedStates,
  replayNodes = [],
  activeIterations = {},
  connections = [],
  connectorDescriptors = [],
  onSelectNode,
  onActivateInsertTarget,
  onInsertNode,
  onInsertConnection,
  onMoveNode,
  onDeleteNode,
  onDuplicateNode,
  onSetDraggingSource,
  onChangeLoopIteration,
  onZoomChange,
}: FlowCanvasProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [panning, setPanning] = useState(false);
  const [collapsedPaths, setCollapsedPaths] = useState<Set<string>>(() => new Set());
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const panStartRef = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(null);

  const toggleCollapse = (nodePath: string) => {
    setCollapsedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(nodePath)) next.delete(nodePath);
      else next.add(nodePath);
      return next;
    });
  };

  const activeKey = activeInsertTarget ? targetKey(activeInsertTarget) : null;

  const connectionMap = useMemo(() => {
    const map = new Map<string, ConnectionDto>();
    for (const c of connections) {
      map.set(c.code, c);
    }
    return map;
  }, [connections]);

  const connectorDescriptorMap = useMemo(() => {
    const map = new Map<string, ConnectorDescriptor>();
    for (const d of connectorDescriptors) {
      map.set(d.providerCode, d);
    }
    return map;
  }, [connectorDescriptors]);

  const resetDragState = () => {
    setHoveredKey(null);
    onSetDraggingSource?.(null);
  };

  useEffect(() => {
    if (!draggingSource) return;
    const handleWindowDragEnd = () => {
      setHoveredKey(null);
      onSetDraggingSource?.(null);
    };
    window.addEventListener('dragend', handleWindowDragEnd);
    window.addEventListener('drop', handleWindowDragEnd);
    return () => {
      window.removeEventListener('dragend', handleWindowDragEnd);
      window.removeEventListener('drop', handleWindowDragEnd);
    };
  }, [draggingSource, onSetDraggingSource]);

  const resolveDropEffect = (allowed: boolean): DataTransfer['dropEffect'] => {
    if (!allowed) return 'none';
    return draggingSource?.kind === 'canvas' ? 'move' : 'copy';
  };

  const handleCanvasDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!draggingSource || !scrollContainerRef.current) return;
    const container = scrollContainerRef.current;
    const rect = container.getBoundingClientRect();

    if (e.clientY - rect.top < AUTO_SCROLL_EDGE_PX) {
      const ratio = (AUTO_SCROLL_EDGE_PX - (e.clientY - rect.top)) / AUTO_SCROLL_EDGE_PX;
      container.scrollTop -= Math.ceil(ratio * AUTO_SCROLL_MAX_STEP_PX);
    } else if (rect.bottom - e.clientY < AUTO_SCROLL_EDGE_PX) {
      const ratio = (AUTO_SCROLL_EDGE_PX - (rect.bottom - e.clientY)) / AUTO_SCROLL_EDGE_PX;
      container.scrollTop += Math.ceil(ratio * AUTO_SCROLL_MAX_STEP_PX);
    }

    if (e.clientX - rect.left < AUTO_SCROLL_EDGE_PX) {
      const ratio = (AUTO_SCROLL_EDGE_PX - (e.clientX - rect.left)) / AUTO_SCROLL_EDGE_PX;
      container.scrollLeft -= Math.ceil(ratio * AUTO_SCROLL_MAX_STEP_PX);
    } else if (rect.right - e.clientX < AUTO_SCROLL_EDGE_PX) {
      const ratio = (AUTO_SCROLL_EDGE_PX - (rect.right - e.clientX)) / AUTO_SCROLL_EDGE_PX;
      container.scrollLeft += Math.ceil(ratio * AUTO_SCROLL_MAX_STEP_PX);
    }
  };

  const handleMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const targetEl = e.target as HTMLElement;
    if (targetEl.closest('[data-canvas-interactive]')) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    panStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: container.scrollLeft,
      scrollTop: container.scrollTop,
    };
    setPanning(true);
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!panStartRef.current || !scrollContainerRef.current) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    scrollContainerRef.current.scrollLeft = panStartRef.current.scrollLeft - dx;
    scrollContainerRef.current.scrollTop = panStartRef.current.scrollTop - dy;
  };

  const stopPanning = () => {
    panStartRef.current = null;
    setPanning(false);
  };

  const handleDropOnZone = (e: DragEvent, target: DropTarget) => {
    e.preventDefault();
    e.stopPropagation();
    setHoveredKey(null);
    if (readOnly) return;

    const connectionCode = e.dataTransfer.getData('application/apicenter-connection');
    const paletteType = e.dataTransfer.getData('application/apicenter-palette') as FlowNodeType | '';
    const canvasNodeId = e.dataTransfer.getData('application/apicenter-node');

    if (connectionCode && onInsertConnection) {
      const check = canDropNode(dsl, { kind: 'palette', nodeType: 'connector_invoke' }, target);
      if (check.allowed) {
        onInsertConnection(target, connectionCode);
      }
    } else if (paletteType && onInsertNode) {
      const check = canDropNode(dsl, { kind: 'palette', nodeType: paletteType }, target);
      if (check.allowed) {
        onInsertNode(target, paletteType);
      }
    } else if (canvasNodeId && onMoveNode) {
      const check = canDropNode(dsl, { kind: 'canvas', nodeId: canvasNodeId }, target);
      if (check.allowed) {
        onMoveNode(canvasNodeId, target);
      }
    }
    resetDragState();
  };

  const handleCardDragOver = (e: DragEvent<HTMLDivElement>, resolvedTarget: DropTarget | null) => {
    if (readOnly || !draggingSource || !resolvedTarget) return;
    e.preventDefault();
    e.stopPropagation();
    handleCanvasDragOver(e);
    const validation = canDropNode(dsl, draggingSource, resolvedTarget);
    e.dataTransfer.dropEffect = resolveDropEffect(validation.allowed);
    const key = targetKey(resolvedTarget);
    if (hoveredKey !== key) setHoveredKey(key);
  };

  const handleCardDrop = (e: DragEvent<HTMLDivElement>, resolvedTarget: DropTarget | null) => {
    if (readOnly || !draggingSource || !resolvedTarget) return;
    handleDropOnZone(e, resolvedTarget);
  };

  const renderDropConnector = (target: DropTarget, compact = false, isEmptySlot = false) => {
    const key = targetKey(target);
    const isHovered = hoveredKey === key;
    const isActive = activeKey === key;
    const validation = draggingSource ? canDropNode(dsl, draggingSource, target) : { allowed: true };
    const isNoOp = !validation.allowed && validation.reason === NO_OP_REASON;
    const dropHintText = draggingSource?.kind === 'canvas' ? '松开以移至此处' : '松开以插入此处';

    if (readOnly) {
      return (
        <div key={`conn-${key}`} className="flex h-6 items-center justify-center">
          <div className="h-full w-px bg-slate-300" />
        </div>
      );
    }

    return (
      <div
        key={`drop-${key}`}
        data-canvas-interactive
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          handleCanvasDragOver(e);
          e.dataTransfer.dropEffect = resolveDropEffect(validation.allowed);
          if (hoveredKey !== key) setHoveredKey(key);
        }}
        onDragLeave={(e) => {
          e.stopPropagation();
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          if (hoveredKey === key) setHoveredKey(null);
        }}
        onDrop={(e) => handleDropOnZone(e, target)}
        className={`relative flex items-center justify-center transition-all ${
          isActive
            ? 'my-1.5 min-h-14 w-64'
            : isEmptySlot && draggingSource && validation.allowed
              ? 'my-1 min-h-14 w-full'
              : compact
                ? 'my-0.5 min-h-7 w-full'
                : 'min-h-10 w-64'
        }`}
      >
        <div
          className={`pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 ${
            isHovered && draggingSource && validation.allowed ? 'bg-primary/60' : 'bg-border'
          }`}
        />

        {isHovered && draggingSource && !isNoOp ? (
          validation.allowed ? (
            <div className="relative z-20 flex w-full items-center justify-center">
              <div className="pointer-events-none absolute inset-x-2 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-primary">
                <span className="absolute -left-1 -top-[3px] h-2 w-2 rounded-full bg-primary" />
                <span className="absolute -right-1 -top-[3px] h-2 w-2 rounded-full bg-primary" />
              </div>
              <div className="relative rounded-lg border border-primary/60 bg-card px-3 py-1 text-[11px] font-medium text-primary shadow-xs">
                {dropHintText}
              </div>
            </div>
          ) : (
            <div className="relative z-20 rounded-lg border border-destructive/50 bg-card px-3 py-1.5 text-[11px] font-medium text-destructive shadow-xs">
              {validation.reason}
            </div>
          )
        ) : isEmptySlot && draggingSource && validation.allowed ? (
          <div className="relative z-10 flex w-full items-center justify-center rounded-lg border border-dashed border-primary/50 bg-primary/5 px-3 py-2.5 text-[11px] font-medium text-primary/80">
            拖到此处放入
          </div>
        ) : isActive ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative z-20 flex w-56 items-center justify-between gap-2 rounded-xl border border-dashed border-primary/45 bg-card px-3 py-2 text-xs text-foreground shadow-sm"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Plus className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 leading-tight">
                <div className="truncate font-medium text-foreground">待替换插入位</div>
                <div className="truncate text-[10.5px] text-muted-foreground">请在右侧节点库选择</div>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onActivateInsertTarget?.(null);
              }}
              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              title="取消插入 (Esc)"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : draggingSource && validation.allowed ? (
          <div className="relative z-10 flex w-44 items-center justify-center rounded-md border border-dashed border-primary/40 bg-primary/5 py-1 text-[10px] font-medium text-primary/80">
            可移至此处
          </div>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onActivateInsertTarget?.(target);
            }}
            className="relative z-10 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-all hover:scale-110 hover:border-primary hover:bg-primary hover:text-primary-foreground"
            title="点击激活此位置并在右侧节点库选择节点"
          >
            <Plus className="h-3 w-3" />
          </button>
        )}
      </div>
    );
  };

  const getNodeMeta = (node: FlowNode): string => {
    if (
      node.type === 'connector_invoke' ||
      node.type === 'db_transaction' ||
      node.type === 'redis_lock'
    ) {
      const conn = connectionMap.get(node.config.connectionCode);
      return formatCanvasNodeMeta(node, conn?.name);
    }
    return formatCanvasNodeMeta(node);
  };

  const resolveCardDropTarget = (
    e: DragEvent<HTMLDivElement>,
    dropContext?: NodeDropContext,
  ): DropTarget | null => {
    if (readOnly || !draggingSource || !dropContext) return null;
    const bottomTarget = dropContext.insideTarget ?? dropContext.afterTarget ?? null;
    if (!dropContext.beforeTarget) return bottomTarget;
    if (!bottomTarget) return dropContext.beforeTarget;
    const rect = e.currentTarget.getBoundingClientRect();
    const isTopHalf = e.clientY < rect.top + rect.height / 2;
    return isTopHalf ? dropContext.beforeTarget : bottomTarget;
  };

  const buildInteractiveProps = (
    nodePath: string,
    isAnchored: boolean,
    dropContext?: NodeDropContext,
  ) => ({
    'data-canvas-interactive': true,
    'data-node-id': nodePath,
    draggable: !readOnly && !isAnchored,
    onDragStart: (e: DragEvent<HTMLDivElement>) => {
      if (readOnly || isAnchored) return;
      if ((e.target as HTMLElement).closest('button')) {
        e.preventDefault();
        return;
      }
      e.stopPropagation();
      e.dataTransfer.setData('application/apicenter-node', nodePath);
      e.dataTransfer.setData('text/plain', nodePath);
      e.dataTransfer.effectAllowed = 'move';
      if (activeInsertTarget) onActivateInsertTarget?.(null);
      onSetDraggingSource?.({ kind: 'canvas', nodeId: nodePath });
    },
    onDragEnd: () => resetDragState(),
    onDragOver: (e: DragEvent<HTMLDivElement>) =>
      handleCardDragOver(e, resolveCardDropTarget(e, dropContext)),
    onDragLeave: (e: DragEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    },
    onDrop: (e: DragEvent<HTMLDivElement>) =>
      handleCardDrop(e, resolveCardDropTarget(e, dropContext)),
    onClick: (e: MouseEvent<HTMLDivElement>) => {
      e.stopPropagation();
      onSelectNode(nodePath);
    },
  });

  const renderDiagnosticsIndicator = (
    proj: ProjectedNodeState | undefined,
    hasErr: boolean,
    hasWarn: boolean,
    diags: ValidationDiagnostic[],
    onDark = false,
  ) => {
    if (proj || (!hasErr && !hasWarn)) return null;
    const title = diags.map((d) => d.message).join('; ');
    return (
      <span
        className={`shrink-0 ${
          onDark ? 'flex h-5 w-5 items-center justify-center rounded-full bg-white shadow-2xs' : ''
        } ${hasErr ? 'text-rose-500' : 'text-amber-500'}`}
        title={title}
      >
        {hasErr ? <AlertCircle className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
      </span>
    );
  };

  const renderReplayBadge = (proj: ProjectedNodeState | undefined, onDark = false) => {
    if (!proj) return null;
    const pillCls = onDark ? 'rounded-full bg-white px-1.5 py-0.5 shadow-2xs' : '';
    return (
      <div className={`flex shrink-0 items-center text-[10px] tabular-nums ${pillCls}`}>
        {proj.status === 'succeeded' && (
          <span className="inline-flex items-center gap-0.5 font-medium text-emerald-600">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {proj.durationMs ?? 0}ms
          </span>
        )}
        {proj.status === 'failed' && (
          <span className="inline-flex items-center gap-0.5 font-semibold text-rose-600">
            <XCircle className="h-3.5 w-3.5" />
            失败
          </span>
        )}
        {proj.status === 'degraded' && (
          <span className="inline-flex items-center gap-0.5 font-medium text-amber-600">
            <AlertTriangle className="h-3.5 w-3.5" />
            降级
          </span>
        )}
        {proj.status === 'skipped' && <span className="text-slate-400">未执行</span>}
      </div>
    );
  };

  const renderQuickActions = (nodePath: string, isAnchored: boolean, inlineOnDark = false) => {
    if (readOnly || isAnchored || (!onDuplicateNode && !onDeleteNode)) return null;
    if (inlineOnDark) {
      return (
        <div className="hidden items-center gap-0.5 rounded-md bg-white/15 p-0.5 group-hover/hdr:flex">
          {onDuplicateNode && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDuplicateNode(nodePath);
              }}
              className="rounded p-1 text-white/90 hover:bg-white/25 hover:text-white"
              title="复制节点"
            >
              <Copy className="h-3 w-3" />
            </button>
          )}
          {onDeleteNode && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteNode(nodePath);
              }}
              className="rounded p-1 text-white/90 hover:bg-rose-600/80 hover:text-white"
              title="删除节点"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>
      );
    }
    return (
      <div className="absolute -top-3 -right-1.5 hidden items-center gap-0.5 rounded-md border border-border bg-card px-0.5 py-0.5 shadow-xs group-hover:flex">
        {onDuplicateNode && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDuplicateNode(nodePath);
            }}
            className="rounded p-1 text-muted-foreground hover:bg-primary/10 hover:text-primary"
            title="复制节点"
          >
            <Copy className="h-3 w-3" />
          </button>
        )}
        {onDeleteNode && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteNode(nodePath);
            }}
            className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            title="删除节点"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        )}
      </div>
    );
  };

  const getContainerOuterClass = (nodePath: string, baseShell: string) => {
    const isSelected = selectedNodeId === nodePath;
    const isBeingDragged = draggingSource?.kind === 'canvas' && draggingSource.nodeId === nodePath;
    const proj = projectedStates?.get(nodePath);

    let stateCls = '';
    if (proj?.status === 'succeeded') stateCls = 'ring-1 ring-emerald-300';
    else if (proj?.status === 'failed') stateCls = 'ring-2 ring-rose-300';
    else if (proj?.status === 'degraded') stateCls = 'ring-1 ring-amber-300';
    else if (proj?.status === 'skipped') stateCls = 'border-dashed opacity-55';
    else if (proj?.status === 'cancelled') stateCls = 'striped-disabled opacity-70';
    else if (isSelected) stateCls = 'ring-2 ring-primary/35 border-primary';

    return `${baseShell} ${isBeingDragged ? 'opacity-45' : ''} ${stateCls} transition-all`;
  };

  const renderContainerHeader = (
    node: FlowNode,
    nodePath: string,
    dropContext: NodeDropContext | undefined,
    isCollapsed: boolean,
  ) => {
    const isAnchored = ANCHORED_TYPES.has(node.type);
    const visual = getNodeVisual(node.type);
    const { Icon } = visual;
    const diags = diagnosticsByNode[nodePath] ?? [];
    const hasErr = diags.some((d) => d.severity === 'error');
    const hasWarn = !hasErr && diags.length > 0;
    const proj = projectedStates?.get(nodePath);
    const meta = getNodeMeta(node);

    return (
      <div
        {...buildInteractiveProps(nodePath, isAnchored, dropContext)}
        className={`group/hdr relative flex w-full items-center gap-2 px-3 py-2 text-white ${
          visual.headerBg ?? visual.bg
        } ${!readOnly && !isAnchored ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}`}
      >
        {!readOnly && !isAnchored && (
          <div
            data-drag-handle
            className="-ml-0.5 shrink-0 cursor-grab text-white/70 opacity-60 transition-opacity group-hover/hdr:opacity-100"
            title="拖动挪动位置"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </div>
        )}

        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/20">
          <Icon className="h-3.5 w-3.5" />
        </div>

        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="truncate text-[12.5px] font-semibold">
            {node.name.trim() || '未命名步骤'}
          </span>
          <span className="shrink-0 rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-medium leading-none">
            {visual.typeLabel}
          </span>
          {meta && (
            <span className="truncate font-mono text-[11px] text-white/85">· {meta}</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {renderDiagnosticsIndicator(proj, hasErr, hasWarn, diags, true)}
          {renderReplayBadge(proj, true)}
          {renderQuickActions(nodePath, isAnchored, true)}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleCollapse(nodePath);
            }}
            className="rounded p-1 text-white/85 transition-colors hover:bg-white/20 hover:text-white"
            title={isCollapsed ? '展开内部步骤' : '折叠内部步骤'}
          >
            {isCollapsed ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>
    );
  };

  const renderContainerFooter = (
    nodeName: string,
    text: string,
    toneClass: string,
    textOverrideClass?: string,
  ) => (
    <div className={`flex items-center justify-between gap-3 border-t px-3.5 py-1.5 text-[11px] ${toneClass}`}>
      <span className={textOverrideClass ?? ''}>{text}</span>
      <span className="shrink-0 font-mono opacity-75">end {nodeName}</span>
    </div>
  );

  const renderNodeCard = (node: FlowNode, nodePath: string, dropContext?: NodeDropContext) => {
    const isSelected = selectedNodeId === nodePath;
    const isAnchored = ANCHORED_TYPES.has(node.type);
    const isBeingDragged = draggingSource?.kind === 'canvas' && draggingSource.nodeId === nodePath;
    const visual = getNodeVisual(node.type);
    const { Icon, softBg } = visual;
    const diags = diagnosticsByNode[nodePath] ?? [];
    const hasErr = diags.some((d) => d.severity === 'error');
    const hasWarn = !hasErr && diags.length > 0;
    const proj = projectedStates?.get(nodePath);
    const meta = getNodeMeta(node);
    const displayName =
      node.name.trim() ||
      (node.type === 'api_trigger' || node.type === 'cron_trigger' ? '未命名编排' : '未命名步骤');

    let replayBorder = '';
    if (proj) {
      if (proj.status === 'succeeded') replayBorder = 'ring-2 ring-emerald-300 border-emerald-400';
      else if (proj.status === 'failed') replayBorder = 'ring-2 ring-rose-300 border-rose-400';
      else if (proj.status === 'degraded') replayBorder = 'ring-2 ring-amber-300 border-amber-400';
      else if (proj.status === 'skipped') replayBorder = 'border-dashed opacity-55';
      else if (proj.status === 'cancelled') replayBorder = 'striped-disabled opacity-70';
    }

    const interactiveProps = buildInteractiveProps(nodePath, isAnchored, dropContext);

    if (visual.family === 'trigger') {
      return (
        <div
          {...interactiveProps}
          className={`group relative flex w-72 cursor-pointer items-center gap-3 rounded-2xl border border-blue-400/50 px-4 py-2.5 text-white shadow-sm transition-all ${
            visual.headerBg ?? visual.bg
          } ${isBeingDragged ? 'opacity-45' : ''} ${
            replayBorder || (isSelected ? 'ring-2 ring-primary ring-offset-2' : 'hover:shadow-md')
          }`}
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/20">
            <Icon className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[13px] font-semibold">
                {displayName} · {visual.typeLabel}
              </span>
              <span className="shrink-0 rounded bg-white/20 px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none">
                START
              </span>
            </div>
            {meta && <div className="mt-0.5 truncate font-mono text-[11px] text-white/85">{meta}</div>}
          </div>
          {renderDiagnosticsIndicator(proj, hasErr, hasWarn, diags, true)}
          {renderReplayBadge(proj, true)}
        </div>
      );
    }

    if (visual.family === 'terminal' && visual.terminalStyle) {
      const { capsule, iconBg, barColor } = visual.terminalStyle;
      return (
        <div className="flex flex-col items-center">
          <div
            {...interactiveProps}
            className={`group relative flex w-64 items-center gap-2 rounded-full border-[1.5px] px-3.5 py-2 transition-all ${capsule} ${
              !readOnly && !isAnchored ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
            } ${isBeingDragged ? 'border-dashed opacity-45' : ''} ${
              replayBorder || (isSelected ? 'ring-2 ring-primary/35 ring-offset-1 shadow-xs' : 'hover:shadow-xs')
            }`}
          >
            {!readOnly && !isAnchored && (
              <div
                data-drag-handle
                className="-ml-1 shrink-0 cursor-grab opacity-45 transition-opacity group-hover:opacity-100"
                title="拖动挪动位置"
              >
                <GripVertical className="h-3.5 w-3.5" />
              </div>
            )}
            <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white ${iconBg}`}>
              <Icon className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <span className="truncate text-[12.5px] font-semibold">{displayName}</span>
                <span className="shrink-0 text-[10px] font-medium opacity-75">{visual.typeLabel}</span>
              </div>
              {meta && <div className="truncate font-mono text-[11px] opacity-85">{meta}</div>}
            </div>
            {renderDiagnosticsIndicator(proj, hasErr, hasWarn, diags)}
            {renderReplayBadge(proj)}
            {renderQuickActions(nodePath, isAnchored)}
          </div>
          <div className="mt-1 flex flex-col items-center">
            <div className={`h-2.5 w-px ${barColor}`} />
            <div className={`h-[3px] w-5 rounded-full ${barColor}`} />
          </div>
        </div>
      );
    }

    const boundConn =
      node.type === 'connector_invoke' ? connectionMap.get(node.config.connectionCode) : undefined;

    return (
      <div
        {...interactiveProps}
        className={`group relative flex w-68 items-center gap-2.5 rounded-lg border border-l-[3px] bg-card px-3 py-2.5 shadow-2xs transition-all ${
          visual.accentBorder
        } ${!readOnly && !isAnchored ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'} ${
          isBeingDragged ? 'border-dashed opacity-40' : ''
        } ${
          replayBorder ||
          (isSelected ? 'border-primary ring-2 ring-primary/20 shadow-xs' : 'border-border hover:border-primary/50')
        }`}
      >
        {!readOnly && !isAnchored && (
          <div
            data-drag-handle
            className="-ml-1 shrink-0 cursor-grab text-muted-foreground/60 opacity-45 transition-opacity group-hover:opacity-100"
            title="拖动挪动位置"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </div>
        )}

        {boundConn ? (
          <ConnectorIconBadge
            providerCode={boundConn.providerType}
            icon={connectorDescriptorMap.get(boundConn.providerType)?.icon}
            size="sm"
            showTag={false}
          />
        ) : (
          <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${softBg}`}>
            <Icon className="h-3.5 w-3.5" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[12.5px] font-semibold text-foreground">{displayName}</span>
            <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium leading-none ${softBg}`}>
              {visual.typeLabel}
            </span>
          </div>
          {meta && <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{meta}</div>}
        </div>

        {renderDiagnosticsIndicator(proj, hasErr, hasWarn, diags)}
        {renderReplayBadge(proj)}
        {renderQuickActions(nodePath, isAnchored)}
      </div>
    );
  };

  const renderStepList = (
    nodes: FlowNode[],
    parentNodeId: string | 'root',
    slot: DropTarget['slot'],
    compact = false,
  ) => {
    const isEmpty = nodes.length === 0;
    return (
      <div className="flex flex-col items-center">
        {renderDropConnector({ parentNodeId, slot, index: 0 }, compact, isEmpty)}
        {nodes.map((node, idx) => {
          const beforeTarget: DropTarget = { parentNodeId, slot, index: idx };
          const afterTarget: DropTarget = { parentNodeId, slot, index: idx + 1 };
          const isTrailingTerminal = idx === nodes.length - 1 && isTerminalNodeType(node.type);
          const showAfterConnector =
            !isTrailingTerminal || Boolean(draggingSource) || activeKey === targetKey(afterTarget);
          return (
            <div key={node.id} className="flex flex-col items-center">
              {renderNodeOrContainer(node, node.id, { beforeTarget, afterTarget })}
              {showAfterConnector && renderDropConnector(afterTarget, compact, false)}
            </div>
          );
        })}
      </div>
    );
  };

  const renderNodeOrContainer = (
    node: FlowNode,
    nodePath: string,
    siblingDropContext?: NodeDropContext,
  ) => {
    const isCollapsed = collapsedPaths.has(nodePath);
    const visual = getNodeVisual(node.type);

    if (node.type === 'condition') {
      const proj = projectedStates?.get(nodePath);
      const matchedId = proj?.latestRecord?.meta?.matchedBranchId as string | undefined;
      const nonDefaultTotal = node.config.branches.filter((item) => !item.isDefault).length;
      let nonDefaultIdx = 0;
      return (
        <div
          className={getContainerOuterClass(
            nodePath,
            `overflow-hidden rounded-xl border-[1.5px] ${visual.containerShell ?? 'border-violet-200 bg-violet-50/40'}`,
          )}
        >
          {renderContainerHeader(
            node,
            nodePath,
            { beforeTarget: siblingDropContext?.beforeTarget },
            isCollapsed,
          )}
          {isCollapsed ? (
            <div className="px-4 py-3 text-center text-xs text-muted-foreground">
              已折叠 {node.config.branches.length} 条分支
            </div>
          ) : (
            <div className="flex flex-row items-start gap-3 p-3">
              {node.config.branches.map((b) => {
                const isMatched = matchedId === b.id;
                const isDimmed = Boolean(matchedId && !isMatched);
                const branchKeyword = b.isDefault ? 'ELSE' : nonDefaultIdx++ === 0 ? 'IF' : 'ELSE IF';
                return (
                  <div
                    key={b.id}
                    className={`flex min-w-[276px] flex-col items-center rounded-lg border bg-card/95 p-2.5 transition-opacity ${
                      isMatched
                        ? 'border-emerald-400 ring-1 ring-emerald-200'
                        : isDimmed
                          ? 'border-dashed border-slate-200 opacity-50'
                          : 'border-border'
                    }`}
                  >
                    <div className="mb-1 flex w-full items-center justify-center gap-1.5 px-1 text-center text-[11px]">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
                          b.isDefault
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-violet-600 text-white'
                        }`}
                      >
                        {branchKeyword}
                      </span>
                      <span className="font-semibold text-violet-700">{b.label}</span>
                      {b.isDefault && nonDefaultTotal > 0 && (
                        <span className="text-[10px] text-muted-foreground">默认兜底</span>
                      )}
                    </div>
                    {renderStepList(b.steps, nodePath, `branch:${b.id}`, true)}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    if (node.type === 'parallel') {
      return (
        <div
          className={getContainerOuterClass(
            nodePath,
            `overflow-hidden rounded-xl border-[1.5px] ${visual.containerShell ?? 'border-purple-200 bg-purple-50/40'}`,
          )}
        >
          {renderContainerHeader(
            node,
            nodePath,
            { beforeTarget: siblingDropContext?.beforeTarget },
            isCollapsed,
          )}
          {isCollapsed ? (
            <div className="px-4 py-3 text-center text-xs text-muted-foreground">
              已折叠 {node.config.branches.length} 条并行分支
            </div>
          ) : (
            <div className="flex flex-row items-start gap-3 p-3">
              {node.config.branches.map((b) => {
                return (
                  <div
                    key={b.id}
                    className="flex min-w-[276px] flex-col items-center rounded-lg border border-purple-200/80 bg-card/95 p-2.5"
                  >
                    <div className="mb-1 flex w-full items-center justify-center gap-1.5 px-1 text-center text-[11px]">
                      <span className="rounded bg-purple-600 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                        并发
                      </span>
                      <span className="font-semibold text-purple-700">{b.name || b.id}</span>
                    </div>
                    {renderStepList(b.steps, nodePath, `branch:${b.id}`, true)}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    if (node.type === 'foreach' || node.type === 'while') {
      const iterList = projectedStates ? extractLoopIterationCounts(replayNodes, nodePath) : [];
      const curIter = activeIterations[nodePath] ?? 0;
      return (
        <div
          className={getContainerOuterClass(
            nodePath,
            `min-w-[320px] overflow-hidden rounded-xl border-[1.5px] ${visual.containerShell ?? 'border-teal-200 bg-teal-50/40'}`,
          )}
        >
          {renderContainerHeader(
            node,
            nodePath,
            {
              beforeTarget: siblingDropContext?.beforeTarget,
              insideTarget: { parentNodeId: nodePath, slot: 'steps', index: 0 },
            },
            isCollapsed,
          )}
          {!isCollapsed && iterList.length > 0 && onChangeLoopIteration && (
            <div
              data-canvas-interactive
              className="flex items-center justify-center gap-2 border-b border-teal-200/70 bg-white/70 px-3 py-1 text-[11px] text-teal-800"
            >
              <button
                type="button"
                disabled={curIter <= 0}
                onClick={() => onChangeLoopIteration(nodePath, Math.max(0, curIter - 1))}
                className="rounded p-0.5 hover:bg-teal-100 disabled:opacity-30"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="font-mono font-medium tabular-nums">
                第 {curIter + 1} / {iterList.length} 轮
              </span>
              <button
                type="button"
                disabled={curIter >= iterList.length - 1}
                onClick={() => onChangeLoopIteration(nodePath, Math.min(iterList.length - 1, curIter + 1))}
                className="rounded p-0.5 hover:bg-teal-100 disabled:opacity-30"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {isCollapsed ? (
            <div className="px-4 py-3 text-center text-xs text-muted-foreground">
              已折叠 {node.config.steps.length} 个步骤
            </div>
          ) : (
            <div className="px-4 py-2">
              {renderStepList(node.config.steps, nodePath, 'steps', true)}
            </div>
          )}
          {renderContainerFooter(
            node.name,
            visual.footerHint ?? '循环体结束',
            visual.footerTone ?? 'border-teal-200/80 bg-teal-500/10 text-teal-800',
          )}
        </div>
      );
    }

    if (node.type === 'try_catch') {
      return (
        <div
          className={getContainerOuterClass(
            nodePath,
            `overflow-hidden rounded-xl border-[1.5px] ${visual.containerShell ?? 'border-orange-200 bg-orange-50/40'}`,
          )}
        >
          {renderContainerHeader(
            node,
            nodePath,
            { beforeTarget: siblingDropContext?.beforeTarget },
            isCollapsed,
          )}
          {isCollapsed ? (
            <div className="px-4 py-3 text-center text-xs text-muted-foreground">
              已折叠 TRY ({node.config.trySteps.length}) / CATCH ({node.config.catchSteps.length})
            </div>
          ) : (
            <div className="flex flex-row items-start gap-3 p-3">
              {(
                [
                  ['try', 'TRY', node.config.trySteps, 'bg-orange-500 text-white'],
                  ['catch', 'CATCH', node.config.catchSteps, 'bg-rose-600 text-white'],
                ] as const
              ).map(([slot, title, list, badgeCls]) => (
                <div
                  key={slot}
                  className="flex min-w-[272px] flex-col items-center rounded-lg border border-orange-200/80 bg-card/95 p-2.5"
                >
                  <div className="mb-1 flex w-full items-center justify-center px-1 text-center">
                    <span className={`rounded px-2 py-0.5 text-[10px] font-semibold leading-none ${badgeCls}`}>
                      {title}
                    </span>
                  </div>
                  {renderStepList(list, nodePath, slot, true)}
                </div>
              ))}
            </div>
          )}
          {renderContainerFooter(
            node.name,
            visual.footerHint ?? '异常隔离边界',
            visual.footerTone ?? 'border-orange-200/80 bg-orange-500/10 text-orange-800',
          )}
        </div>
      );
    }

    if (node.type === 'db_transaction') {
      const proj = projectedStates?.get(nodePath);
      const committed = (proj?.latestRecord?.output as { committed?: boolean } | undefined)?.committed;
      const footerText =
        committed === undefined
          ? (visual.footerHint ?? '自动收口：正常提交 / 异常回滚')
          : committed
            ? '事务已提交'
            : '事务已回滚';
      const footerTextCls =
        committed === undefined
          ? undefined
          : committed
            ? 'font-semibold text-emerald-700'
            : 'font-semibold text-rose-700';
      return (
        <div
          className={getContainerOuterClass(
            nodePath,
            `min-w-[320px] overflow-hidden rounded-xl border-[1.5px] ${visual.containerShell ?? 'border-amber-200 bg-amber-50/50'}`,
          )}
        >
          {renderContainerHeader(
            node,
            nodePath,
            {
              beforeTarget: siblingDropContext?.beforeTarget,
              insideTarget: { parentNodeId: nodePath, slot: 'steps', index: 0 },
            },
            isCollapsed,
          )}
          {isCollapsed ? (
            <div className="px-4 py-3 text-center text-xs text-muted-foreground">
              已折叠 {node.config.steps.length} 个步骤
            </div>
          ) : (
            <div className="px-4 py-2">
              {renderStepList(node.config.steps, nodePath, 'steps', true)}
            </div>
          )}
          {renderContainerFooter(
            node.name,
            footerText,
            visual.footerTone ?? 'border-amber-200/80 bg-amber-500/10 text-amber-800',
            footerTextCls,
          )}
        </div>
      );
    }

    if (node.type === 'redis_lock') {
      const proj = projectedStates?.get(nodePath);
      const lockOutput = proj?.latestRecord?.output as { acquired?: boolean; released?: boolean } | undefined;
      const statusLabel =
        lockOutput?.acquired === false
          ? { text: '获取锁失败', cls: 'font-semibold text-rose-700' }
          : lockOutput?.acquired === true
            ? lockOutput.released
              ? { text: '已加锁并释放', cls: 'font-semibold text-emerald-700' }
              : { text: '锁未释放', cls: 'font-semibold text-amber-700' }
            : null;
      return (
        <div
          className={getContainerOuterClass(
            nodePath,
            `min-w-[320px] overflow-hidden rounded-xl border-[1.5px] ${visual.containerShell ?? 'border-red-200 bg-red-50/45'}`,
          )}
        >
          {renderContainerHeader(
            node,
            nodePath,
            {
              beforeTarget: siblingDropContext?.beforeTarget,
              insideTarget: { parentNodeId: nodePath, slot: 'steps', index: 0 },
            },
            isCollapsed,
          )}
          {isCollapsed ? (
            <div className="px-4 py-3 text-center text-xs text-muted-foreground">
              已折叠 {node.config.steps.length} 个步骤
            </div>
          ) : (
            <div className="px-4 py-2">
              {renderStepList(node.config.steps, nodePath, 'steps', true)}
            </div>
          )}
          {renderContainerFooter(
            node.name,
            statusLabel?.text ?? visual.footerHint ?? '自动收口：执行完毕自动释放锁',
            visual.footerTone ?? 'border-red-200/80 bg-red-500/10 text-red-800',
            statusLabel?.cls,
          )}
        </div>
      );
    }

    return renderNodeCard(node, nodePath, siblingDropContext);
  };

  return (
    <div
      ref={scrollContainerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={stopPanning}
      onMouseLeave={stopPanning}
      onDragOver={handleCanvasDragOver}
      onWheel={(e) => {
        if ((e.ctrlKey || e.metaKey) && onZoomChange) {
          e.preventDefault();
          onZoomChange(zoom + (e.deltaY < 0 ? 0.1 : -0.1));
        }
      }}
      onClick={() => {
        if (activeInsertTarget) onActivateInsertTarget?.(null);
      }}
      className={`canvas-dot-bg relative h-full w-full overflow-auto ${
        panning ? 'cursor-grabbing select-none' : 'cursor-grab'
      }`}
    >
      <div
        className="inline-flex min-h-full min-w-full items-center justify-center px-10 py-10 pb-20"
        style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
      >
        <div className="flex flex-col items-center">
          {pendingTrigger ? (
            <>
              <div
                data-canvas-interactive
                data-node-id={dsl.trigger.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectNode(dsl.trigger.id);
                }}
                className={`group flex w-72 cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed bg-card px-4 py-3.5 transition-all ${
                  selectedNodeId === dsl.trigger.id
                    ? 'border-primary bg-primary/5 ring-4 ring-primary/15'
                    : 'border-border hover:border-primary hover:bg-primary/5'
                }`}
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                  <Plus className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold text-foreground">待选择触发方式</div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    点击选择 HTTP 接口或 Cron 定时触发
                  </div>
                </div>
              </div>
              {dsl.steps.length > 0 && (
                <div className="flex flex-col items-center opacity-70">
                  <div className="h-7 w-px bg-border" />
                  {dsl.steps.map((step, idx) => (
                    <div key={step.id} className="flex flex-col items-center">
                      {renderNodeOrContainer(step, step.id)}
                      {idx < dsl.steps.length - 1 && <div className="h-7 w-px bg-border" />}
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              {renderNodeCard(dsl.trigger, dsl.trigger.id, {
                afterTarget: { parentNodeId: 'root', slot: 'root', index: 0 },
              })}
              {renderStepList(dsl.steps, 'root', 'root', false)}
              {dsl.response &&
                renderNodeCard(dsl.response, dsl.response.id, {
                  beforeTarget: { parentNodeId: 'root', slot: 'root', index: dsl.steps.length },
                })}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
