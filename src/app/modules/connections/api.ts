import { apiRequest } from '@/app/core/http/client';
import type {
  ConnectionActionDto,
  ConnectionDto,
  ConnectionTestResultDto,
  ConnectorActionAnalysisResult,
  ConnectorActionDescriptor,
  ConnectorActionSummary,
  ConnectorDescriptor,
  ConnectorSelectOption,
  SecretFieldPatch,
} from '@/app/shared/types/apicenter';

let descriptorsCache: ConnectorDescriptor[] | null = null;
const availableActionsCache = new Map<string, ConnectorActionSummary[]>();
const actionSchemaCache = new Map<string, ConnectorActionDescriptor>();
const dynamicOptionsCache = new Map<string, ConnectorSelectOption[]>();

export function invalidateConnectorExtensionCaches(connectionCode?: string): void {
  if (!connectionCode) {
    availableActionsCache.clear();
    actionSchemaCache.clear();
    dynamicOptionsCache.clear();
    return;
  }

  availableActionsCache.delete(connectionCode);
  const prefix = `${connectionCode}::`;
  for (const key of Array.from(actionSchemaCache.keys())) {
    if (key.startsWith(prefix)) actionSchemaCache.delete(key);
  }
  for (const key of Array.from(dynamicOptionsCache.keys())) {
    if (key.startsWith(prefix)) dynamicOptionsCache.delete(key);
  }
}

export async function listConnectorDescriptors(forceRefresh = false): Promise<ConnectorDescriptor[]> {
  if (!forceRefresh && descriptorsCache) {
    return descriptorsCache;
  }
  const res = await apiRequest<ConnectorDescriptor[]>('/connectors/descriptors');
  descriptorsCache = res;
  return res;
}

export async function listAvailableConnectionActions(
  connectionCode: string,
  forceRefresh = false,
): Promise<ConnectorActionSummary[]> {
  if (!forceRefresh) {
    const cached = availableActionsCache.get(connectionCode);
    if (cached) return cached;
  }
  const res = await apiRequest<ConnectorActionSummary[]>(
    `/connections/${encodeURIComponent(connectionCode)}/actions/available`,
  );
  availableActionsCache.set(connectionCode, res);
  return res;
}

export async function getConnectionActionSchema(
  connectionCode: string,
  actionCode: string,
  forceRefresh = false,
): Promise<ConnectorActionDescriptor> {
  const cacheKey = `${connectionCode}::${actionCode}`;
  if (!forceRefresh) {
    const cached = actionSchemaCache.get(cacheKey);
    if (cached) return cached;
  }
  const res = await apiRequest<ConnectorActionDescriptor>(
    `/connections/${encodeURIComponent(connectionCode)}/actions/${encodeURIComponent(actionCode)}/schema`,
  );
  actionSchemaCache.set(cacheKey, res);
  return res;
}

export async function resolveConnectionOptions(
  connectionCode: string,
  optionKey: string,
  context?: Record<string, unknown> | null,
  forceRefresh = false,
): Promise<ConnectorSelectOption[]> {
  const contextKey = context ? JSON.stringify(context) : '';
  const cacheKey = `${connectionCode}::${optionKey}::${contextKey}`;
  if (!forceRefresh) {
    const cached = dynamicOptionsCache.get(cacheKey);
    if (cached) return cached;
  }
  const res = await apiRequest<ConnectorSelectOption[]>(
    `/connections/${encodeURIComponent(connectionCode)}/options/${encodeURIComponent(optionKey)}`,
    {
      method: 'POST',
      body: { context: context ?? null },
    },
  );
  dynamicOptionsCache.set(cacheKey, res);
  return res;
}

export function analyzeConnectionAction(
  connectionCode: string,
  actionCode: string,
  settings: Record<string, unknown>,
): Promise<ConnectorActionAnalysisResult> {
  return apiRequest<ConnectorActionAnalysisResult>(
    `/connections/${encodeURIComponent(connectionCode)}/actions/${encodeURIComponent(actionCode)}/analyze`,
    {
      method: 'POST',
      body: { settings },
    },
  );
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

export async function createConnection(payload: {
  code: string;
  name: string;
  providerType: string;
  groupName: string;
  description?: string | null;
  config: Record<string, unknown>;
  secrets: Record<string, SecretFieldPatch>;
}): Promise<ConnectionDto> {
  const created = await apiRequest<ConnectionDto>('/connections', {
    method: 'POST',
    body: payload,
  });
  invalidateConnectorExtensionCaches(created.code);
  return created;
}

export async function updateConnection(
  connectionId: string,
  payload: Record<string, unknown>,
  rowVersion: number,
): Promise<ConnectionDto> {
  const updated = await apiRequest<ConnectionDto>(`/connections/${connectionId}`, {
    method: 'PUT',
    ifMatch: rowVersion,
    body: payload,
  });
  invalidateConnectorExtensionCaches(updated.code);
  return updated;
}

export async function deleteConnection(connectionId: string): Promise<void> {
  await apiRequest<void>(`/connections/${connectionId}`, { method: 'DELETE' });
  invalidateConnectorExtensionCaches();
}

export function testConnection(connectionId: string): Promise<ConnectionTestResultDto> {
  return apiRequest<ConnectionTestResultDto>(`/connections/${connectionId}/test`, {
    method: 'POST',
  });
}

export function listConnectionActions(connectionId: string): Promise<ConnectionActionDto[]> {
  return apiRequest<ConnectionActionDto[]>(`/connections/${connectionId}/actions`);
}

export async function createConnectionAction(
  connectionId: string,
  payload: Record<string, unknown>,
): Promise<ConnectionActionDto> {
  const created = await apiRequest<ConnectionActionDto>(`/connections/${connectionId}/actions`, {
    method: 'POST',
    body: payload,
  });
  invalidateConnectorExtensionCaches();
  return created;
}

export async function updateConnectionAction(
  connectionId: string,
  actionId: string,
  payload: Record<string, unknown>,
): Promise<ConnectionActionDto> {
  const updated = await apiRequest<ConnectionActionDto>(`/connections/${connectionId}/actions/${actionId}`, {
    method: 'PUT',
    body: payload,
  });
  invalidateConnectorExtensionCaches();
  return updated;
}

export async function deleteConnectionAction(connectionId: string, actionId: string): Promise<void> {
  await apiRequest<void>(`/connections/${connectionId}/actions/${actionId}`, {
    method: 'DELETE',
  });
  invalidateConnectorExtensionCaches();
}
