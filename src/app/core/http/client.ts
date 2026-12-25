import { appConfig } from '@/app/app.config';
import { useAuthStore } from '@/app/stores/authStore';

const API_BASE_PREFIX = appConfig.apiBasePrefix;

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

function formatIfMatchHeader(ifMatch: number | string): string {
  if (typeof ifMatch === 'number') {
    return `"v${ifMatch}"`;
  }
  const trimmed = ifMatch.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed;
  }
  return trimmed.startsWith('v') ? `"${trimmed}"` : `"v${trimmed}"`;
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  ifMatch?: number | string;
  basePrefix?: string;
  skipAuthRetry?: boolean;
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

  if (ifMatch !== undefined) {
    headers.set('If-Match', formatIfMatchHeader(ifMatch));
  }

  const response = await fetch(`${basePrefix}${path}`, {
    ...restInit,
    credentials: 'same-origin',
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
    if (!errBody.code || errBody.code === 'AUTH_UNAUTHORIZED') {
      const reauthenticated = await useAuthStore.getState().requestReauth();
      if (reauthenticated) {
        return apiRequest<T>(path, { ...options, _retried: true });
      }
    }
    throw new ApiError(
      errBody.code ?? 'AUTH_UNAUTHORIZED',
      errBody.message ?? '登录会话已失效，请重新登录',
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
