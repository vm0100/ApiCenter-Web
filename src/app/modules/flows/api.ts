import { appConfig } from '@/app/app.config';
import { ApiError, apiRequest } from '@/app/core/http/client';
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

export interface DebugStreamEventFrame {
  event: string | null;
  id: string | null;
  data: string;
  retryMs: number | null;
}

export async function debugFlowStream(
  flowId: string,
  payload: { draftDsl?: FlowDefinition; triggerTime?: string; input: unknown },
  options: {
    onEvent: (frame: DebugStreamEventFrame) => void;
    signal?: AbortSignal;
  },
): Promise<ExecutionDetailDto> {
  const headers = new Headers({
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  });

  const response = await fetch(`${appConfig.apiBasePrefix}/flows/${flowId}/debug/stream`, {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    body: JSON.stringify(payload),
    signal: options.signal,
  });

  if (!response.ok || !response.body) {
    const text = await response.text();
    throw new ApiError('DEBUG_STREAM_FAILED', text || `流式调试请求失败 (${response.status})`, response.status);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result: ExecutionDetailDto | null = null;

  const dispatchBlock = (block: string) => {
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const rawLine of block.split('\n')) {
      const line = rawLine.replace(/\r$/, '');
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).replace(/^ /, ''));
      }
    }
    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    if (eventName === 'sse_output') {
      const parsed = JSON.parse(rawData) as DebugStreamEventFrame;
      options.onEvent(parsed);
    } else if (eventName === 'debug_done') {
      result = JSON.parse(rawData) as ExecutionDetailDto;
    } else if (eventName === 'error') {
      const err = JSON.parse(rawData) as { code?: string; message?: string; httpStatus?: number };
      throw new ApiError(err.code ?? 'DEBUG_STREAM_ERROR', err.message ?? '流式调试失败', err.httpStatus ?? 500);
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx = buffer.indexOf('\n\n');
    while (idx >= 0) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      dispatchBlock(block);
      idx = buffer.indexOf('\n\n');
    }
  }

  if (buffer.trim()) {
    dispatchBlock(buffer);
  }

  if (!result) {
    throw new ApiError('DEBUG_STREAM_INCOMPLETE', '流式调试未返回 debug_done 终态结果。', 500);
  }

  return result;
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
