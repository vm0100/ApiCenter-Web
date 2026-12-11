import { apiRequest } from '@/app/core/http/client';
import type {
  ConnectionActionDto,
  ConnectionDto,
  ConnectionTestResultDto,
  ConnectionTypeOptionDto,
  SecretFieldPatch,
} from '@/app/shared/types/apicenter';

export function listConnectionTypes(): Promise<ConnectionTypeOptionDto[]> {
  return apiRequest<ConnectionTypeOptionDto[]>('/connection-types');
}

export function listConnections(params?: {
  pageSize?: number;
  kind?: string;
  keyword?: string;
}): Promise<{ items: ConnectionDto[] }> {
  const qs = new URLSearchParams();
  qs.set('pageSize', String(params?.pageSize ?? 100));
  if (params?.kind) qs.set('kind', params.kind);
  if (params?.keyword) qs.set('keyword', params.keyword);
  return apiRequest<{ items: ConnectionDto[] }>(`/connections?${qs.toString()}`);
}

export function getConnection(connectionId: string): Promise<ConnectionDto> {
  return apiRequest<ConnectionDto>(`/connections/${connectionId}`);
}

export function createConnection(payload: {
  code: string;
  name: string;
  providerType: string;
  groupName: string;
  description?: string | null;
  config: Record<string, unknown>;
  secrets: Record<string, SecretFieldPatch>;
}): Promise<ConnectionDto> {
  return apiRequest<ConnectionDto>('/connections', {
    method: 'POST',
    body: payload,
  });
}

export function updateConnection(
  connectionId: string,
  payload: Record<string, unknown>,
  rowVersion: number,
): Promise<ConnectionDto> {
  return apiRequest<ConnectionDto>(`/connections/${connectionId}`, {
    method: 'PUT',
    ifMatch: rowVersion,
    body: payload,
  });
}

export function deleteConnection(connectionId: string): Promise<void> {
  return apiRequest<void>(`/connections/${connectionId}`, { method: 'DELETE' });
}

export function testConnection(connectionId: string): Promise<ConnectionTestResultDto> {
  return apiRequest<ConnectionTestResultDto>(`/connections/${connectionId}/test`, {
    method: 'POST',
  });
}

export function listConnectionActions(connectionId: string): Promise<ConnectionActionDto[]> {
  return apiRequest<ConnectionActionDto[]>(`/connections/${connectionId}/actions`);
}

export function createConnectionAction(
  connectionId: string,
  payload: Record<string, unknown>,
): Promise<ConnectionActionDto> {
  return apiRequest<ConnectionActionDto>(`/connections/${connectionId}/actions`, {
    method: 'POST',
    body: payload,
  });
}

export function updateConnectionAction(
  connectionId: string,
  actionId: string,
  payload: Record<string, unknown>,
): Promise<ConnectionActionDto> {
  return apiRequest<ConnectionActionDto>(`/connections/${connectionId}/actions/${actionId}`, {
    method: 'PUT',
    body: payload,
  });
}

export function deleteConnectionAction(connectionId: string, actionId: string): Promise<void> {
  return apiRequest<void>(`/connections/${connectionId}/actions/${actionId}`, {
    method: 'DELETE',
  });
}
