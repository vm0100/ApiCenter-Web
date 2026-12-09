import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Code2,
  FileText,
  KeyRound,
  PanelLeftClose,
  PanelLeftOpen,
  PlugZap,
  Settings,
  SlidersHorizontal,
  Workflow,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

interface NavChild {
  to: string;
  label: string;
  icon: LucideIcon;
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
  { id: 'executions', to: '/executions', matchPrefix: '/executions', label: '运行回放与调度', icon: Activity },
  {
    id: 'system',
    label: '系统设置',
    icon: Settings,
    children: [
      { to: '/settings/runtime', label: '参数设置', icon: Wrench },
      { to: '/settings/audit-logs', label: '操作日志', icon: FileText },
      { to: '/variables', label: '全局变量', icon: SlidersHorizontal },
      { to: '/api-keys', label: '开放 API Key', icon: KeyRound },
    ],
  },
];

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();

  const isInSystemGroup =
    location.pathname.startsWith('/settings') ||
    location.pathname.startsWith('/variables') ||
    location.pathname.startsWith('/api-keys');

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    system: isInSystemGroup,
  });

  useEffect(() => {
    if (isInSystemGroup) {
      setOpenGroups((prev) => (prev.system ? prev : { ...prev, system: true }));
    }
  }, [isInSystemGroup]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#f8fafc] text-slate-800">
      <aside
        className={`flex shrink-0 flex-col border-r border-slate-200 bg-white transition-[width] duration-150 ${
          collapsed ? 'w-14' : 'w-52'
        }`}
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 px-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#2563eb] text-white">
              <Workflow className="h-4 w-4" />
            </div>
            {!collapsed && (
              <span className="truncate text-sm font-semibold tracking-tight text-slate-900">ApiCenter</span>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              title="收起导航栏"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-2.5">
          {NAV_TREE.map((item) => {
            const Icon = item.icon;
            if (item.children) {
              const isOpen = Boolean(openGroups[item.id]);
              const hasActiveChild = item.children.some((c) => location.pathname.startsWith(c.to));
              return (
                <div key={item.id} className="space-y-0.5">
                  <button
                    type="button"
                    title={collapsed ? item.label : undefined}
                    onClick={() => {
                      if (collapsed) {
                        setCollapsed(false);
                        setOpenGroups((prev) => ({ ...prev, [item.id]: true }));
                      } else {
                        setOpenGroups((prev) => ({ ...prev, [item.id]: !prev[item.id] }));
                      }
                    }}
                    className={`flex w-full items-center rounded-md py-2 text-xs font-medium transition-colors ${
                      collapsed ? 'justify-center px-0' : 'justify-between px-2.5'
                    } ${
                      hasActiveChild
                        ? 'text-[#2563eb] hover:bg-blue-50/60'
                        : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!collapsed &&
                      (isOpen ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      ))}
                  </button>

                  {!collapsed && isOpen && (
                    <div className="space-y-0.5 pl-4">
                      {item.children.map((child) => {
                        const ChildIcon = child.icon;
                        return (
                          <NavLink
                            key={child.to}
                            to={child.to}
                            className={({ isActive }) =>
                              `flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                isActive
                                  ? 'bg-blue-50 text-[#2563eb]'
                                  : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                              }`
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

            return (
              <NavLink
                key={item.id}
                to={item.to!}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) => {
                  const active =
                    isActive ||
                    (item.matchPrefix ? location.pathname.startsWith(item.matchPrefix) : false);
                  return `flex items-center rounded-md py-2 text-xs font-medium transition-colors ${
                    collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'
                  } ${
                    active
                      ? 'bg-blue-50 text-[#2563eb]'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  }`;
                }}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        {collapsed && (
          <div className="flex items-center justify-center border-t border-slate-200 py-2.5">
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              title="展开导航栏"
            >
              <PanelLeftOpen className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </aside>

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white">{children}</main>
    </div>
  );
}
