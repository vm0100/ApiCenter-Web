import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { ApiCenterStore, MockUserRecord } from '../store.ts';

export const AUTH_COOKIE_NAME = 'apicenter.auth';

export const ROLE_DESCRIPTORS = [
  {
    name: 'SuperAdmin',
    displayName: '超级管理员',
    description: '拥有控制面全部权限，含用户权限管理、系统设置与全部资产编排操作。',
    isSystem: true,
    permissions: ['ControlPlane.Read', 'ControlPlane.WriteAssets', 'ControlPlane.ManageSystem'],
  },
  {
    name: 'Developer',
    displayName: '开发者',
    description: '可查看与编排流程、连接、脚本、变量、定时任务及 OAuth 客户端。',
    isSystem: true,
    permissions: ['ControlPlane.Read', 'ControlPlane.WriteAssets'],
  },
  {
    name: 'Viewer',
    displayName: '只读成员',
    description: '仅可查看控制面资产、运行回放、系统设置与操作日志。',
    isSystem: true,
    permissions: ['ControlPlane.Read'],
  },
] as const;

export function getPermissionsForRoles(roles: string[]): string[] {
  const perms = new Set<string>();
  for (const role of roles) {
    const desc = ROLE_DESCRIPTORS.find((d) => d.name === role);
    if (desc) {
      for (const p of desc.permissions) perms.add(p);
    }
  }
  return [...perms];
}

export function sendApiError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: unknown,
): void {
  res.status(status).json({
    code,
    message,
    traceId: `tr_${crypto.randomBytes(8).toString('hex')}`,
    ...(details !== undefined ? { details } : {}),
  });
}

export function parsePagination(req: Request): { page: number; pageSize: number } {
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(String(req.query.pageSize ?? '100'), 10) || 100));
  return { page, pageSize };
}

export function paginateItems<T>(items: T[], req: Request) {
  const { page, pageSize } = parsePagination(req);
  const start = (page - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    total: items.length,
    page,
    pageSize,
  };
}

export function readAuthCookie(req: Request): string | null {
  const header = req.header('Cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    if (key === AUTH_COOKIE_NAME) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return null;
}

export function resolveSessionUser(req: Request, store: ApiCenterStore): MockUserRecord | null {
  const token = readAuthCookie(req);
  if (!token) return null;
  const session = store.sessions.get(token);
  if (!session) return null;
  if (Date.parse(session.expiresAt) <= Date.now()) {
    store.sessions.delete(token);
    return null;
  }
  const user = store.users.find((u) => u.id === session.userId);
  if (!user || !user.isEnabled) {
    store.sessions.delete(token);
    return null;
  }
  return user;
}

export function requireAuthenticated(store: ApiCenterStore) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = resolveSessionUser(req, store);
    if (!user) {
      sendApiError(res, 401, 'AUTH_UNAUTHORIZED', '请先登录控制面。');
      return;
    }
    res.locals.currentUser = user;
    next();
  };
}

export function requireSuperAdmin(_req: Request, res: Response, next: NextFunction): void {
  const user = res.locals.currentUser as MockUserRecord | undefined;
  if (!user || !user.roles.includes('SuperAdmin')) {
    sendApiError(res, 403, 'AUTH_FORBIDDEN', '当前账号无权执行此操作。');
    return;
  }
  next();
}

export function revokeUserSessions(store: ApiCenterStore, userId: string, exceptToken?: string): void {
  for (const [token, session] of store.sessions.entries()) {
    if (session.userId === userId && token !== exceptToken) {
      store.sessions.delete(token);
    }
  }
}
