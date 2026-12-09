import { useRef, useState, type DragEvent, type MouseEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  GripVertical,
  Plus,
  Power,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  DragSource,
  DropTarget,
  ExecutionNodeRecordDto,
  FlowDefinition,
  FlowNode,
  FlowNodeType,
  ProjectedNodeState,
  ValidationDiagnostic,
} from '../../types/apicenter';
import {
  ANCHORED_TYPES,
  canDropNode,
  createDefaultNode,
  extractLoopIterationCounts,
  summarizeNodeSubtitle,
} from '../../lib/flowUtils';
import { getNodeVisual } from './nodeVisuals';

interface FlowCanvasProps {
  dsl: FlowDefinition;
  selectedNodeId: string | null;
  layoutMode: 'vertical' | 'horizontal';
  zoom: number;
  readOnly?: boolean;
  diagnosticsByNode?: Record<string, ValidationDiagnostic[]>;
  draggingSource?: DragSource | null;
  activeInsertTarget?: DropTarget | null;
  projectedStates?: Map<string, ProjectedNodeState>;
  replayNodes?: ExecutionNodeRecordDto[];
  activeIterations?: Record<string, number>;
  onSelectNode: (nodeId: string) => void;
  onActivateInsertTarget?: (target: DropTarget | null) => void;
  onInsertNode?: (target: DropTarget, node: FlowNode) => void;
  onMoveNode?: (nodeId: string, target: DropTarget) => void;
  onDeleteNode?: (nodeId: string) => void;
  onDuplicateNode?: (nodeId: string) => void;
  onToggleNodeDisabled?: (nodeId: string) => void;
  onSetDraggingSource?: (source: DragSource | null) => void;
  onChangeLoopIteration?: (loopNodeId: string, iterIndex: number) => void;
  onZoomChange?: (nextZoom: number) => void;
}

function targetKey(t: DropTarget) {
  return `${t.parentNodeId}::${t.slot}::${t.index}`;
}

export function FlowCanvas({
  dsl,
  selectedNodeId,
  layoutMode,
  zoom,
  readOnly = false,
  diagnosticsByNode = {},
  draggingSource = null,
  activeInsertTarget = null,
  projectedStates,
  replayNodes = [],
  activeIterations = {},
  onSelectNode,
  onActivateInsertTarget,
  onInsertNode,
  onMoveNode,
  onDeleteNode,
  onDuplicateNode,
  onToggleNodeDisabled,
  onSetDraggingSource,
  onChangeLoopIteration,
  onZoomChange,
}: FlowCanvasProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [panning, setPanning] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const panStartRef = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(null);

  const isVertical = layoutMode === 'vertical';
  const activeKey = activeInsertTarget ? targetKey(activeInsertTarget) : null;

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

    const paletteType = e.dataTransfer.getData('application/apicenter-palette') as FlowNodeType | '';
    const canvasNodeId = e.dataTransfer.getData('application/apicenter-node');

    if (paletteType && onInsertNode) {
      const check = canDropNode(dsl, { kind: 'palette', nodeType: paletteType }, target);
      if (check.allowed) {
        onInsertNode(target, createDefaultNode(paletteType, dsl));
      }
    } else if (canvasNodeId && onMoveNode) {
      const check = canDropNode(dsl, { kind: 'canvas', nodeId: canvasNodeId }, target);
      if (check.allowed) {
        onMoveNode(canvasNodeId, target);
      }
    }
    onSetDraggingSource?.(null);
  };

  const renderDropConnector = (target: DropTarget, compact = false) => {
    const key = targetKey(target);
    const isHovered = hoveredKey === key;
    const isActive = activeKey === key;
    const validation =
      draggingSource && isHovered ? canDropNode(dsl, draggingSource, target) : { allowed: true };

    if (readOnly) {
      return (
        <div
          key={`conn-${key}`}
          className={
            isVertical
              ? 'flex h-6 items-center justify-center'
              : 'flex w-6 items-center justify-center'
          }
        >
          <div className={isVertical ? 'h-full w-px bg-slate-300' : 'h-px w-full bg-slate-300'} />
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
          if (hoveredKey !== key) setHoveredKey(key);
        }}
        onDragLeave={(e) => {
          e.stopPropagation();
          if (hoveredKey === key) setHoveredKey(null);
        }}
        onDrop={(e) => handleDropOnZone(e, target)}
        className={`relative flex items-center justify-center transition-all ${
          isVertical
            ? isActive
              ? 'my-1.5 min-h-14 w-64'
              : compact
                ? 'my-0.5 min-h-7 w-full'
                : 'min-h-10 w-64'
            : isActive
              ? 'mx-1.5 min-w-52 self-stretch'
              : compact
                ? 'mx-0.5 min-w-7 self-stretch'
                : 'min-w-10 self-stretch'
        }`}
      >
        {/* Connector Line */}
        <div
          className={
            isVertical
              ? `pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 ${
                  isActive || (isHovered && draggingSource) ? 'bg-[#3b82f6]' : 'bg-slate-300/90'
                }`
              : `pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 ${
                  isActive || (isHovered && draggingSource) ? 'bg-[#3b82f6]' : 'bg-slate-300/90'
                }`
          }
        />

        {/* Drag hover preview OR Activated '+' placeholder card OR Default '+' button */}
        {isHovered && draggingSource ? (
          <div
            className={`relative z-20 rounded-lg border-2 px-3 py-1.5 text-[11px] font-medium shadow-xs ${
              validation.allowed
                ? 'border-[#2563eb] bg-blue-50 text-[#2563eb]'
                : 'border-rose-400 bg-rose-50 text-rose-600'
            }`}
          >
            {validation.allowed ? '松开以插入此处' : validation.reason}
          </div>
        ) : isActive ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative z-20 flex w-60 items-center justify-between gap-2 rounded-xl border-2 border-dashed border-[#2563eb] bg-blue-50/95 px-3 py-2 text-xs text-[#2563eb] shadow-xs ring-4 ring-blue-100/80"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#2563eb] text-white">
                <Plus className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 leading-tight">
                <div className="truncate font-semibold">待替换插入位</div>
                <div className="truncate text-[10px] text-blue-600/80">请在右侧节点库选择</div>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onActivateInsertTarget?.(null);
              }}
              className="rounded p-1 text-blue-500 hover:bg-blue-100 hover:text-blue-800"
              title="取消插入 (Esc)"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onActivateInsertTarget?.(target);
            }}
            className={`relative z-10 flex h-5 w-5 items-center justify-center rounded-full border transition-all ${
              draggingSource
                ? 'scale-110 border-[#3b82f6] bg-blue-50 text-[#2563eb]'
                : 'border-slate-300 bg-white text-slate-400 hover:scale-110 hover:border-[#2563eb] hover:bg-[#2563eb] hover:text-white'
            }`}
            title="点击激活此位置并在右侧节点库选择节点"
          >
            <Plus className="h-3 w-3" />
          </button>
        )}
      </div>
    );
  };

  const renderNodeCard = (node: FlowNode) => {
    const isSelected = selectedNodeId === node.id;
    const isAnchored = ANCHORED_TYPES.has(node.type);
    const { Icon, bg } = getNodeVisual(node.type);
    const diags = diagnosticsByNode[node.id] ?? [];
    const hasErr = diags.some((d) => d.severity === 'error');
    const hasWarn = !hasErr && diags.length > 0;
    const proj = projectedStates?.get(node.id);

    let replayBorder = '';
    if (proj) {
      if (proj.status === 'succeeded') replayBorder = 'border-emerald-400 ring-1 ring-emerald-200';
      else if (proj.status === 'failed') replayBorder = 'border-rose-400 ring-2 ring-rose-200 bg-rose-50/40';
      else if (proj.status === 'degraded') replayBorder = 'border-amber-400 ring-1 ring-amber-200';
      else if (proj.status === 'skipped') replayBorder = 'border-dashed border-slate-300 opacity-55';
      else if (proj.status === 'cancelled') replayBorder = 'border-slate-400 striped-disabled opacity-70';
    }

    return (
      <div
        data-canvas-interactive
        data-node-id={node.id}
        draggable={!readOnly && !isAnchored}
        onDragStart={(e) => {
          if (readOnly || isAnchored) return;
          e.stopPropagation();
          e.dataTransfer.setData('application/apicenter-node', node.id);
          e.dataTransfer.effectAllowed = 'move';
          onSetDraggingSource?.({ kind: 'canvas', nodeId: node.id });
        }}
        onDragEnd={() => onSetDraggingSource?.(null)}
        onClick={(e) => {
          e.stopPropagation();
          onSelectNode(node.id);
        }}
        className={`group relative flex w-64 cursor-pointer items-center gap-2.5 rounded-xl border bg-white px-3 py-2.5 transition-all ${
          node.disabled ? 'striped-disabled opacity-60' : ''
        } ${
          replayBorder ||
          (isSelected
            ? 'border-[#2563eb] ring-2 ring-blue-100 shadow-xs'
            : 'border-slate-200/90 hover:border-blue-300')
        }`}
      >
        {!readOnly && !isAnchored && (
          <div
            data-drag-handle
            className="-ml-1 cursor-grab text-slate-300 opacity-0 transition-opacity group-hover:opacity-100"
            title="拖动重排"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </div>
        )}

        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white ${bg}`}>
          <Icon className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold text-slate-800">{node.name}</span>
            {node.disabled && (
              <span className="text-[10px] font-medium text-slate-400">· 已禁用</span>
            )}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-slate-500">{summarizeNodeSubtitle(node)}</div>
        </div>

        {/* Diagnostic Indicator */}
        {!proj && hasErr && (
          <span className="text-rose-500" title={diags.map((d) => d.message).join('; ')}>
            <AlertCircle className="h-4 w-4" />
          </span>
        )}
        {!proj && hasWarn && (
          <span className="text-amber-500" title={diags.map((d) => d.message).join('; ')}>
            <AlertTriangle className="h-4 w-4" />
          </span>
        )}

        {/* Replay Status */}
        {proj && (
          <div className="flex shrink-0 flex-col items-end text-[10px] tabular-nums">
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
        )}

        {/* Hover Quick Actions (Duplicate / Disable / Delete) */}
        {!readOnly && !isAnchored && (
          <div className="absolute -right-1.5 -top-3 hidden items-center gap-0.5 rounded-md border border-slate-200 bg-white px-0.5 py-0.5 shadow-xs group-hover:flex">
            {onDuplicateNode && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDuplicateNode(node.id);
                }}
                className="rounded p-1 text-slate-400 hover:bg-blue-50 hover:text-[#2563eb]"
                title="复制节点"
              >
                <Copy className="h-3 w-3" />
              </button>
            )}
            {onToggleNodeDisabled && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleNodeDisabled(node.id);
                }}
                className={`rounded p-1 hover:bg-slate-100 ${
                  node.disabled ? 'text-amber-600' : 'text-slate-400 hover:text-slate-700'
                }`}
                title={node.disabled ? '启用节点' : '禁用节点'}
              >
                <Power className="h-3 w-3" />
              </button>
            )}
            {onDeleteNode && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteNode(node.id);
                }}
                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                title="删除节点"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderStepList = (
    nodes: FlowNode[],
    parentNodeId: string | 'root',
    slot: DropTarget['slot'],
    compact = false,
  ) => {
    return (
      <div className={`flex ${isVertical ? 'flex-col items-center' : 'flex-row items-center'}`}>
        {renderDropConnector({ parentNodeId, slot, index: 0 }, compact)}
        {nodes.map((node, idx) => (
          <div key={node.id} className={`flex ${isVertical ? 'flex-col items-center' : 'flex-row items-center'}`}>
            {renderNodeOrContainer(node)}
            {renderDropConnector({ parentNodeId, slot, index: idx + 1 }, compact)}
          </div>
        ))}
      </div>
    );
  };

  const renderNodeOrContainer = (node: FlowNode) => {
    if (node.type === 'condition') {
      const proj = projectedStates?.get(node.id);
      const matchedId = proj?.latestRecord?.meta?.matchedBranchId as string | undefined;
      return (
        <div className="flex flex-col items-center rounded-xl border border-violet-200/80 bg-violet-50/35 p-3">
          {renderNodeCard(node)}
          <div className={`mt-3 flex gap-3.5 ${isVertical ? 'flex-row items-start' : 'flex-col items-start'}`}>
            {node.config.branches.map((b) => {
              const isMatched = matchedId === b.id;
              const isDimmed = Boolean(matchedId && !isMatched);
              return (
                <div
                  key={b.id}
                  className={`flex min-w-[272px] flex-col items-center rounded-lg border bg-white/90 p-2.5 transition-opacity ${
                    isMatched
                      ? 'border-emerald-400 ring-1 ring-emerald-200'
                      : isDimmed
                        ? 'border-dashed border-slate-200 opacity-50'
                        : 'border-slate-200/80'
                  }`}
                >
                  <div className="mb-1 flex w-full items-center justify-between px-1 text-[11px]">
                    <span className="font-semibold text-violet-700">{b.label}</span>
                    {b.isDefault && <span className="text-[10px] text-slate-400">默认兜底</span>}
                  </div>
                  {renderStepList(b.steps, node.id, `branch:${b.id}`, true)}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (node.type === 'parallel') {
      return (
        <div className="flex flex-col items-center rounded-xl border border-purple-200/80 bg-purple-50/35 p-3">
          {renderNodeCard(node)}
          <div className={`mt-3 flex gap-3.5 ${isVertical ? 'flex-row items-start' : 'flex-col items-start'}`}>
            {node.config.branches.map((b) => (
              <div
                key={b.id}
                className="flex min-w-[272px] flex-col items-center rounded-lg border border-purple-200/70 bg-white/90 p-2.5"
              >
                <div className="mb-1 w-full px-1 text-[11px] font-semibold text-purple-700">{b.name || b.id}</div>
                {renderStepList(b.steps, node.id, `branch:${b.id}`, true)}
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (node.type === 'foreach' || node.type === 'while') {
      const iterList = projectedStates ? extractLoopIterationCounts(replayNodes, node.id) : [];
      const curIter = activeIterations[node.id] ?? 0;
      return (
        <div className="flex flex-col items-center rounded-xl border border-dashed border-teal-300 bg-teal-50/30 p-3">
          {renderNodeCard(node)}
          {iterList.length > 0 && onChangeLoopIteration && (
            <div
              data-canvas-interactive
              className="mt-2 flex items-center gap-2 rounded-md border border-teal-200 bg-white px-2.5 py-1 text-[11px] text-teal-800"
            >
              <button
                type="button"
                disabled={curIter <= 0}
                onClick={() => onChangeLoopIteration(node.id, Math.max(0, curIter - 1))}
                className="rounded p-0.5 hover:bg-teal-50 disabled:opacity-30"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="font-mono font-medium tabular-nums">
                第 {curIter + 1} / {iterList.length} 轮
              </span>
              <button
                type="button"
                disabled={curIter >= iterList.length - 1}
                onClick={() => onChangeLoopIteration(node.id, Math.min(iterList.length - 1, curIter + 1))}
                className="rounded p-0.5 hover:bg-teal-50 disabled:opacity-30"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <div className="mt-2 min-w-[276px] rounded-lg border border-teal-100 bg-white/85 p-2">
            {renderStepList(node.config.steps, node.id, 'steps', true)}
          </div>
        </div>
      );
    }

    if (node.type === 'try_catch') {
      return (
        <div className="flex flex-col items-center rounded-xl border border-orange-200 bg-orange-50/30 p-3">
          {renderNodeCard(node)}
          <div className={`mt-3 flex gap-3 ${isVertical ? 'flex-row items-start' : 'flex-col items-start'}`}>
            {(
              [
                ['try', 'TRY 执行区', node.config.trySteps],
                ['catch', 'CATCH 异常区 (vars.__error)', node.config.catchSteps],
                ['finally', 'FINALLY 收尾区', node.config.finallySteps],
              ] as const
            ).map(([slot, title, list]) => (
              <div
                key={slot}
                className="flex min-w-[264px] flex-col items-center rounded-lg border border-orange-200/70 bg-white/90 p-2"
              >
                <div className="mb-1 w-full px-1 text-[11px] font-semibold text-orange-700">{title}</div>
                {renderStepList(list, node.id, slot, true)}
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (node.type === 'db_transaction') {
      const proj = projectedStates?.get(node.id);
      const committed = (proj?.latestRecord?.output as { committed?: boolean } | undefined)?.committed;
      return (
        <div className="flex flex-col items-center rounded-xl border border-amber-300 bg-amber-50/35 p-3">
          <div className="mb-1.5 flex w-full items-center justify-between px-1 text-[11px]">
            <span className="font-mono font-semibold text-amber-800">
              TX · {node.config.connectionCode || '未绑定库'} ({node.config.isolationLevel})
            </span>
            {committed !== undefined && (
              <span
                className={`text-[10px] font-semibold ${
                  committed ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {committed ? '已提交' : '已回滚'}
              </span>
            )}
          </div>
          {renderNodeCard(node)}
          <div className="mt-2 min-w-[276px] rounded-lg border border-amber-200/70 bg-white/90 p-2">
            {renderStepList(node.config.steps, node.id, 'steps', true)}
          </div>
        </div>
      );
    }

    return renderNodeCard(node);
  };

  return (
    <div
      ref={scrollContainerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={stopPanning}
      onMouseLeave={stopPanning}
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
        <div className={`flex ${isVertical ? 'flex-col items-center' : 'flex-row items-center'}`}>
          {renderNodeCard(dsl.trigger)}
          {renderStepList(dsl.steps, 'root', 'root')}
          {dsl.response && renderNodeCard(dsl.response)}
        </div>
      </div>
    </div>
  );
}
