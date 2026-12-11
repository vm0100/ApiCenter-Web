import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  timingSafeStringEqual,
  verifySecretHash,
  type ApiCenterStore,
} from '../store.ts';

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

export function getEffectiveAdminSecretSource(store: ApiCenterStore): {
  mode: 'env' | 'stored' | 'none';
  envValue?: string;
} {
  const envSecret = process.env.APICENTER_ADMIN_SECRET?.trim();
  if (envSecret) return { mode: 'env', envValue: envSecret };
  if (store.adminSecret.hash) return { mode: 'stored' };
  return { mode: 'none' };
}

export function requireAdminAuth(store: ApiCenterStore) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const source = getEffectiveAdminSecretSource(store);
    if (source.mode === 'none') {
      next();
      return;
    }

    const provided = req.header('X-Admin-Secret')?.trim();
    if (!provided) {
      sendApiError(res, 401, 'AUTH_ADMIN_SECRET_MISSING', '缺少 X-Admin-Secret 管理密钥');
      return;
    }

    const valid =
      source.mode === 'env'
        ? timingSafeStringEqual(provided, source.envValue!)
        : verifySecretHash(provided, store.adminSecret.hash!);

    if (!valid) {
      sendApiError(res, 401, 'AUTH_ADMIN_SECRET_INVALID', '管理密钥校验失败');
      return;
    }
    next();
  };
}
