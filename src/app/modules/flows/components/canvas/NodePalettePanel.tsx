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
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { canDropNode, findAnyNodeInDsl } from '@/app/shared/lib/flowUtils';
import type {
  DragSource,
  DropTarget,
  FlowDefinition,
  FlowNodeType,
  NodeDescriptorDto,
} from '@/app/shared/types/apicenter';
import { describeDropTarget, getNodeVisual } from './nodeVisuals';

interface NodePalettePanelProps {
  dsl: FlowDefinition;
  descriptors: NodeDescriptorDto[];
  activeInsertTarget: DropTarget | null;
  onCancelInsertTarget: () => void;
  onPickNode: (type: FlowNodeType) => void;
  onSetDraggingSource: (source: DragSource | null) => void;
}

const CATEGORY_VISUALS: Record<string, { Icon: typeof Layers; accent: string }> = {
  data: { Icon: Layers, accent: 'text-sky-600' },
  control: { Icon: GitBranch, accent: 'text-violet-600' },
  external: { Icon: Database, accent: 'text-emerald-600' },
};

export function NodePalettePanel({
  dsl,
  descriptors,
  activeInsertTarget,
  onCancelInsertTarget,
  onPickNode,
  onSetDraggingSource,
}: NodePalettePanelProps) {
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const isSearching = search.trim().length > 0;
  const query = search.trim().toLowerCase();

  const categoryKeys = useMemo(() => {
    const seen: string[] = [];
    for (const d of descriptors) {
      if (d.isAnchored) continue;
      if (!seen.includes(d.category)) seen.push(d.category);
    }
    return seen;
  }, [descriptors]);

  const groups = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; Icon: typeof Layers; accent: string; items: NodeDescriptorDto[] }
    >();
    for (const d of descriptors) {
      if (d.isAnchored) continue;
      if (!map.has(d.category)) {
        const visual = CATEGORY_VISUALS[d.category] ?? { Icon: Layers, accent: 'text-slate-600' };
        map.set(d.category, {
          key: d.category,
          label: d.categoryLabel,
          Icon: visual.Icon,
          accent: visual.accent,
          items: [],
        });
      }
      if (
        !query ||
        d.label.toLowerCase().includes(query) ||
        d.type.toLowerCase().includes(query) ||
        d.description.toLowerCase().includes(query)
      ) {
        map.get(d.category)!.items.push(d);
      }
    }
    return Array.from(map.values()).filter((g) => !isSearching || g.items.length > 0);
  }, [descriptors, isSearching, query]);

  const allExpanded = categoryKeys.every((key) => !collapsed[key]);

  const toggleAll = () => {
    const nextCollapsed = allExpanded;
    const nextState: Record<string, boolean> = {};
    for (const key of categoryKeys) nextState[key] = nextCollapsed;
    setCollapsed(nextState);
  };

  const targetSummary = activeInsertTarget
    ? describeDropTarget(activeInsertTarget, (id) => findAnyNodeInDsl(dsl, id)?.name)
    : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-card">
      {activeInsertTarget && (
        <div className="shrink-0 border-b border-primary/20 bg-primary/5 px-3.5 py-2.5 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-semibold text-primary">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>选择节点替换当前 + 位置</span>
              </div>
              <div className="mt-0.5 truncate text-[11px] text-primary/80">
                位置：{targetSummary}
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={onCancelInsertTarget}
              className="border-primary/30 text-primary hover:bg-primary/10"
              title="按 Esc 取消"
            >
              <X className="h-3 w-3" />
              取消
            </Button>
          </div>
        </div>
      )}

      <div className="flex shrink-0 items-center gap-1.5 border-b border-border px-3 py-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            size="sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索节点名称、类型或用途..."
            className="bg-muted/40 pr-7 pl-8 focus-visible:bg-card"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              aria-label="清空搜索"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          onClick={toggleAll}
          title={allExpanded ? '全部折叠' : '全部展开'}
          aria-label={allExpanded ? '全部折叠' : '全部展开'}
        >
          {allExpanded ? <ChevronsDownUp className="h-3.5 w-3.5" /> : <ChevronsUpDown className="h-3.5 w-3.5" />}
        </Button>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="px-2.5 py-2">
          {groups.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">未找到匹配的节点组件</div>
          ) : (
            <div className="space-y-1">
              {groups.map((grp) => {
                const isOpen = isSearching ? true : !collapsed[grp.key];
                const GroupIcon = grp.Icon;
                return (
                  <div key={grp.key} className="select-none">
                    <button
                      type="button"
                      onClick={() => setCollapsed((prev) => ({ ...prev, [grp.key]: !prev[grp.key] }))}
                      className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs font-semibold text-foreground hover:bg-muted/70"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        )}
                        <GroupIcon className={`h-3.5 w-3.5 shrink-0 ${grp.accent}`} />
                        <span className="truncate">{grp.label}</span>
                      </span>
                      <span className="font-mono text-[11px] font-normal text-muted-foreground tabular-nums">
                        {grp.items.length}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="mt-0.5 ml-3.5 space-y-1 border-l border-border pt-0.5 pb-1.5 pl-2.5">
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
                                  : '拖动到画布插入，或双击追加到主干末尾'
                              }
                              className={`group relative flex items-center gap-2.5 rounded-lg border px-2.5 py-2 transition-all ${
                                activeInsertTarget
                                  ? check.allowed
                                    ? 'cursor-pointer border-border bg-card hover:border-primary hover:bg-primary/5'
                                    : 'cursor-not-allowed border-border/60 bg-muted/40 opacity-45'
                                  : 'cursor-grab border-border bg-card hover:border-primary/50 hover:bg-primary/5 active:cursor-grabbing'
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute top-1/2 -left-2.5 h-px w-2.5 bg-border"
                              />

                              <span
                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${softBg}`}
                              >
                                <Icon className="h-3.5 w-3.5" />
                              </span>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate text-xs font-semibold text-foreground">
                                    {item.label}
                                  </span>
                                  {item.isContainer && (
                                    <span className="text-[10px] text-muted-foreground">容器</span>
                                  )}
                                </div>
                                <div className="truncate text-[10.5px] text-muted-foreground">
                                  {item.description}
                                </div>
                              </div>

                              {activeInsertTarget ? (
                                check.allowed && (
                                  <Badge variant="info" className="shrink-0 group-hover:bg-primary group-hover:text-primary-foreground">
                                    插入
                                  </Badge>
                                )
                              ) : (
                                <div className="flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onPickNode(item.type);
                                    }}
                                    className="hidden h-5 w-5 items-center justify-center rounded bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground group-hover:flex"
                                    title="快速追加到主干末尾"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                  <GripVertical className="h-3.5 w-3.5 text-muted-foreground/50 group-hover:text-muted-foreground" />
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
      </ScrollArea>
    </div>
  );
}
