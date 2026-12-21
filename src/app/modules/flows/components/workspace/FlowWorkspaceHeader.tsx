import type { ReactNode, Ref } from 'react';
import { Link, useNavigate } from 'react-router';
import { Activity, ArrowLeft, Clock, Globe, History, Plus, Workflow } from 'lucide-react';
import { Button } from '@/app/shared/components/ui/button';
import { Separator } from '@/app/shared/components/ui/separator';

export type FlowWorkspaceTab = 'editor' | 'runs' | 'versions';

interface FlowWorkspaceHeaderProps {
  flowId: string;
  flowName: string;
  flowCode?: string;
  triggerType: 'api' | 'cron';
  isPublished: boolean;
  hasDraftVersion?: boolean;
  isDirty?: boolean;
  activeTab: FlowWorkspaceTab;
  hideWorkspaceTabs?: boolean;
  pendingTrigger?: boolean;
  loadingMeta?: boolean;
  rightActions?: ReactNode;
  actionsSlotRef?: Ref<HTMLDivElement>;
}

const TABS: Array<{ key: FlowWorkspaceTab; label: string; suffix: string; icon: typeof Workflow }> = [
  { key: 'editor', label: '编排画布', suffix: 'editor', icon: Workflow },
  { key: 'runs', label: '运行轨迹', suffix: 'runs', icon: Activity },
  { key: 'versions', label: '发布记录', suffix: 'versions', icon: History },
];

export function FlowWorkspaceHeader({
  flowId,
  flowName,
  triggerType,
  isPublished,
  hasDraftVersion = false,
  isDirty = false,
  activeTab,
  hideWorkspaceTabs = false,
  pendingTrigger = false,
  loadingMeta = false,
  rightActions,
  actionsSlotRef,
}: FlowWorkspaceHeaderProps) {
  const navigate = useNavigate();

  return (
    <header className="grid h-13 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b border-border bg-card px-3.5">
      <div className="flex min-w-0 items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => navigate('/flows')}
          className="text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回
        </Button>
        <Separator orientation="vertical" className="h-4" />
        {loadingMeta ? (
          <>
            <div className="h-7 w-7 shrink-0 animate-pulse rounded-md bg-muted" />
            <div className="min-w-0 space-y-1.5">
              <div className="h-3.5 w-32 animate-pulse rounded bg-muted" />
              <div className="h-2.5 w-16 animate-pulse rounded bg-muted/80" />
            </div>
          </>
        ) : (
          <>
            <div
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${
                pendingTrigger
                  ? 'border-dashed border-border bg-muted/40 text-muted-foreground'
                  : triggerType === 'api'
                    ? 'border-primary/25 bg-primary/10 text-primary'
                    : 'border-amber-200 bg-amber-50 text-amber-600'
              }`}
              title={
                pendingTrigger
                  ? '待选择触发方式'
                  : triggerType === 'api'
                    ? 'HTTP 接口编排'
                    : 'Cron 定时任务编排'
              }
            >
              {pendingTrigger ? (
                <Plus className="h-3.5 w-3.5" />
              ) : triggerType === 'api' ? (
                <Globe className="h-3.5 w-3.5" />
              ) : (
                <Clock className="h-3.5 w-3.5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-semibold text-foreground">
                  {flowName.trim() || '未命名编排'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] leading-tight">
                <span
                  className={`whitespace-nowrap font-medium ${
                    hideWorkspaceTabs
                      ? 'text-primary'
                      : isPublished
                        ? 'text-emerald-600'
                        : 'text-muted-foreground'
                  }`}
                >
                  {hideWorkspaceTabs ? '新建编排' : isPublished ? '已发布' : '未发布'}
                </span>
                {!hideWorkspaceTabs && isPublished && !hasDraftVersion && activeTab === 'editor' && (
                  <>
                    <span className="text-border">·</span>
                    <span className="whitespace-nowrap text-muted-foreground">只读</span>
                  </>
                )}
                {!hideWorkspaceTabs && isPublished && hasDraftVersion && (
                  <>
                    <span className="text-border">·</span>
                    <span className="whitespace-nowrap font-medium text-primary">编辑中</span>
                  </>
                )}
                {isDirty && (
                  <>
                    <span className="text-border">·</span>
                    <span className="whitespace-nowrap font-medium text-amber-600">未保存</span>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {hideWorkspaceTabs ? (
        <div />
      ) : (
        <nav
          aria-label="编排工作区视图"
          className="flex shrink-0 items-center gap-0.5 rounded-lg border border-border bg-muted/70 p-0.5"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <Link
                key={tab.key}
                to={`/flows/${flowId}/${tab.suffix}`}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1 text-xs transition-all ${
                  isActive
                    ? 'bg-card font-semibold text-primary shadow-2xs'
                    : 'font-medium text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </Link>
            );
          })}
        </nav>
      )}

      <div ref={actionsSlotRef} className="flex shrink-0 items-center justify-end gap-1.5">
        {rightActions}
      </div>
    </header>
  );
}
