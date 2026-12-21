import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Trash2,
} from 'lucide-react';
import { createFlowGroup, deleteFlowGroup, updateFlowGroup } from '../api';
import { Button } from '@/app/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/shared/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/app/shared/components/ui/dropdown-menu';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { buildFlowGroupPathOptions, getSubtreeFlowCount } from '@/app/shared/lib/flowUtils';
import { toast } from '@/app/shared/lib/toast';
import { cn } from '@/app/shared/lib/utils';
import type { FlowGroupDto } from '@/app/shared/types/apicenter';

interface FlowGroupTreeProps {
  groups: FlowGroupDto[];
  selectedGroupId: string;
  onSelectGroup: (groupId: string) => void;
  onChanged: (options?: { deletedGroupId?: string }) => Promise<void> | void;
}

type GroupDialogState =
  | { mode: 'create'; parentId: string | null }
  | { mode: 'edit'; group: FlowGroupDto };

function findAncestorIds(tree: FlowGroupDto[], targetId: string): string[] {
  const walk = (nodes: FlowGroupDto[], trail: string[]): string[] | null => {
    for (const node of nodes) {
      if (node.groupId === targetId) return trail;
      const found = walk(node.children ?? [], [...trail, node.groupId]);
      if (found) return found;
    }
    return null;
  };
  return walk(tree, []) ?? [];
}

export function FlowGroupTree({
  groups,
  selectedGroupId,
  onSelectGroup,
  onChanged,
}: FlowGroupTreeProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [dialogState, setDialogState] = useState<GroupDialogState | null>(null);
  const [deletingGroup, setDeletingGroup] = useState<FlowGroupDto | null>(null);
  const [formName, setFormName] = useState('');
  const [formParentId, setFormParentId] = useState('');
  const [formSortOrder, setFormSortOrder] = useState('0');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const totalCount = useMemo(
    () => groups.reduce((sum, node) => sum + getSubtreeFlowCount(node), 0),
    [groups],
  );

  useEffect(() => {
    if (!selectedGroupId) return;
    const ancestors = findAncestorIds(groups, selectedGroupId);
    if (ancestors.length === 0) return;
    setExpandedIds((prev) => {
      if (ancestors.every((id) => prev.has(id))) return prev;
      const next = new Set(prev);
      for (const id of ancestors) next.add(id);
      return next;
    });
  }, [groups, selectedGroupId]);

  const parentOptions = useMemo(() => {
    const excludeId = dialogState?.mode === 'edit' ? dialogState.group.groupId : undefined;
    return [
      { value: '', label: '无（根分组）' },
      ...buildFlowGroupPathOptions(groups, excludeId),
    ];
  }, [groups, dialogState]);

  const toggleExpand = (groupId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const openCreateDialog = (parentId: string | null) => {
    setFormName('');
    setFormParentId(parentId ?? '');
    setFormSortOrder('0');
    setFormError(null);
    setDialogState({ mode: 'create', parentId });
  };

  const openEditDialog = (group: FlowGroupDto) => {
    setFormName(group.name);
    setFormParentId(group.parentId ?? '');
    setFormSortOrder(String(group.sortOrder));
    setFormError(null);
    setDialogState({ mode: 'edit', group });
  };

  const handleSubmit = async () => {
    const trimmedName = formName.trim();
    if (!trimmedName) {
      setFormError('请输入分组名称');
      return;
    }
    const parsedSort = Number(formSortOrder.trim() || '0');
    if (!Number.isInteger(parsedSort)) {
      setFormError('排序号必须为整数');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const parentId = formParentId || null;
      if (dialogState?.mode === 'edit') {
        await updateFlowGroup(dialogState.group.groupId, {
          name: trimmedName,
          parentId,
          sortOrder: parsedSort,
        });
        toast.success('编排分组已更新');
      } else {
        await createFlowGroup({
          name: trimmedName,
          parentId,
          sortOrder: parsedSort,
        });
        toast.success('编排分组已创建');
      }
      if (parentId) {
        setExpandedIds((prev) => {
          const next = new Set(prev);
          next.add(parentId);
          return next;
        });
      }
      setDialogState(null);
      await onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingGroup) return;
    setSubmitting(true);
    try {
      await deleteFlowGroup(deletingGroup.groupId);
      const deletedGroupId = deletingGroup.groupId;
      setDeletingGroup(null);
      toast.success(`已删除分组「${deletingGroup.name}」`);
      await onChanged({ deletedGroupId });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setDeletingGroup(null);
    } finally {
      setSubmitting(false);
    }
  };

  const renderNodes = (nodes: FlowGroupDto[], depth: number) =>
    nodes.map((node) => {
      const children = node.children ?? [];
      const hasChildren = children.length > 0;
      const isExpanded = expandedIds.has(node.groupId);
      const isSelected = selectedGroupId === node.groupId;
      const subtreeCount = getSubtreeFlowCount(node);
      const FolderIcon = hasChildren && isExpanded ? FolderOpen : Folder;

      return (
        <div key={node.groupId}>
          <div
            style={{ paddingLeft: `${4 + depth * 12}px` }}
            className={cn(
              'group flex h-8 w-full items-center gap-0.5 rounded-md pr-1 text-xs transition-colors',
              isSelected
                ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                : 'text-foreground hover:bg-muted/70',
            )}
          >
            {hasChildren ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleExpand(node.groupId);
                }}
                className="flex h-5 w-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                aria-label={isExpanded ? `收起${node.name}` : `展开${node.name}`}
              >
                {isExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
            ) : (
              <span className="h-5 w-4 shrink-0" />
            )}

            <button
              type="button"
              onClick={() => onSelectGroup(node.groupId)}
              className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left"
              title={node.name}
            >
              <FolderIcon className="h-3.5 w-3.5 shrink-0 opacity-80" />
              <span className="truncate">{node.name}</span>
            </button>

            <span className="shrink-0 px-1 font-mono text-[11px] opacity-70 tabular-nums">
              {subtreeCount}
            </span>

            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={(e) => e.stopPropagation()}
                    className={cn(
                      'h-5 w-5 shrink-0 transition-opacity',
                      isSelected
                        ? 'opacity-80 hover:opacity-100'
                        : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100',
                    )}
                    title={`${node.name} 操作`}
                    aria-label={`${node.name} 操作`}
                  />
                }
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-36">
                <DropdownMenuItem onClick={() => openCreateDialog(node.groupId)}>
                  <FolderPlus className="h-3.5 w-3.5" />
                  新建子分组
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => openEditDialog(node)}>
                  <Pencil className="h-3.5 w-3.5" />
                  编辑分组
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => setDeletingGroup(node)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  删除分组
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {hasChildren && isExpanded && (
            <div className="mt-0.5 space-y-0.5">{renderNodes(children, depth + 1)}</div>
          )}
        </div>
      );
    });

  return (
    <>
      <div className="mb-1.5 flex items-center justify-between px-2">
        <span className="text-[11px] font-semibold text-muted-foreground">编排分组</span>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={() => openCreateDialog(null)}
          title="新建根分组"
          aria-label="新建根分组"
        >
          <FolderPlus className="h-3.5 w-3.5" />
        </Button>
      </div>

      <Button
        type="button"
        variant="ghost"
        onClick={() => onSelectGroup('')}
        className={cn(
          'h-8 w-full justify-between px-2.5 font-medium',
          selectedGroupId === ''
            ? 'bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
            : 'text-foreground',
        )}
      >
        <span className="flex items-center gap-2 truncate">
          <Folder className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">全部编排</span>
        </span>
        <span className="font-mono text-[11px] opacity-70 tabular-nums">{totalCount}</span>
      </Button>

      <ScrollArea className="mt-0.5 min-h-0 flex-1">
        <div className="space-y-0.5">{renderNodes(groups, 0)}</div>
      </ScrollArea>

      <Dialog
        open={dialogState !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDialogState(null);
            setFormError(null);
          }
        }}
      >
        <DialogContent className="w-full sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {dialogState?.mode === 'edit' ? '编辑编排分组' : '新建编排分组'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 px-5 py-4">
            <div className="space-y-1.5">
              <Label htmlFor="flow-group-name">分组名称</Label>
              <Input
                id="flow-group-name"
                autoFocus
                className="w-full"
                aria-invalid={Boolean(formError)}
                value={formName}
                onChange={(e) => {
                  setFormName(e.target.value);
                  if (formError) setFormError(null);
                }}
                onKeyDown={(e) => e.key === 'Enter' && void handleSubmit()}
                placeholder="输入分组名称"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="flow-group-parent">父分组</Label>
              <SelectField
                id="flow-group-parent"
                className="w-full"
                value={formParentId}
                onValueChange={setFormParentId}
                options={parentOptions}
                ariaLabel="父分组"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="flow-group-sort">排序号</Label>
              <Input
                id="flow-group-sort"
                type="number"
                className="w-full"
                value={formSortOrder}
                onChange={(e) => {
                  setFormSortOrder(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="0"
              />
            </div>

            {formError && <p className="text-[11px] text-destructive">{formError}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialogState(null)}>
              取消
            </Button>
            <Button type="button" disabled={submitting} onClick={() => void handleSubmit()}>
              确定
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deletingGroup !== null}
        onOpenChange={(open) => {
          if (!open) setDeletingGroup(null);
        }}
      >
        <DialogContent className="w-full sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>删除编排分组</DialogTitle>
            <DialogDescription>
              确定要删除分组「{deletingGroup?.name ?? ''}」吗？分组下存在子分组或编排时将无法删除。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeletingGroup(null)}>
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={submitting}
              onClick={() => void handleConfirmDelete()}
            >
              删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
