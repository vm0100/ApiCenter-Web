import { apiRequest } from '@/app/core/http/client';
import type { AuditLogDto, RuntimeSettingsDto } from '@/app/shared/types/apicenter';

export function getRuntimeSettings(): Promise<RuntimeSettingsDto> {
  return apiRequest<RuntimeSettingsDto>('/settings/runtime');
}

export function updateRuntimeSettings(
  payload: Partial<RuntimeSettingsDto>,
): Promise<RuntimeSettingsDto> {
  return apiRequest<RuntimeSettingsDto>('/settings/runtime', {
    method: 'PUT',
    body: payload,
  });
}

export function updateAdminSecret(
  currentSecret: string,
  newSecret: string,
): Promise<{ configured: boolean; updatedAt: string | null }> {
  return apiRequest<{ configured: boolean; updatedAt: string | null }>('/settings/admin-secret', {
    method: 'PUT',
    body: { currentSecret, newSecret },
  });
}

export function listAuditLogs(params?: {
  pageSize?: number;
  entityType?: string;
  entityCode?: string;
}): Promise<{ items: AuditLogDto[] }> {
  const qs = new URLSearchParams();
  qs.set('pageSize', String(params?.pageSize ?? 100));
  if (params?.entityType) qs.set('entityType', params.entityType);
  if (params?.entityCode) qs.set('entityCode', params.entityCode);
  return apiRequest<{ items: AuditLogDto[] }>(`/audit-logs?${qs.toString()}`);
}
