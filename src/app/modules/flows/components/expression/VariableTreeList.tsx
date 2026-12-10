import { useState } from 'react';
import { ChevronDown, ChevronRight, Lock } from 'lucide-react';
import { cn } from '@/app/shared/lib/utils';
import type { VariableTreeNode } from '@/app/shared/types/apicenter';

export function findVariableTrailByPath(
  nodes: VariableTreeNode[],
  targetPath: string,
): VariableTreeNode[] | null {
  for (const node of nodes) {
    if (node.path === targetPath) return [node];
    if (node.children) {
      const childTrail = findVariableTrailByPath(node.children, targetPath);
      if (childTrail) return [node, ...childTrail];
    }
  }
  return null;
}

export function filterVariableTree(
  nodes: VariableTreeNode[],
  query: string,
): VariableTreeNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;
  const out: VariableTreeNode[] = [];
  for (const node of nodes) {
    const selfMatches =
      node.label.toLowerCase().includes(q) ||
      node.path.toLowerCase().includes(q) ||
      node.key.toLowerCase().includes(q);
    const matchedChildren = node.children ? filterVariableTree(node.children, q) : [];
    if (selfMatches || matchedChildren.length > 0) {
      out.push({
        ...node,
        children: matchedChildren.length > 0 ? matchedChildren : node.children,
      });
    }
  }
  return out;
}

export function VariableTreeList({
  nodes,
  depth = 0,
  onSelect,
  forceExpand,
  selectedPath,
  isSelectable,
}: {
  nodes: VariableTreeNode[];
  depth?: number;
  onSelect: (path: string) => void;
  forceExpand: boolean;
  selectedPath?: string;
  isSelectable?: (node: VariableTreeNode) => boolean;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  return (
    <div>
      {nodes.map((node) => {
        const hasChildren = Boolean(node.children && node.children.length > 0);
        const isExpanded = forceExpand || !collapsed[node.path];
        const selectable = isSelectable ? isSelectable(node) : true;
        const isSelected = selectable && selectedPath !== undefined && node.path === selectedPath;
        const handleRowClick = () => {
          if (selectable) {
            onSelect(node.path);
          } else if (hasChildren) {
            setCollapsed((prev) => ({ ...prev, [node.path]: !prev[node.path] }));
          }
        };
        return (
          <div key={node.path}>
            <div
              onClick={handleRowClick}
              className={cn(
                'group flex cursor-pointer items-center gap-1 rounded px-2 py-1.5',
                selectable ? 'hover:bg-primary/5' : 'hover:bg-muted/60',
                isSelected && 'bg-primary/10',
              )}
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
            >
              {hasChildren ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCollapsed((prev) => ({ ...prev, [node.path]: !prev[node.path] }));
                  }}
                  className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {isExpanded ? (
                    <ChevronDown className="h-3 w-3" />
                  ) : (
                    <ChevronRight className="h-3 w-3" />
                  )}
                </button>
              ) : (
                <span className="h-4 w-4 shrink-0" />
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleRowClick();
                }}
                className="flex min-w-0 flex-1 items-baseline gap-1.5 text-left"
              >
                {node.isSecret && <Lock className="h-2.5 w-2.5 shrink-0 text-amber-500" />}
                <span
                  className={cn(
                    'truncate text-xs',
                    selectable
                      ? isSelected
                        ? 'font-medium text-primary'
                        : 'text-foreground group-hover:text-primary'
                      : 'font-medium text-muted-foreground',
                  )}
                >
                  {node.label}
                </span>
                {selectable && (
                  <span className="shrink-0 font-mono text-[10.5px] italic text-muted-foreground">
                    {node.dataType}
                  </span>
                )}
              </button>
            </div>
            {hasChildren && isExpanded && node.children && (
              <VariableTreeList
                nodes={node.children}
                depth={depth + 1}
                onSelect={onSelect}
                forceExpand={forceExpand}
                selectedPath={selectedPath}
                isSelectable={isSelectable}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
