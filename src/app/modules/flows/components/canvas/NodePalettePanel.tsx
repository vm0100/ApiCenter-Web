import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Database,
  GitBranch,
  GripVertical,
  Layers,
  PlugZap,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { ConnectorIconBadge } from '@/app/shared/components/ConnectorIconBadge';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { getConnectionProviderVisual } from '@/app/shared/lib/connectionVisuals';
import { canDropNode } from '@/app/shared/lib/flowUtils';
import type {
  ConnectionDto,
  ConnectorDescriptor,
  DragSource,
  DropTarget,
  FlowDefinition,
  FlowNodeType,
  NodeDescriptorDto,
} from '@/app/shared/types/apicenter';
import { getNodeVisual } from './nodeVisuals';

interface NodePalettePanelProps {
  dsl: FlowDefinition;
  descriptors: NodeDescriptorDto[];
  connections: ConnectionDto[];
  connectorDescriptors?: ConnectorDescriptor[];
  activeInsertTarget: DropTarget | null;
  onPickNode: (type: FlowNodeType) => void;
  onPickConnection: (conn: ConnectionDto) => void;
  onSetDraggingSource: (source: DragSource | null) => void;
}

type PaletteGroup =
  | {
      kind: 'nodes';
      key: string;
      label: string;
      Icon: typeof Layers;
      accent: string;
      items: NodeDescriptorDto[];
    }
  | {
      kind: 'connections';
      key: 'connectors';
      label: string;
      Icon: typeof Layers;
      accent: string;
      items: ConnectionDto[];
    };

const CATEGORY_VISUALS: Record<string, { Icon: typeof Layers; accent: string }> = {
  data: { Icon: Layers, accent: 'text-sky-600' },
  control: { Icon: GitBranch, accent: 'text-violet-600' },
  external: { Icon: Database, accent: 'text-emerald-600' },
};

export function NodePalettePanel({
  dsl,
  descriptors,
  connections,
  connectorDescriptors = [],
  activeInsertTarget,
  onPickNode,
  onPickConnection,
  onSetDraggingSource,
}: NodePalettePanelProps) {
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const connectorDescriptorMap = useMemo(() => {
    const map = new Map<string, ConnectorDescriptor>();
    for (const d of connectorDescriptors) {
      map.set(d.providerCode, d);
    }
    return map;
  }, [connectorDescriptors]);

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

  const filteredConnections = useMemo(() => {
    if (!query) return connections;
    return connections.filter(
      (conn) =>
        conn.name.toLowerCase().includes(query) ||
        conn.code.toLowerCase().includes(query) ||
        conn.providerType.toLowerCase().includes(query),
    );
  }, [connections, query]);

  const groups = useMemo<PaletteGroup[]>(() => {
    const map = new Map<
      string,
      { key: string; label: string; Icon: typeof Layers; accent: string; items: NodeDescriptorDto[] }
    >();
    for (const d of descriptors) {
      if (d.isAnchored || d.type === 'connector_invoke') continue;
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
    const nodeGroups = Array.from(map.values()).filter((g) => !isSearching || g.items.length > 0);
    const groups: PaletteGroup[] = nodeGroups.map((g) => ({ ...g, kind: 'nodes' as const }));
    if (!isSearching || filteredConnections.length > 0) {
      groups.push({
        kind: 'connections',
        key: 'connectors',
        label: '连接器',
        Icon: PlugZap,
        accent: 'text-emerald-600',
        items: filteredConnections,
      });
    }
    return groups;
  }, [descriptors, filteredConnections, isSearching, query]);

  const groupKeys = [...categoryKeys, 'connectors'];
  const allExpanded = groupKeys.every((key) => !collapsed[key]);

  const toggleAll = () => {
    const nextCollapsed = allExpanded;
    const nextState: Record<string, boolean> = {};
    for (const key of groupKeys) nextState[key] = nextCollapsed;
    setCollapsed(nextState);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-card">
      <div className="flex shrink-0 items-center gap-1.5 border-b border-border px-3 py-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            size="sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索节点或连接器..."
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
                        {grp.kind === 'nodes'
                          ? grp.items.map((item) => {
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
                                      <Badge
                                        variant="info"
                                        className="shrink-0 group-hover:bg-primary group-hover:text-primary-foreground"
                                      >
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
                            })
                          : grp.items.length === 0
                            ? (
                                <div className="rounded-md border border-dashed border-border px-2.5 py-4 text-center text-[11px] leading-relaxed text-muted-foreground">
                                  暂无已配置连接器
                                  <br />
                                  <Link to="/connections" className="font-medium text-primary hover:underline">
                                    前往连接中心新建
                                  </Link>
                                </div>
                              )
                            : grp.items.map((conn) => {
                                const visual = getConnectionProviderVisual(conn.providerType);
                                const check = activeInsertTarget
                                  ? canDropNode(
                                      dsl,
                                      { kind: 'palette', nodeType: 'connector_invoke' },
                                      activeInsertTarget,
                                    )
                                  : { allowed: true };

                                return (
                                  <div
                                    key={conn.code}
                                    draggable
                                    onDragStart={(e) => {
                                      e.dataTransfer.setData('application/apicenter-connection', conn.code);
                                      e.dataTransfer.effectAllowed = 'copy';
                                      onSetDraggingSource({
                                        kind: 'palette',
                                        nodeType: 'connector_invoke',
                                        connectionCode: conn.code,
                                      });
                                    }}
                                    onDragEnd={() => onSetDraggingSource(null)}
                                    onClick={() => {
                                      if (activeInsertTarget && check.allowed) {
                                        onPickConnection(conn);
                                      }
                                    }}
                                    onDoubleClick={() => {
                                      if (!activeInsertTarget) {
                                        onPickConnection(conn);
                                      }
                                    }}
                                    title={
                                      activeInsertTarget
                                        ? check.allowed
                                          ? `点击插入「${conn.name}」到激活位置`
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

                                    <ConnectorIconBadge
                                      providerCode={conn.providerType}
                                      icon={connectorDescriptorMap.get(conn.providerType)?.icon}
                                      size="sm"
                                      showTag={false}
                                      className="h-7 w-7 rounded-md"
                                    />

                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1.5">
                                        <span className="truncate text-xs font-semibold text-foreground">
                                          {conn.name}
                                        </span>
                                        <Badge
                                          variant="secondary"
                                          className="shrink-0 px-1 py-0 font-mono text-[9px] leading-4"
                                        >
                                          {visual.shortTag}
                                        </Badge>
                                      </div>
                                      <div className="truncate text-[10.5px] text-muted-foreground">
                                        {conn.code} · {visual.label}
                                      </div>
                                    </div>

                                    {activeInsertTarget ? (
                                      check.allowed && (
                                        <Badge
                                          variant="info"
                                          className="shrink-0 group-hover:bg-primary group-hover:text-primary-foreground"
                                        >
                                          插入
                                        </Badge>
                                      )
                                    ) : (
                                      <div className="flex shrink-0 items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onPickConnection(conn);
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
