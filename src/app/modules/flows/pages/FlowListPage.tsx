import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Activity,
  Clock,
  Copy,
  Folder,
  FolderPlus,
  Globe,
  History,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  cloneFlow,
  createFlowGroup,
  deleteFlow,
  listFlowGroups,
  listFlows,
  withdrawFlow,
} from '../api';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Card, CardContent, CardFooter } from '@/app/shared/components/ui/card';
import {
  Dialog,
  DialogContent,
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
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { Separator } from '@/app/shared/components/ui/separator';
import { flattenFlowGroups } from '@/app/shared/lib/flowUtils';
import { toast } from '@/app/shared/lib/toast';
import { cn } from '@/app/shared/lib/utils';
import type { FlowGroupDto, FlowSummaryDto } from '@/app/shared/types/apicenter';

function getFlowVisual(triggerType: FlowSummaryDto['triggerType']) {
  if (triggerType === 'cron') {
    return {
      shortTag: 'CRON',
      bgClass: 'bg-amber-600 text-white',
      Icon: Clock,
    };
  }
  return {
    shortTag: 'HTTP',
    bgClass: 'bg-primary text-primary-foreground',
    Icon: Globe,
  };
}

function getFlowEntrypoint(flow: FlowSummaryDto): string {
  if (flow.triggerType === 'api') {
    if (flow.publishedHttpMethod && flow.publishedNormalizedPath) {
      return `${flow.publishedHttpMethod} ${flow.publishedNormalizedPath}`;
    }
    return '未发布路由';
  }
  return flow.publishedCronExpression ?? '未发布定时计划';
}

export function FlowListPage() {
  const navigate = useNavigate();
  const [groups, setGroups] = useState<FlowGroupDto[]>([]);
  const [flows, setFlows] = useState<FlowSummaryDto[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [triggerFilter, setTriggerFilter] = useState<string>('');
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(true);

  const [showGroupModal, setShowGroupModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [groupNameError, setGroupNameError] = useState<string | null>(null);

  const flowQuery = useMemo(
    () => ({
      pageSize: 100,
      groupId: selectedGroupId || undefined,
      triggerType: triggerFilter || undefined,
      keyword: keyword.trim() || undefined,
    }),
    [selectedGroupId, triggerFilter, keyword],
  );

  const loadFlows = useCallback(
    async (isActive: () => boolean = () => true) => {
      setLoading(true);
      try {
        const fRes = await listFlows(flowQuery);
        if (isActive()) setFlows(fRes.items);
      } catch (e) {
        if (isActive()) toast.error(e instanceof Error ? e.message : String(e));
      } finally {
        if (isActive()) setLoading(false);
      }
    },
    [flowQuery],
  );

  const reloadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [gList, fRes] = await Promise.all([listFlowGroups(), listFlows(flowQuery)]);
      setGroups(flattenFlowGroups(gList));
      setFlows(fRes.items);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [flowQuery]);

  useEffect(() => {
    let active = true;
    listFlowGroups()
      .then((gList) => {
        if (active) setGroups(flattenFlowGroups(gList));
      })
      .catch((e) => {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const delay = keyword ? 150 : 0;
    const timer = setTimeout(() => {
      void loadFlows(() => active);
    }, delay);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [keyword, loadFlows]);

  const openNewFlowCanvas = () => {
    navigate('/flows/new', { state: { groupId: selectedGroupId } });
  };

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) {
      setGroupNameError('请输入分组名称');
      return;
    }
    setGroupNameError(null);
    try {
      await createFlowGroup(newGroupName.trim());
      setNewGroupName('');
      setShowGroupModal(false);
      toast.success('编排分组已创建');
      reloadAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const handleClone = async (flow: FlowSummaryDto) => {
    try {
      const suffix = Date.now().toString().slice(-4);
      const baseSlug = flow.code.replace(/[^a-zA-Z0-9_-]/g, '_');
      const safePrefix = /^[a-zA-Z]/.test(baseSlug) ? baseSlug : `flow_${baseSlug}`;
      const newCode = `${safePrefix.slice(0, 52)}_copy_${suffix}`;
      const nextName = `${flow.name}_副本_${suffix}`;
      const cloned = await cloneFlow(flow.flowId, {
        newCode,
        newName: nextName,
        groupId: flow.groupId,
      });
      toast.success(`已克隆编排「${nextName}」`);
      navigate(`/flows/${cloned.flowId}/editor`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const handleWithdraw = async (flow: FlowSummaryDto) => {
    try {
      await withdrawFlow(flow.flowId);
      toast.success(`编排「${flow.name}」已撤回下线`);
      reloadAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const handleDelete = async (flow: FlowSummaryDto) => {
    try {
      await deleteFlow(flow.flowId);
      toast.success(`已删除编排「${flow.name}」`);
      reloadAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const totalCount = groups.reduce((s, g) => s + g.flowCount, 0);

  const triggerFilterOptions = useMemo(
    () => [
      { value: '', label: `全部触发模式 (${totalCount})` },
      { value: 'api', label: 'HTTP 接口' },
      { value: 'cron', label: 'Cron 定时任务' },
    ],
    [totalCount],
  );

  return (
    <div className="flex h-full w-full flex-col bg-background">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="text-sm font-semibold whitespace-nowrap text-foreground">服务编排</h1>
          <Separator orientation="vertical" className="h-4" />
          <SelectField
            value={triggerFilter}
            onValueChange={setTriggerFilter}
            options={triggerFilterOptions}
            ariaLabel="筛选触发模式"
            className="w-40 border-transparent bg-transparent font-medium text-muted-foreground shadow-none hover:border-border hover:bg-muted/60"
          />
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索编排名称"
              className="w-56 pl-8"
            />
          </div>

          <Button type="button" onClick={openNewFlowCanvas}>
            <Plus className="h-3.5 w-3.5" />
            新建编排
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="flex w-52 shrink-0 flex-col border-r border-border bg-card p-2.5">
          <div className="mb-1.5 flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold text-muted-foreground">编排分组</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => setShowGroupModal(true)}
              title="新建分组"
              aria-label="新建分组"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </Button>
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setSelectedGroupId('')}
            className={cn(
              'h-8 w-full justify-between px-2.5 font-medium',
              selectedGroupId === ''
                ? 'bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                : 'text-foreground',
            )}
          >
            <span className="flex items-center gap-2 truncate">
              <Folder className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">全部分组</span>
            </span>
            <span className="font-mono text-[11px] opacity-70 tabular-nums">{totalCount}</span>
          </Button>
          <ScrollArea className="mt-0.5 min-h-0 flex-1">
            <div className="space-y-0.5">
              {groups.map((g) => (
                <Button
                  key={g.groupId}
                  type="button"
                  variant="ghost"
                  onClick={() => setSelectedGroupId(g.groupId)}
                  className={cn(
                    'h-8 w-full justify-between px-2.5 font-medium',
                    selectedGroupId === g.groupId
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                      : 'text-foreground',
                  )}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Folder className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{g.name}</span>
                  </span>
                  <span className="font-mono text-[11px] opacity-70 tabular-nums">{g.flowCount}</span>
                </Button>
              ))}
            </div>
          </ScrollArea>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
          <div className="min-h-0 flex-1 overflow-auto p-4">
            {loading ? (
              <Card className="flex h-full items-center justify-center text-xs text-muted-foreground">
                正在加载编排列表...
              </Card>
            ) : flows.length === 0 ? (
              <Card className="flex h-full flex-col items-center justify-center border-dashed text-xs text-muted-foreground">
                <p>暂无匹配的服务编排</p>
                <Button type="button" onClick={openNewFlowCanvas} className="mt-3">
                  新建编排
                </Button>
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {flows.map((f) => {
                  const visual = getFlowVisual(f.triggerType);
                  const Icon = visual.Icon;
                  const entrypoint = getFlowEntrypoint(f);
                  const hasActiveDraft = f.isPublished && f.hasDraftVersion;

                  return (
                    <Card
                      key={f.flowId}
                      size="sm"
                      onClick={() =>
                        navigate(`/flows/${f.flowId}/editor`, { state: { flowSummary: f } })
                      }
                      className="group cursor-pointer gap-0 py-0 transition-all hover:border-primary/40 hover:shadow-sm"
                    >
                      <CardContent className="flex items-center gap-3 p-4">
                        <div
                          className={cn(
                            'flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg',
                            visual.bgClass,
                          )}
                        >
                          <Icon className="h-4 w-4" />
                          <span className="mt-0.5 text-[9px] leading-none font-semibold opacity-95">
                            {visual.shortTag}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-semibold text-foreground group-hover:text-primary">
                            {f.name}
                          </div>
                          <div
                            className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground"
                            title={entrypoint}
                          >
                            {entrypoint}
                          </div>
                        </div>
                      </CardContent>

                      <CardFooter className="mt-auto justify-between gap-2 bg-card px-4 py-2 text-[11px]">
                        <div className="flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap">
                          {f.isPublished ? (
                            <Badge variant="success">已发布</Badge>
                          ) : (
                            <Badge variant="secondary">
                              {f.latestVersion > 0 ? '已撤回' : '未发布'}
                            </Badge>
                          )}
                          {hasActiveDraft && <Badge variant="warning">编辑中</Badge>}
                        </div>

                        <div onClick={(e) => e.stopPropagation()}>
                          <DropdownMenu>
                            <DropdownMenuTrigger
                              render={
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  title="更多操作"
                                  aria-label="更多操作"
                                />
                              }
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-36">
                              <DropdownMenuItem
                                onClick={() =>
                                  navigate(`/flows/${f.flowId}/runs`, { state: { flowSummary: f } })
                                }
                              >
                                <Activity className="h-3.5 w-3.5" />
                                运行轨迹
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() =>
                                  navigate(`/flows/${f.flowId}/versions`, {
                                    state: { flowSummary: f },
                                  })
                                }
                              >
                                <History className="h-3.5 w-3.5" />
                                发布记录
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onClick={() => handleClone(f)}>
                                <Copy className="h-3.5 w-3.5" />
                                克隆编排
                              </DropdownMenuItem>
                              {f.isPublished ? (
                                <DropdownMenuItem
                                  onClick={() => handleWithdraw(f)}
                                  className="text-amber-700 focus:text-amber-700"
                                >
                                  <Undo2 className="h-3.5 w-3.5" />
                                  撤回下线
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem variant="destructive" onClick={() => handleDelete(f)}>
                                  <Trash2 className="h-3.5 w-3.5" />
                                  删除编排
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </CardFooter>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      <Dialog
        open={showGroupModal}
        onOpenChange={(open) => {
          setShowGroupModal(open);
          if (!open) setGroupNameError(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>新建编排分组</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5 px-5 py-4">
            <Input
              autoFocus
              aria-invalid={Boolean(groupNameError)}
              value={newGroupName}
              onChange={(e) => {
                setNewGroupName(e.target.value);
                if (groupNameError) setGroupNameError(null);
              }}
              onKeyDown={(e) => e.key === 'Enter' && handleCreateGroup()}
              placeholder="输入分组名称"
            />
            {groupNameError && <p className="text-[11px] text-destructive">{groupNameError}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setShowGroupModal(false)}>
              取消
            </Button>
            <Button type="button" onClick={handleCreateGroup}>
              确定
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
