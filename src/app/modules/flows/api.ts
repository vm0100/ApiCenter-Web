import { apiRequest } from '@/app/core/http/client';
import type {
  CronJobDto,
  ExecutionDetailDto,
  FlowDefinition,
  FlowDetailDto,
  FlowGroupDto,
  FlowSummaryDto,
  FlowVersionDiffDto,
  FlowVersionDto,
  NodeDescriptorDto,
  ValidationDiagnostic,
} from '@/app/shared/types/apicenter';

export interface FlowVersionSnapshotDto {
  version: number | null;
  isDraft: boolean;
  changeComment: string | null;
  publishedAt: string;
  dsl: FlowDefinition;
}

export function listNodeDescriptors(): Promise<NodeDescriptorDto[]> {
  return apiRequest<NodeDescriptorDto[]>('/node-descriptors');
}

export function listFlowGroups(): Promise<FlowGroupDto[]> {
  return apiRequest<FlowGroupDto[]>('/flow-groups');
}

export function createFlowGroup(payload: {
  name: string;
  parentId?: string | null;
  sortOrder?: number;
}): Promise<FlowGroupDto> {
  return apiRequest<FlowGroupDto>('/flow-groups', {
    method: 'POST',
    body: payload,
  });
}

export function updateFlowGroup(
  groupId: string,
  payload: {
    name: string;
    parentId?: string | null;
    sortOrder?: number;
  },
): Promise<FlowGroupDto> {
  return apiRequest<FlowGroupDto>(`/flow-groups/${groupId}`, {
    method: 'PUT',
    body: payload,
  });
}

export function deleteFlowGroup(groupId: string): Promise<void> {
  return apiRequest<void>(`/flow-groups/${groupId}`, {
    method: 'DELETE',
  });
}

export function listFlows(params?: {
  pageSize?: number;
  groupId?: string;
  triggerType?: string;
  keyword?: string;
}): Promise<{ items: FlowSummaryDto[] }> {
  const qs = new URLSearchParams();
  qs.set('pageSize', String(params?.pageSize ?? 100));
  if (params?.groupId) qs.set('groupId', params.groupId);
  if (params?.triggerType) qs.set('triggerType', params.triggerType);
  if (params?.keyword) qs.set('keyword', params.keyword);
  return apiRequest<{ items: FlowSummaryDto[] }>(`/flows?${qs.toString()}`);
}

export function getFlow(flowId: string): Promise<FlowDetailDto> {
  return apiRequest<FlowDetailDto>(`/flows/${flowId}`);
}

export function getFlowTemplate(triggerType?: 'api' | 'cron'): Promise<FlowDefinition> {
  const qs = triggerType ? `?triggerType=${triggerType}` : '';
  return apiRequest<FlowDefinition>(`/flows/template${qs}`);
}

export function validateFlowDraft(
  draftDsl: FlowDefinition,
): Promise<{ valid: boolean; diagnostics: ValidationDiagnostic[] }> {
  return apiRequest<{ valid: boolean; diagnostics: ValidationDiagnostic[] }>('/flows/validate', {
    method: 'POST',
    body: { draftDsl },
  });
}

export function createFlow(payload: {
  name: string;
  triggerType: 'api' | 'cron';
  groupId?: string;
  description?: string;
  tags?: string[];
  layoutMode?: 'vertical';
  draftDsl: FlowDefinition;
}): Promise<FlowDetailDto> {
  return apiRequest<FlowDetailDto>('/flows', {
    method: 'POST',
    body: payload,
  });
}

export function updateFlowDraft(
  flowId: string,
  payload: {
    name: string;
    groupId?: string;
    description?: string;
    tags?: string[];
    layoutMode?: 'vertical';
    draftDsl: FlowDefinition;
  },
  rowVersion: number,
): Promise<{ flow: FlowDetailDto; diagnostics: ValidationDiagnostic[] }> {
  return apiRequest<{ flow: FlowDetailDto; diagnostics: ValidationDiagnostic[] }>(
    `/flows/${flowId}`,
    {
      method: 'PUT',
      ifMatch: rowVersion,
      body: payload,
    },
  );
}

export function deleteFlow(flowId: string): Promise<void> {
  return apiRequest<void>(`/flows/${flowId}`, { method: 'DELETE' });
}

export function createFlowDraft(flowId: string): Promise<FlowDetailDto> {
  return apiRequest<FlowDetailDto>(`/flows/${flowId}/draft`, { method: 'POST' });
}

export function discardFlowDraft(flowId: string): Promise<FlowDetailDto> {
  return apiRequest<FlowDetailDto>(`/flows/${flowId}/draft`, { method: 'DELETE' });
}

export function publishFlow(flowId: string, changeComment: string): Promise<FlowDetailDto> {
  return apiRequest<FlowDetailDto>(`/flows/${flowId}/publish`, {
    method: 'POST',
    body: { changeComment },
  });
}

export function withdrawFlow(flowId: string): Promise<FlowDetailDto> {
  return apiRequest<FlowDetailDto>(`/flows/${flowId}/withdraw`, { method: 'POST' });
}

export function cloneFlow(
  flowId: string,
  payload: { newCode: string; newName: string; groupId?: string },
): Promise<FlowDetailDto> {
  return apiRequest<FlowDetailDto>(`/flows/${flowId}/clone`, {
    method: 'POST',
    body: payload,
  });
}

export function debugFlow(
  flowId: string,
  payload: { draftDsl?: FlowDefinition; triggerTime?: string; input: unknown },
): Promise<ExecutionDetailDto> {
  return apiRequest<ExecutionDetailDto>(
    `/flows/${flowId}/debug`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function listFlowVersions(
  flowId: string,
  pageSize = 100,
): Promise<{ items: FlowVersionDto[] }> {
  return apiRequest<{ items: FlowVersionDto[] }>(
    `/flows/${flowId}/versions?pageSize=${pageSize}`,
  );
}

export function getFlowVersionSnapshot(
  flowId: string,
  versionKey: string,
): Promise<FlowVersionSnapshotDto> {
  return apiRequest<FlowVersionSnapshotDto>(
    `/flows/${flowId}/versions/${encodeURIComponent(versionKey)}`,
  );
}

export function getFlowVersionDiff(
  flowId: string,
  fromKey: string,
  toKey: string,
): Promise<FlowVersionDiffDto> {
  return apiRequest<FlowVersionDiffDto>(
    `/flows/${flowId}/versions/diff?from=${encodeURIComponent(fromKey)}&to=${encodeURIComponent(toKey)}`,
  );
}

export function rollbackFlowVersion(
  flowId: string,
  targetVersion: number,
  mode: 'runtime_only' | 'restore_draft' | 'both',
): Promise<FlowDetailDto> {
  return apiRequest<FlowDetailDto>(`/flows/${flowId}/rollback`, {
    method: 'POST',
    body: { targetVersion, mode },
  });
}

export function previewCronNextRuns(
  cronExpression: string,
  timeZone = 'Asia/Shanghai',
  count = 5,
): Promise<{ nextRuns: string[] }> {
  return apiRequest<{ nextRuns: string[] }>('/cron-jobs/preview-next-runs', {
    method: 'POST',
    body: { cronExpression, timeZone, count },
  });
}

export function triggerCronJob(flowId: string): Promise<{ executionId: string; traceId: string }> {
  return apiRequest<{ executionId: string; traceId: string }>(`/cron-jobs/${flowId}/trigger`, {
    method: 'POST',
  });
}

export function pauseCronJob(flowId: string): Promise<CronJobDto> {
  return apiRequest<CronJobDto>(`/cron-jobs/${flowId}/pause`, {
    method: 'POST',
  });
}

export function resumeCronJob(flowId: string): Promise<CronJobDto> {
  return apiRequest<CronJobDto>(`/cron-jobs/${flowId}/resume`, {
    method: 'POST',
  });
}

export function cancelCronExecution(flowId: string, executionId: string): Promise<void> {
  return apiRequest<void>(`/cron-jobs/${flowId}/executions/${executionId}/cancel`, {
    method: 'POST',
  });
}
