import { appConfig } from '@/app/app.config';
import { useAuthStore } from '@/app/stores/authStore';

export const API_BASE_PREFIX = appConfig.apiBasePrefix;
export const MAX_PAGE_SIZE = appConfig.maxPageSize;

export function getAdminSecret(): string | null {
  return useAuthStore.getState().adminSecret;
}

export function setAdminSecret(secret: string, persistLocal = true): void {
  useAuthStore.getState().setSecret(secret, persistLocal);
}

export function clearAdminSecret(): void {
  useAuthStore.getState().clearSecret();
}

export class ApiError extends Error {
  code: string;
  status: number;
  traceId?: string;
  details?: unknown;

  constructor(code: string, message: string, status: number, traceId?: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.traceId = traceId;
    this.details = details;
  }
}

export function formatIfMatchHeader(ifMatch: number | string): string {
  if (typeof ifMatch === 'number') {
    return `"v${ifMatch}"`;
  }
  const trimmed = ifMatch.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed;
  }
  return trimmed.startsWith('v') ? `"${trimmed}"` : `"v${trimmed}"`;
}

const AUTH_UNLOCK_CODES = new Set([
  'AUTH_ADMIN_SECRET_MISSING',
  'AUTH_ADMIN_SECRET_INVALID',
]);

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  ifMatch?: number | string;
  basePrefix?: string;
  skipAuthRetry?: boolean;
  adminSecretOverride?: string;
  _retried?: boolean;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const {
    body,
    ifMatch,
    basePrefix = API_BASE_PREFIX,
    skipAuthRetry = false,
    adminSecretOverride,
    _retried = false,
    headers: initHeaders,
    ...restInit
  } = options;

  const headers = new Headers(initHeaders);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  let fetchBody: BodyInit | undefined;
  if (body !== undefined && body !== null) {
    if (
      body instanceof FormData ||
      body instanceof Blob ||
      body instanceof ArrayBuffer ||
      typeof body === 'string'
    ) {
      fetchBody = body;
      if (typeof body === 'string' && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
    } else {
      fetchBody = JSON.stringify(body);
      if (!headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
    }
  }

  const secret = adminSecretOverride ?? useAuthStore.getState().adminSecret;
  if (secret) {
    headers.set('X-Admin-Secret', secret);
  }
  if (ifMatch !== undefined) {
    headers.set('If-Match', formatIfMatchHeader(ifMatch));
  }

  const response = await fetch(`${basePrefix}${path}`, {
    ...restInit,
    headers,
    body: fetchBody,
  });

  if (response.status === 401 && !skipAuthRetry && !_retried) {
    const errBody = (await response.json().catch(() => ({}))) as {
      code?: string;
      message?: string;
      traceId?: string;
      details?: unknown;
    };
    if (!errBody.code || AUTH_UNLOCK_CODES.has(errBody.code)) {
      const unlocked = await useAuthStore.getState().requestUnlock();
      if (unlocked) {
        return apiRequest<T>(path, { ...options, _retried: true });
      }
    }
    throw new ApiError(
      errBody.code ?? 'AUTH_ADMIN_SECRET_MISSING',
      errBody.message ?? '管理密钥无效或未解锁',
      response.status,
      errBody.traceId,
      errBody.details,
    );
  }

  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as {
      code?: string;
      message?: string;
      traceId?: string;
      details?: unknown;
    };
    throw new ApiError(
      errBody.code ?? 'COMMON_INTERNAL_ERROR',
      errBody.message ?? `请求失败 (${response.status})`,
      response.status,
      errBody.traceId,
      errBody.details,
    );
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function verifyAdminSecret(candidateSecret: string) {
  return apiRequest<{ configured: boolean; updatedAt: string | null }>('/settings/admin-secret', {
    skipAuthRetry: true,
    adminSecretOverride: candidateSecret,
  });
}
