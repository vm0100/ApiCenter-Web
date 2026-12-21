import { apiRequest } from '@/app/core/http/client';
import type { GlobalVariableDto } from '@/app/shared/types/apicenter';

export function listVariables(params?: {
  pageSize?: number;
  keyword?: string;
  groupName?: string;
}): Promise<{ items: GlobalVariableDto[] }> {
  const qs = new URLSearchParams();
  qs.set('pageSize', String(params?.pageSize ?? 100));
  if (params?.keyword) qs.set('keyword', params.keyword);
  if (params?.groupName) qs.set('groupName', params.groupName);
  return apiRequest<{ items: GlobalVariableDto[] }>(`/variables?${qs.toString()}`);
}

export function createVariable(payload: {
  varKey: string;
  valueType: GlobalVariableDto['valueType'];
  isSecret: boolean;
  value: unknown;
  groupName: string;
  description?: string | null;
}): Promise<GlobalVariableDto> {
  return apiRequest<GlobalVariableDto>('/variables', {
    method: 'POST',
    body: payload,
  });
}

export function updateVariable(
  variableId: string,
  payload: {
    valueType: GlobalVariableDto['valueType'];
    isSecret?: boolean;
    value?: unknown;
    secretValue?: {
      mode: 'keep' | 'set' | 'clear';
      value?: string | null;
    };
    groupName?: string;
    description?: string | null;
  },
  rowVersion: number,
): Promise<GlobalVariableDto> {
  return apiRequest<GlobalVariableDto>(`/variables/${variableId}`, {
    method: 'PUT',
    ifMatch: rowVersion,
    body: payload,
  });
}

export function deleteVariable(variableId: string): Promise<void> {
  return apiRequest<void>(`/variables/${variableId}`, { method: 'DELETE' });
}
