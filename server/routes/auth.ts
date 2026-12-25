import crypto from 'node:crypto';
import { Router } from 'express';
import {
  appendAudit,
  hashSecret,
  verifySecretHash,
  type ApiCenterStore,
  type MockUserRecord,
} from '../store.ts';
import {
  AUTH_COOKIE_NAME,
  ROLE_DESCRIPTORS,
  getPermissionsForRoles,
  readAuthCookie,
  requireAuthenticated,
  requireSuperAdmin,
  revokeUserSessions,
  sendApiError,
} from './common.ts';

function toAuthUser(user: MockUserRecord) {
  return {
    id: user.id,
    userName: user.userName,
    displayName: user.displayName,
    email: user.email,
    roles: user.roles,
    permissions: getPermissionsForRoles(user.roles),
    lastLoginAt: user.lastLoginAt,
  };
}

function toUserResponse(user: MockUserRecord) {
  const isLockedOut = Boolean(user.lockoutEnd && Date.parse(user.lockoutEnd) > Date.now());
  return {
    id: user.id,
    userName: user.userName,
    displayName: user.displayName,
    email: user.email,
    isEnabled: user.isEnabled,
    isLockedOut,
    lockoutEnd: isLockedOut ? user.lockoutEnd : null,
    roles: user.roles,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt,
  };
}

function validatePasswordPolicy(password: string): boolean {
  return password.length >= 8 && /[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password);
}

export function createAuthRouter(store: ApiCenterStore): Router {
  const router = Router();
  const requireAuth = requireAuthenticated(store);

  router.post('/auth/login', (req, res) => {
    const userName = typeof req.body?.userName === 'string' ? req.body.userName.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!userName || !password) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '用户名和密码不能为空。');
      return;
    }

    const user = store.users.find((u) => u.userName.toLowerCase() === userName.toLowerCase());
    if (!user) {
      sendApiError(res, 401, 'AUTH_INVALID_CREDENTIALS', '用户名或密码错误。');
      return;
    }

    if (!user.isEnabled) {
      sendApiError(res, 403, 'AUTH_ACCOUNT_DISABLED', '账号已被禁用，请联系管理员。');
      return;
    }

    if (user.lockoutEnd && Date.parse(user.lockoutEnd) > Date.now()) {
      sendApiError(res, 423, 'AUTH_ACCOUNT_LOCKED', '账号因连续登录失败已临时锁定，请稍后再试。');
      return;
    }

    if (!verifySecretHash(password, user.passwordHash)) {
      user.failedLoginCount += 1;
      if (user.failedLoginCount >= 5) {
        user.lockoutEnd = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      }
      sendApiError(res, 401, 'AUTH_INVALID_CREDENTIALS', '用户名或密码错误。');
      return;
    }

    user.failedLoginCount = 0;
    user.lockoutEnd = null;
    user.lastLoginAt = new Date().toISOString();
    user.updatedAt = user.lastLoginAt;

    const token = crypto.randomBytes(24).toString('hex');
    const maxAgeMs = (req.body?.rememberMe ? 7 * 24 : 12) * 3600 * 1000;
    store.sessions.set(token, {
      token,
      userId: user.id,
      expiresAt: new Date(Date.now() + maxAgeMs).toISOString(),
    });

    res.setHeader(
      'Set-Cookie',
      `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(maxAgeMs / 1000)}`,
    );
    appendAudit(store, {
      entityType: 'user',
      entityId: user.id,
      entityCode: user.userName,
      action: 'login',
      detail: { userName: user.userName },
    });
    res.json(toAuthUser(user));
  });

  router.post('/auth/logout', requireAuth, (req, res) => {
    const token = readAuthCookie(req);
    if (token) store.sessions.delete(token);
    res.setHeader('Set-Cookie', `${AUTH_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    res.status(204).end();
  });

  router.get('/auth/me', requireAuth, (_req, res) => {
    const user = res.locals.currentUser as MockUserRecord;
    res.json(toAuthUser(user));
  });

  router.put('/auth/me/password', requireAuth, (req, res) => {
    const user = res.locals.currentUser as MockUserRecord;
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!currentPassword || !newPassword) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '当前密码和新密码不能为空。');
      return;
    }
    if (!verifySecretHash(currentPassword, user.passwordHash)) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '当前密码不正确。');
      return;
    }
    if (!validatePasswordPolicy(newPassword)) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '新密码至少 8 位且须包含大小写字母和数字。');
      return;
    }

    user.passwordHash = hashSecret(newPassword);
    user.updatedAt = new Date().toISOString();
    const currentToken = readAuthCookie(req) ?? undefined;
    revokeUserSessions(store, user.id, currentToken);
    appendAudit(store, {
      entityType: 'user',
      entityId: user.id,
      entityCode: user.userName,
      action: 'change_password',
      detail: { userName: user.userName },
    });
    res.status(204).end();
  });

  router.get('/roles', requireAuth, requireSuperAdmin, (_req, res) => {
    res.json(
      ROLE_DESCRIPTORS.map((d) => ({
        ...d,
        userCount: store.users.filter((u) => u.roles.includes(d.name)).length,
      })),
    );
  });

  router.get('/users', requireAuth, requireSuperAdmin, (req, res) => {
    const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim().toLowerCase() : '';
    const role = typeof req.query.role === 'string' ? req.query.role.trim() : '';
    const isEnabledParam = req.query.isEnabled;

    let items = store.users;
    if (keyword) {
      items = items.filter(
        (u) =>
          u.userName.toLowerCase().includes(keyword) ||
          u.displayName.toLowerCase().includes(keyword) ||
          (u.email ?? '').toLowerCase().includes(keyword),
      );
    }
    if (role) {
      items = items.filter((u) => u.roles.includes(role));
    }
    if (isEnabledParam === 'true' || isEnabledParam === 'false') {
      const enabled = isEnabledParam === 'true';
      items = items.filter((u) => u.isEnabled === enabled);
    }

    res.json(items.map(toUserResponse));
  });

  router.post('/users', requireAuth, requireSuperAdmin, (req, res) => {
    const userName = typeof req.body?.userName === 'string' ? req.body.userName.trim() : '';
    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const roles: string[] = Array.isArray(req.body?.roles)
      ? Array.from(new Set<string>(req.body.roles.map((r: unknown) => String(r).trim()).filter(Boolean)))
      : [];

    if (!userName || !displayName || !password || roles.length === 0) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '用户名、显示名称、密码和角色均为必填。');
      return;
    }
    if (!validatePasswordPolicy(password)) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '密码至少 8 位且须包含大小写字母和数字。');
      return;
    }
    if (store.users.some((u) => u.userName.toLowerCase() === userName.toLowerCase())) {
      sendApiError(res, 409, 'USER_ALREADY_EXISTS', `用户名 '${userName}' 已存在。`);
      return;
    }
    for (const r of roles) {
      if (!ROLE_DESCRIPTORS.some((d) => d.name === r)) {
        sendApiError(res, 404, 'ROLE_NOT_FOUND', `角色 '${r}' 不存在。`);
        return;
      }
    }

    const now = new Date().toISOString();
    const user: MockUserRecord = {
      id: crypto.randomUUID(),
      userName,
      displayName,
      email: typeof req.body?.email === 'string' && req.body.email.trim() ? req.body.email.trim() : null,
      passwordHash: hashSecret(password),
      isEnabled: req.body?.isEnabled !== false,
      failedLoginCount: 0,
      lockoutEnd: null,
      roles,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: null,
    };
    store.users.push(user);
    res.status(201).json(toUserResponse(user));
  });

  router.put('/users/:userId', requireAuth, requireSuperAdmin, (req, res) => {
    const actor = res.locals.currentUser as MockUserRecord;
    const user = store.users.find((u) => u.id === req.params.userId);
    if (!user) {
      sendApiError(res, 404, 'USER_NOT_FOUND', '用户不存在。');
      return;
    }

    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
    const roles: string[] = Array.isArray(req.body?.roles)
      ? Array.from(new Set<string>(req.body.roles.map((r: unknown) => String(r).trim()).filter(Boolean)))
      : [];
    const isEnabled = Boolean(req.body?.isEnabled);
    if (!displayName || roles.length === 0) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '显示名称和角色不能为空。');
      return;
    }
    if (actor.id === user.id && !isEnabled) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '不能禁用当前登录账号。');
      return;
    }
    if (actor.id === user.id && !roles.includes('SuperAdmin')) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '不能移除当前登录账号的超级管理员角色。');
      return;
    }

    const rolesChanged = JSON.stringify([...user.roles].sort()) !== JSON.stringify([...roles].sort());
    const enabledChanged = user.isEnabled !== isEnabled;
    user.displayName = displayName;
    user.email = typeof req.body?.email === 'string' && req.body.email.trim() ? req.body.email.trim() : null;
    user.roles = roles;
    user.isEnabled = isEnabled;
    user.updatedAt = new Date().toISOString();
    if (rolesChanged || enabledChanged) {
      revokeUserSessions(store, user.id);
    }
    res.json(toUserResponse(user));
  });

  router.post('/users/:userId/reset-password', requireAuth, requireSuperAdmin, (req, res) => {
    const user = store.users.find((u) => u.id === req.params.userId);
    if (!user) {
      sendApiError(res, 404, 'USER_NOT_FOUND', '用户不存在。');
      return;
    }
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!validatePasswordPolicy(newPassword)) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '新密码至少 8 位且须包含大小写字母和数字。');
      return;
    }
    user.passwordHash = hashSecret(newPassword);
    user.updatedAt = new Date().toISOString();
    revokeUserSessions(store, user.id);
    res.status(204).end();
  });

  router.post('/users/:userId/unlock', requireAuth, requireSuperAdmin, (req, res) => {
    const user = store.users.find((u) => u.id === req.params.userId);
    if (!user) {
      sendApiError(res, 404, 'USER_NOT_FOUND', '用户不存在。');
      return;
    }
    user.failedLoginCount = 0;
    user.lockoutEnd = null;
    user.updatedAt = new Date().toISOString();
    res.status(204).end();
  });

  router.delete('/users/:userId', requireAuth, requireSuperAdmin, (req, res) => {
    const actor = res.locals.currentUser as MockUserRecord;
    const idx = store.users.findIndex((u) => u.id === req.params.userId);
    if (idx < 0) {
      sendApiError(res, 404, 'USER_NOT_FOUND', '用户不存在。');
      return;
    }
    const target = store.users[idx];
    if (actor.id === target.id) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '不能删除当前登录账号。');
      return;
    }
    store.users.splice(idx, 1);
    revokeUserSessions(store, target.id);
    res.status(204).end();
  });

  return router;
}
