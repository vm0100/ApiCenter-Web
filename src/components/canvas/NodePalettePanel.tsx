import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Database,
  GitBranch,
  GripVertical,
  Layers,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { DragSource, DropTarget, FlowDefinition, FlowNodeType } from '../../types/apicenter';
import { NODE_DESCRIPTORS, canDropNode, findAnyNodeInDsl } from '../../lib/flowUtils';
import { describeDropTarget, getNodeVisual } from './nodeVisuals';

interface NodePalettePanelProps {
  dsl: FlowDefinition;
  activeInsertTarget: DropTarget | null;
  onCancelInsertTarget: () => void;
  onPickNode: (type: FlowNodeType) => void;
  onSetDraggingSource: (source: DragSource | null) => void;
}

const CATEGORY_META = [
  { key: 'data', label: '变量与数据', Icon: Layers, accent: 'text-sky-600' },
  { key: 'control', label: '流程控制', Icon: GitBranch, accent: 'text-violet-600' },
  { key: 'external', label: '外部与事务', Icon: Database, accent: 'text-emerald-600' },
] as const;

export function NodePalettePanel({
  dsl,
  activeInsertTarget,
  onCancelInsertTarget,
  onPickNode,
  onSetDraggingSource,
}: NodePalettePanelProps) {
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    data: true,
    control: true,
    external: true,
  });

  const isSearching = search.trim().length > 0;
  const query = search.trim().toLowerCase();

  const groups = useMemo(() => {
    return CATEGORY_META.map((meta) => {
      const items = NODE_DESCRIPTORS.filter((d) => {
        if (d.isAnchored || d.category !== meta.key) return false;
        if (!query) return true;
        return (
          d.label.toLowerCase().includes(query) ||
          d.type.toLowerCase().includes(query) ||
          d.description.toLowerCase().includes(query)
        );
      });
      return { ...meta, items };
    }).filter((g) => !isSearching || g.items.length > 0);
  }, [isSearching, query]);

  const allExpanded = CATEGORY_META.every((c) => expanded[c.key]);

  const toggleAll = () => {
    const next = !allExpanded;
    setExpanded({
      data: next,
      control: next,
      external: next,
    });
  };

  const targetSummary = activeInsertTarget
    ? describeDropTarget(activeInsertTarget, (id) => findAnyNodeInDsl(dsl, id)?.name)
    : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white">
      {/* Contextual Banner when a '+' slot is active */}
      {activeInsertTarget && (
        <div className="shrink-0 border-b border-blue-200 bg-blue-50/90 px-3.5 py-2.5 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-semibold text-[#2563eb]">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>选择节点替换当前 + 位置</span>
              </div>
              <div className="mt-0.5 truncate text-[11px] text-blue-700/80">
                位置：{targetSummary}
              </div>
            </div>
            <button
              type="button"
              onClick={onCancelInsertTarget}
              className="inline-flex shrink-0 items-center gap-0.5 rounded border border-blue-200 bg-white px-2 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100"
              title="按 Esc 取消"
            >
              <X className="h-3 w-3" />
              取消
            </button>
          </div>
        </div>
      )}

      {/* Search + Expand/Collapse Tree Controls */}
      <div className="flex shrink-0 items-center gap-1.5 border-b border-slate-200/80 px-3 py-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索节点名称、类型或用途..."
            className="w-full rounded-md border border-slate-200 bg-[#f8fafc] py-1.5 pl-8 pr-7 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#3b82f6] focus:bg-white focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2 top-1.5 rounded p-0.5 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={toggleAll}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800"
          title={allExpanded ? '全部折叠' : '全部展开'}
        >
          {allExpanded ? <ChevronsDownUp className="h-3.5 w-3.5" /> : <ChevronsUpDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Collapsible Tree Node List */}
      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 py-2">
        {groups.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">未找到匹配的节点组件</div>
        ) : (
          <div className="space-y-1">
            {groups.map((grp) => {
              const isOpen = isSearching ? true : Boolean(expanded[grp.key]);
              const GroupIcon = grp.Icon;
              return (
                <div key={grp.key} className="select-none">
                  {/* Tree Parent Node */}
                  <button
                    type="button"
                    onClick={() => setExpanded((prev) => ({ ...prev, [grp.key]: !prev[grp.key] }))}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100/80"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      {isOpen ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      )}
                      <GroupIcon className={`h-3.5 w-3.5 shrink-0 ${grp.accent}`} />
                      <span className="truncate">{grp.label}</span>
                    </span>
                    <span className="font-mono text-[11px] font-normal text-slate-400 tabular-nums">
                      {grp.items.length}
                    </span>
                  </button>

                  {/* Tree Children with Vertical Connector Guide */}
                  {isOpen && (
                    <div className="ml-3.5 mt-0.5 space-y-1 border-l border-slate-200/90 pl-2.5 pb-1.5 pt-0.5">
                      {grp.items.map((item) => {
                        const { Icon, softBg } = getNodeVisual(item.type);
                        const check = activeInsertTarget
                          ? canDropNode(dsl, { kind: 'palette', nodeType: item.type }, activeInsertTarget)
                          : { allowed: true };

                        return (
                          <div
                            key={item.type}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('application/apicenter-palette', item.type);
                              e.dataTransfer.effectAllowed = 'copy';
                              onSetDraggingSource({ kind: 'palette', nodeType: item.type });
                            }}
                            onDragEnd={() => onSetDraggingSource(null)}
                            onClick={() => {
                              if (activeInsertTarget && check.allowed) {
                                onPickNode(item.type);
                              }
                            }}
                            onDoubleClick={() => {
                              if (!activeInsertTarget) {
                                onPickNode(item.type);
                              }
                            }}
                            title={
                              activeInsertTarget
                                ? check.allowed
                                  ? `点击插入「${item.label}」到激活位置`
                                  : check.reason
                                : `拖动到画布插入，或双击追加到主干末尾`
                            }
                            className={`group relative flex items-center gap-2.5 rounded-lg border px-2.5 py-2 transition-all ${
                              activeInsertTarget
                                ? check.allowed
                                  ? 'cursor-pointer border-slate-200/90 bg-white hover:border-[#3b82f6] hover:bg-blue-50/60'
                                  : 'cursor-not-allowed border-slate-100 bg-slate-50/70 opacity-45'
                                : 'cursor-grab border-slate-200/80 bg-white hover:border-blue-300 hover:bg-[#f8fbff] active:cursor-grabbing'
                            }`}
                          >
                            {/* Subtle horizontal tree branch tick */}
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute -left-2.5 top-1/2 h-px w-2.5 bg-slate-200/90"
                            />

                            <span
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${softBg}`}
                            >
                              <Icon className="h-3.5 w-3.5" />
                            </span>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-xs font-semibold text-slate-800">
                                  {item.label}
                                </span>
                                {item.isContainer && (
                                  <span className="text-[10px] text-slate-400">容器</span>
                                )}
                              </div>
                              <div className="truncate text-[10.5px] text-slate-500">
                                {item.description}
                              </div>
                            </div>

                            {activeInsertTarget ? (
                              check.allowed && (
                                <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-[#2563eb] opacity-80 group-hover:bg-[#2563eb] group-hover:text-white group-hover:opacity-100">
                                  插入
                                </span>
                              )
                            ) : (
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onPickNode(item.type);
                                  }}
                                  className="hidden h-5 w-5 items-center justify-center rounded bg-blue-50 text-[#2563eb] hover:bg-[#2563eb] hover:text-white group-hover:flex"
                                  title="快速追加到主干末尾"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                                <GripVertical className="h-3.5 w-3.5 text-slate-300 group-hover:text-slate-400" />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
