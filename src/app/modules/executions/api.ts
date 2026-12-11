import { apiRequest } from '@/app/core/http/client';
import type { ExecutionDetailDto, ExecutionSummaryDto } from '@/app/shared/types/apicenter';

export function listExecutions(params?: {
  pageSize?: number;
  flowId?: string;
  status?: string;
  triggerSource?: string;
  keyword?: string;
  since?: string;
}): Promise<{ items: ExecutionSummaryDto[] }> {
  const qs = new URLSearchParams();
  qs.set('pageSize', String(params?.pageSize ?? 50));
  if (params?.flowId) qs.set('flowId', params.flowId);
  if (params?.status) qs.set('status', params.status);
  if (params?.triggerSource) qs.set('triggerSource', params.triggerSource);
  if (params?.keyword) qs.set('keyword', params.keyword);
  if (params?.since) qs.set('since', params.since);
  return apiRequest<{ items: ExecutionSummaryDto[] }>(`/executions?${qs.toString()}`);
}

export function getExecution(executionId: string): Promise<ExecutionDetailDto> {
  return apiRequest<ExecutionDetailDto>(`/executions/${executionId}`);
}
