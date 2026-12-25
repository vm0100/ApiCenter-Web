import { useCallback, useEffect, useState } from 'react';
import { KeyRound, LockOpen, Pencil, Plus, Search, ShieldCheck, Trash2 } from 'lucide-react';
import {
  createUser,
  deleteUser,
  listRoles,
  listUsers,
  resetUserPassword,
  unlockUser,
  updateUser,
  type RoleAccountDto,
  type UserAccountDto,
} from '@/app/modules/users/api';
import { ResetPasswordDialog } from '@/app/modules/users/components/ResetPasswordDialog';
import { UserFormDialog } from '@/app/modules/users/components/UserFormDialog';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/app/shared/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/app/shared/components/ui/tabs';
import { toast } from '@/app/shared/lib/toast';
import { isSuperAdmin, useAuthStore } from '@/app/stores/authStore';

type UsersTab = 'users' | 'roles';

function formatTime(value: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleString();
}

export function UsersPage() {
  const currentUser = useAuthStore((s) => s.user);
  const canManage = isSuperAdmin(currentUser);

  const [activeTab, setActiveTab] = useState<UsersTab>('users');
  const [users, setUsers] = useState<UserAccountDto[]>([]);
  const [roles, setRoles] = useState<RoleAccountDto[]>([]);
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccountDto | null>(null);
  const [resetTarget, setResetTarget] = useState<UserAccountDto | null>(null);

  const loadData = useCallback(async (searchKeyword?: string) => {
    setLoading(true);
    try {
      const [userList, roleList] = await Promise.all([
        listUsers({ keyword: searchKeyword?.trim() || undefined }),
        listRoles(),
      ]);
      setUsers(userList);
      setRoles(roleList);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!canManage) {
      setLoading(false);
      return;
    }
    const timer = window.setTimeout(() => {
      void loadData(keyword);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [canManage, keyword, loadData]);

  const roleLabelMap = new Map(roles.map((r) => [r.name, r.displayName]));

  const handleSaveUser = async (payload: {
    userName: string;
    displayName: string;
    email: string | null;
    password: string;
    roles: string[];
    isEnabled: boolean;
  }) => {
    setSubmitting(true);
    try {
      if (editingUser) {
        await updateUser(editingUser.id, {
          displayName: payload.displayName,
          email: payload.email,
          roles: payload.roles,
          isEnabled: payload.isEnabled,
        });
        toast.success('用户已更新');
      } else {
        await createUser(payload);
        toast.success('用户已创建');
      }
      setFormOpen(false);
      setEditingUser(null);
      await loadData(keyword);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (userId: string, newPassword: string) => {
    setSubmitting(true);
    try {
      await resetUserPassword(userId, newPassword);
      setResetTarget(null);
      toast.success('密码已重置');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnlock = async (user: UserAccountDto) => {
    try {
      await unlockUser(user.id);
      toast.success(`已解除 ${user.userName} 的锁定`);
      await loadData(keyword);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDelete = async (user: UserAccountDto) => {
    if (!window.confirm(`确定删除用户 "${user.userName}" 吗？此操作不可撤销。`)) {
      return;
    }
    try {
      await deleteUser(user.id);
      toast.success('用户已删除');
      await loadData(keyword);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  if (!canManage) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-card text-muted-foreground">
        <ShieldCheck className="h-8 w-8 opacity-40" />
        <p className="text-sm font-medium text-foreground">无权访问用户与权限管理</p>
        <p className="text-xs">仅超级管理员可管理控制面账号与角色权限。</p>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col bg-card">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-5">
        <div className="flex h-full items-center gap-6">
          <h1 className="text-sm font-semibold whitespace-nowrap text-foreground">用户与权限</h1>
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as UsersTab)}
            className="h-full justify-center"
          >
            <TabsList
              variant="line"
              className="gap-5 group-data-[orientation=horizontal]/tabs:h-full"
            >
              <TabsTrigger value="users">用户列表</TabsTrigger>
              <TabsTrigger value="roles">角色权限</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {activeTab === 'users' && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setEditingUser(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            新建用户
          </Button>
        )}
      </header>

      {activeTab === 'users' ? (
        <div className="flex min-h-0 flex-1 flex-col p-5">
          <div className="mb-4 flex items-center gap-3">
            <div className="relative w-72">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜索用户名、显示名称或邮箱"
                className="h-8 pl-8 text-xs"
              />
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">用户名</TableHead>
                  <TableHead className="text-xs">显示名称</TableHead>
                  <TableHead className="text-xs">角色</TableHead>
                  <TableHead className="text-xs">状态</TableHead>
                  <TableHead className="text-xs">最近登录</TableHead>
                  <TableHead className="w-[180px] text-right text-xs">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-24 text-center text-xs text-muted-foreground">
                      加载中...
                    </TableCell>
                  </TableRow>
                ) : users.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="h-24 text-center text-xs text-muted-foreground">
                      暂无匹配用户
                    </TableCell>
                  </TableRow>
                ) : (
                  users.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell className="text-xs font-medium">
                        {user.userName}
                        {user.id === currentUser?.id && (
                          <Badge variant="outline" className="ml-2 text-[10px]">
                            当前
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div>{user.displayName}</div>
                        {user.email && <div className="text-[11px] text-muted-foreground">{user.email}</div>}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="flex flex-wrap gap-1">
                          {user.roles.map((r) => (
                            <Badge key={r} variant="secondary" className="text-[11px]">
                              {roleLabelMap.get(r) ?? r}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="flex flex-wrap gap-1">
                          <Badge variant={user.isEnabled ? 'default' : 'outline'} className="text-[11px]">
                            {user.isEnabled ? '启用' : '禁用'}
                          </Badge>
                          {user.isLockedOut && (
                            <Badge variant="destructive" className="text-[11px]">
                              已锁定
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{formatTime(user.lastLoginAt)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            title="编辑用户"
                            onClick={() => {
                              setEditingUser(user);
                              setFormOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            title="重置密码"
                            onClick={() => setResetTarget(user)}
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </Button>
                          {user.isLockedOut && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              title="解除锁定"
                              onClick={() => void handleUnlock(user)}
                            >
                              <LockOpen className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {user.id !== currentUser?.id && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              title="删除用户"
                              className="text-destructive hover:text-destructive"
                              onClick={() => void handleDelete(user)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 p-5 md:grid-cols-3">
          {roles.map((role) => (
            <div key={role.name} className="rounded-xl border border-border bg-background p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-foreground">{role.displayName}</div>
                  <div className="text-xs text-muted-foreground">{role.name}</div>
                </div>
                <Badge variant="secondary" className="text-[11px]">
                  {role.userCount} 人
                </Badge>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{role.description}</p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {role.permissions.map((perm) => (
                  <Badge key={perm} variant="outline" className="font-mono text-[10px]">
                    {perm}
                  </Badge>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <UserFormDialog
        open={formOpen}
        editingUser={editingUser}
        roles={roles}
        submitting={submitting}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditingUser(null);
        }}
        onSubmit={handleSaveUser}
      />

      <ResetPasswordDialog
        user={resetTarget}
        submitting={submitting}
        onClose={() => setResetTarget(null)}
        onSubmit={handleResetPassword}
      />
    </div>
  );
}
