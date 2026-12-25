import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Code2,
  FileText,
  KeyRound,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  PlugZap,
  Settings,
  SlidersHorizontal,
  Users,
  Workflow,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { appConfig } from '@/app/app.config';
import { logout } from '@/app/core/auth/api';
import { Button } from '@/app/shared/components/ui/button';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { Separator } from '@/app/shared/components/ui/separator';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/app/shared/components/ui/tooltip';
import { cn } from '@/app/shared/lib/utils';
import { isSuperAdmin, useAuthStore } from '@/app/stores/authStore';

interface NavChild {
  to: string;
  label: string;
  icon: LucideIcon;
  superAdminOnly?: boolean;
}

interface NavGroupOrItem {
  id: string;
  label: string;
  icon: LucideIcon;
  to?: string;
  matchPrefix?: string;
  children?: NavChild[];
}

const NAV_TREE: NavGroupOrItem[] = [
  { id: 'flows', to: '/flows', matchPrefix: '/flows', label: '服务编排', icon: Workflow },
  { id: 'connections', to: '/connections', matchPrefix: '/connections', label: '连接中心', icon: PlugZap },
  { id: 'scripts', to: '/scripts/modules', matchPrefix: '/scripts', label: '共享脚本库', icon: Code2 },
  { id: 'executions', to: '/executions', matchPrefix: '/executions', label: '运行回放', icon: Activity },
  {
    id: 'system',
    label: '系统设置',
    icon: Settings,
    children: [
      { to: '/settings/runtime', label: '参数设置', icon: Wrench },
      { to: '/settings/audit-logs', label: '操作日志', icon: FileText },
      { to: '/variables', label: '全局变量', icon: SlidersHorizontal },
      { to: '/api-keys', label: '客户端', icon: KeyRound },
      { to: '/users', label: '用户与权限', icon: Users, superAdminOnly: true },
    ],
  },
];

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const clearUser = useAuthStore((s) => s.clearUser);
  const canManageSystem = isSuperAdmin(user);

  const handleLogout = async () => {
    try {
      await logout();
    } finally {
      clearUser();
      navigate('/login', { replace: true });
    }
  };

  const isInSystemGroup =
    location.pathname.startsWith('/settings') ||
    location.pathname.startsWith('/variables') ||
    location.pathname.startsWith('/api-keys') ||
    location.pathname.startsWith('/users');

  const [prevInSystemGroup, setPrevInSystemGroup] = useState(isInSystemGroup);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    system: isInSystemGroup,
  });

  if (isInSystemGroup !== prevInSystemGroup) {
    setPrevInSystemGroup(isInSystemGroup);
    if (isInSystemGroup && !openGroups.system) {
      setOpenGroups((prev) => ({ ...prev, system: true }));
    }
  }

  return (
    <div className="flex h-screen w-full min-w-[1024px] overflow-hidden bg-background text-foreground">
      <aside
        className={cn(
          'flex shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-150',
          collapsed ? 'w-14' : 'w-52',
        )}
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-sidebar-border px-3">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground">
              <Workflow className="h-4 w-4" />
            </div>
            {!collapsed && (
              <span className="truncate text-sm font-semibold tracking-tight text-foreground">
                {appConfig.appName}
              </span>
            )}
          </div>
          {!collapsed && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => setCollapsed(true)}
              title="收起导航栏"
              aria-label="收起导航栏"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>

        <ScrollArea className="min-h-0 flex-1">
          <nav className="space-y-0.5 px-2 py-2.5">
            {NAV_TREE.map((item) => {
              const Icon = item.icon;
              if (item.children) {
                const isOpen = Boolean(openGroups[item.id]);
                const hasActiveChild = item.children.some((c) => location.pathname.startsWith(c.to));
                const groupButton = (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      if (collapsed) {
                        setCollapsed(false);
                        setOpenGroups((prev) => ({ ...prev, [item.id]: true }));
                      } else {
                        setOpenGroups((prev) => ({ ...prev, [item.id]: !prev[item.id] }));
                      }
                    }}
                    className={cn(
                      'h-8 w-full font-medium',
                      collapsed ? 'justify-center px-0' : 'justify-between px-2.5',
                      hasActiveChild
                        ? 'text-sidebar-accent-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!collapsed &&
                      (isOpen ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      ))}
                  </Button>
                );

                return (
                  <div key={item.id} className="space-y-0.5">
                    {collapsed ? (
                      <Tooltip>
                        <TooltipTrigger render={groupButton} />
                        <TooltipContent side="right">{item.label}</TooltipContent>
                      </Tooltip>
                    ) : (
                      groupButton
                    )}

                    {!collapsed && isOpen && (
                      <div className="space-y-0.5 pl-4">
                        {item.children
                          .filter((child) => !child.superAdminOnly || canManageSystem)
                          .map((child) => {
                          const ChildIcon = child.icon;
                          return (
                            <NavLink
                              key={child.to}
                              to={child.to}
                              className={({ isActive }) =>
                                cn(
                                  'flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                                  isActive
                                    ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                                    : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                                )
                              }
                            >
                              <ChildIcon className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{child.label}</span>
                            </NavLink>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              const navLink = (
                <NavLink
                  key={item.id}
                  to={item.to!}
                  className={({ isActive }) => {
                    const active =
                      isActive ||
                      (item.matchPrefix ? location.pathname.startsWith(item.matchPrefix) : false);
                    return cn(
                      'flex items-center rounded-md py-2 text-xs font-medium transition-colors',
                      collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5',
                      active
                        ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                    );
                  }}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </NavLink>
              );

              if (collapsed) {
                return (
                  <Tooltip key={item.id}>
                    <TooltipTrigger render={navLink} />
                    <TooltipContent side="right">{item.label}</TooltipContent>
                  </Tooltip>
                );
              }

              return navLink;
            })}
          </nav>
        </ScrollArea>

        <Separator />
        <div className={cn('flex flex-col gap-1 p-2', collapsed && 'items-center')}>
          {collapsed ? (
            <>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={handleLogout}
                      aria-label="退出登录"
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                    </Button>
                  }
                />
                <TooltipContent side="right">退出登录</TooltipContent>
              </Tooltip>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => setCollapsed(false)}
                title="展开导航栏"
                aria-label="展开导航栏"
              >
                <PanelLeftOpen className="h-3.5 w-3.5" />
              </Button>
            </>
          ) : (
            <>
              {user && (
                <div className="px-2.5 py-1.5">
                  <div className="truncate text-xs font-medium text-foreground">
                    {user.displayName}
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">
                    {user.userName} · {user.roles.join(', ')}
                  </div>
                </div>
              )}
              <Button
                type="button"
                variant="ghost"
                onClick={() => void handleLogout()}
                className="h-8 w-full justify-start gap-2.5 px-2.5 font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span className="truncate">退出登录</span>
              </Button>
            </>
          )}
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-card">
        <Outlet />
      </main>
    </div>
  );
}
