import { apiRequest } from '@/app/core/http/client';
import type { ApiKeyDto, CreateApiKeyResponse } from '@/app/shared/types/apicenter';

export function listOAuthClients(): Promise<ApiKeyDto[]> {
  return apiRequest<ApiKeyDto[]>('/oauth-clients');
}

export function createOAuthClient(payload: {
  clientName: string;
  scopes: string[];
  allowAllFlows: boolean;
  description?: string | null;
  expiresAt?: string | null;
}): Promise<CreateApiKeyResponse> {
  return apiRequest<CreateApiKeyResponse>('/oauth-clients', {
    method: 'POST',
    body: payload,
  });
}

export function rotateOAuthClientSecret(oauthClientId: string): Promise<CreateApiKeyResponse> {
  return apiRequest<CreateApiKeyResponse>(
    `/oauth-clients/${encodeURIComponent(oauthClientId)}/rotate`,
    { method: 'POST' },
  );
}

export function updateOAuthClient(
  oauthClientId: string,
  payload: Record<string, unknown>,
  rowVersion: number,
): Promise<ApiKeyDto> {
  return apiRequest<ApiKeyDto>(`/oauth-clients/${encodeURIComponent(oauthClientId)}`, {
    method: 'PUT',
    ifMatch: rowVersion,
    body: payload,
  });
}

export function deleteOAuthClient(oauthClientId: string): Promise<void> {
  return apiRequest<void>(`/oauth-clients/${encodeURIComponent(oauthClientId)}`, {
    method: 'DELETE',
  });
}
