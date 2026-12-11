import { Router } from 'express';
import {
  buildCronJobs,
  previewCronNextRuns,
  synthesizeCronExecution,
  toExecutionSummary,
  type ApiCenterStore,
} from '../store.ts';
import { paginateItems, sendApiError } from './common.ts';

export function createExecutionsRouter(store: ApiCenterStore): Router {
  const router = Router();

  router.get('/executions', (req, res) => {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const sourceFilter = typeof req.query.triggerSource === 'string' ? req.query.triggerSource : '';
    const flowIdFilter = typeof req.query.flowId === 'string' ? req.query.flowId : '';
    const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim().toLowerCase() : '';
    const sinceRaw = typeof req.query.since === 'string' ? req.query.since.trim() : '';
    const sinceTs = sinceRaw ? Date.parse(sinceRaw) : Number.NaN;
    let items = store.executions.map(toExecutionSummary);
    if (flowIdFilter) items = items.filter((e) => e.flowId === flowIdFilter);
    if (statusFilter) items = items.filter((e) => e.status === statusFilter);
    if (sourceFilter) items = items.filter((e) => e.triggerSource === sourceFilter);
    if (keyword) {
      items = items.filter(
        (e) =>
          e.flowName.toLowerCase().includes(keyword) ||
          e.flowCode.toLowerCase().includes(keyword) ||
          e.traceId.toLowerCase().includes(keyword) ||
          e.executionId.toLowerCase().includes(keyword),
      );
    }
    if (!Number.isNaN(sinceTs)) {
      items = items.filter((e) => Date.parse(e.startedAt) >= sinceTs);
    }
    res.json(paginateItems(items, req));
  });

  router.get('/executions/:executionId', (req, res) => {
    const found = store.executions.find((e) => e.executionId === req.params.executionId);
    if (!found) {
      sendApiError(res, 404, 'EXECUTION_NOT_FOUND', '执行记录不存在');
      return;
    }
    res.json(found);
  });

  router.get('/cron-jobs', (_req, res) => {
    res.json(buildCronJobs(store));
  });

  router.post('/cron-jobs/preview-next-runs', (req, res) => {
    const cronExpression = typeof req.body?.cronExpression === 'string' ? req.body.cronExpression : '';
    const count = Math.min(20, Math.max(1, Number(req.body?.count) || 5));
    try {
      const nextRuns = previewCronNextRuns(cronExpression, count);
      res.json({ nextRuns });
    } catch (err) {
      sendApiError(res, 400, 'CRON_INVALID', err instanceof Error ? err.message : '无效 Cron 表达式');
    }
  });

  router.post('/cron-jobs/:flowId/trigger', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.flowId && f.triggerType === 'cron');
    if (!flow) {
      sendApiError(res, 404, 'CRON_JOB_NOT_FOUND', '定时任务编排不存在');
      return;
    }
    const exec = synthesizeCronExecution(flow);
    store.executions.unshift(exec);
    res.json({ executionId: exec.executionId, traceId: exec.traceId });
  });

  router.post('/cron-jobs/:flowId/pause', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.flowId && f.triggerType === 'cron');
    if (!flow) {
      sendApiError(res, 404, 'CRON_JOB_NOT_FOUND', '定时任务编排不存在');
      return;
    }
    flow.cronEnabled = false;
    flow.updatedAt = new Date().toISOString();
    res.json({ flowId: flow.flowId, cronEnabled: false });
  });

  router.post('/cron-jobs/:flowId/resume', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.flowId && f.triggerType === 'cron');
    if (!flow) {
      sendApiError(res, 404, 'CRON_JOB_NOT_FOUND', '定时任务编排不存在');
      return;
    }
    flow.cronEnabled = true;
    flow.updatedAt = new Date().toISOString();
    res.json({ flowId: flow.flowId, cronEnabled: true });
  });

  return router;
}
