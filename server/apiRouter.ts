import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type {
  ConnectionActionDto,
  FlowDefinition,
  FlowExportDocument,
  SecretFieldPatch,
} from '../src/app/shared/types/apicenter.ts';
import {
  appendAudit,
  applySecretPatch,
  buildCronJobs,
  buildOpenApiDocument,
  collectConnectionReferences,
  computeFlowDiff,
  countScriptModuleReferences,
  createBuiltinConnectionActions,
  createDefaultFlowDsl,
  executeScriptModuleInSandbox,
  hashSecret,
  newId,
  normalizePath,
  parseIfMatch,
  previewCronNextRuns,
  sha256Hex,
  synthesizeCronExecution,
  timingSafeStringEqual,
  toConnectionDto,
  toExecutionSummary,
  toFlowDetail,
  toFlowSummary,
  toGlobalVariableDto,
  validateFlowWithStore,
  validateOutboundUrl,
  verifySecretHash,
  type ApiCenterStore,
} from './store.ts';
import { executeFlowDebug, type DebugExecuteInput } from './flowDebugRunner.ts';

function sendApiError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: unknown,
): void {
  res.status(status).json({
    code,
    message,
    traceId: `tr_${crypto.randomBytes(8).toString('hex')}`,
    ...(details !== undefined ? { details } : {}),
  });
}

function parsePagination(req: Request): { page: number; pageSize: number } {
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(String(req.query.pageSize ?? '100'), 10) || 100));
  return { page, pageSize };
}

function paginateItems<T>(items: T[], req: Request) {
  const { page, pageSize } = parsePagination(req);
  const start = (page - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    total: items.length,
    page,
    pageSize,
  };
}

function getEffectiveAdminSecretSource(store: ApiCenterStore): {
  mode: 'env' | 'stored' | 'none';
  envValue?: string;
} {
  const envSecret = process.env.APICENTER_ADMIN_SECRET?.trim();
  if (envSecret) return { mode: 'env', envValue: envSecret };
  if (store.adminSecret.hash) return { mode: 'stored' };
  return { mode: 'none' };
}

function requireAdminAuth(store: ApiCenterStore) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const source = getEffectiveAdminSecretSource(store);
    if (source.mode === 'none') {
      next();
      return;
    }

    const provided = req.header('X-Admin-Secret')?.trim();
    if (!provided) {
      sendApiError(res, 401, 'AUTH_ADMIN_SECRET_MISSING', '缺少 X-Admin-Secret 管理密钥');
      return;
    }

    const valid =
      source.mode === 'env'
        ? timingSafeStringEqual(provided, source.envValue!)
        : verifySecretHash(provided, store.adminSecret.hash!);

    if (!valid) {
      sendApiError(res, 401, 'AUTH_ADMIN_SECRET_INVALID', '管理密钥校验失败');
      return;
    }
    next();
  };
}

export function createApiCenterRouter(store: ApiCenterStore): Router {
  const router = Router();
  router.use(requireAdminAuth(store));

  // ---------- Node Descriptors ----------
  router.get('/node-descriptors', (req, res) => {
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim().toLowerCase() : '';
    let list = store.nodeDescriptors;
    if (category) list = list.filter((d) => d.category === category);
    if (keyword) {
      list = list.filter(
        (d) =>
          d.label.toLowerCase().includes(keyword) ||
          d.type.toLowerCase().includes(keyword) ||
          d.description.toLowerCase().includes(keyword),
      );
    }
    res.json(list);
  });

  // ---------- Flow Groups ----------
  router.get('/flow-groups', (_req, res) => {
    const counts = new Map<string, number>();
    for (const f of store.flows) {
      counts.set(f.groupId, (counts.get(f.groupId) ?? 0) + 1);
    }
    const items = store.groups.map((g) => ({
      ...g,
      flowCount: counts.get(g.groupId) ?? 0,
    }));
    res.json(items);
  });

  router.post('/flow-groups', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      sendApiError(res, 400, 'GROUP_NAME_REQUIRED', '分组名称不能为空');
      return;
    }
    const group = {
      groupId: newId('grp'),
      parentId: typeof req.body?.parentId === 'string' ? req.body.parentId : null,
      name,
      sortOrder: store.groups.length + 1,
      flowCount: 0,
    };
    store.groups.push(group);
    res.status(201).json(group);
  });

  // ---------- OpenAPI ----------
  router.get('/openapi.json', (_req, res) => {
    res.json(buildOpenApiDocument(store));
  });

  // ---------- Flows ----------
  router.get('/flows', (req, res) => {
    const groupId = typeof req.query.groupId === 'string' ? req.query.groupId : '';
    const triggerType = typeof req.query.triggerType === 'string' ? req.query.triggerType : '';
    const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim().toLowerCase() : '';
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(String(req.query.pageSize ?? '100'), 10) || 100));

    let list = store.flows.map(toFlowSummary);
    if (groupId) list = list.filter((f) => f.groupId === groupId);
    if (triggerType === 'api' || triggerType === 'cron') {
      list = list.filter((f) => f.triggerType === triggerType);
    }
    if (keyword) {
      list = list.filter(
        (f) =>
          f.name.toLowerCase().includes(keyword) ||
          f.code.toLowerCase().includes(keyword) ||
          f.tags.some((t) => t.toLowerCase().includes(keyword)),
      );
    }
    list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const start = (page - 1) * pageSize;
    res.json({
      items: list.slice(start, start + pageSize),
      total: list.length,
      page,
      pageSize,
    });
  });

  router.post('/flows', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const incomingDsl = req.body?.draftDsl as FlowDefinition | undefined;
    const triggerType: 'api' | 'cron' =
      incomingDsl?.triggerType === 'cron' || req.body?.triggerType === 'cron' ? 'cron' : 'api';
    const codeInput = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const code = codeInput || name;
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const groupId =
      typeof req.body?.groupId === 'string' && req.body.groupId
        ? req.body.groupId
        : store.groups[0]?.groupId ?? 'grp_core';

    if (!name) {
      sendApiError(res, 400, 'FLOW_NAME_REQUIRED', '编排名称不能为空');
      return;
    }
    if (store.flows.some((f) => f.name === name)) {
      sendApiError(res, 409, 'FLOW_NAME_DUPLICATE', `编排名称 "${name}" 已存在，请更换名称`);
      return;
    }

    const now = new Date().toISOString();
    const dsl: FlowDefinition =
      incomingDsl && typeof incomingDsl === 'object' && incomingDsl.trigger
        ? {
            ...structuredClone(incomingDsl),
            schemaVersion: '2.0',
            flowCode: code,
            name,
            triggerType,
            tags: [],
            description,
          }
        : createDefaultFlowDsl({ flowCode: code, name, triggerType, description });

    const record = {
      flowId: newId('flow'),
      groupId,
      code,
      name,
      triggerType,
      tags: [],
      description: description || null,
      layoutMode: 'vertical' as const,
      latestVersion: 0,
      publishedVersion: null,
      isPublished: false,
      hasDraftVersion: true,
      cronEnabled: triggerType === 'cron',
      rowVersion: 1,
      updatedAt: now,
      publishedAt: null,
      draftDsl: dsl,
      versions: [],
      lastCronFireTime: null,
      lastCronStatus: null,
    };
    store.flows.unshift(record);
    appendAudit(store, {
      entityType: 'flow',
      entityId: record.flowId,
      entityCode: record.name,
      action: 'create',
      detail: { name: record.name, triggerType },
    });
    res.status(201).json(toFlowDetail(record));
  });

  router.post('/flows/import-json', (req, res) => {
    const dsl = req.body?.dsl as FlowDefinition | undefined;
    if (!dsl || typeof dsl !== 'object' || !dsl.trigger) {
      sendApiError(res, 400, 'FLOW_IMPORT_INVALID', '无效的 FlowDefinition JSON');
      return;
    }
    const code = (typeof req.body?.code === 'string' && req.body.code.trim()) || dsl.flowCode || newId('imported');
    const name = (typeof req.body?.name === 'string' && req.body.name.trim()) || dsl.name || code;
    const groupId =
      typeof req.body?.groupId === 'string' && req.body.groupId
        ? req.body.groupId
        : store.groups[0]?.groupId ?? 'grp_core';

    if (store.flows.some((f) => f.code === code)) {
      sendApiError(res, 409, 'FLOW_CODE_DUPLICATE', `编排编码 "${code}" 已存在`);
      return;
    }

    const normalizedDsl: FlowDefinition = {
      ...structuredClone(dsl),
      schemaVersion: '2.0',
      flowCode: code,
      name,
      triggerType: dsl.trigger.type === 'cron_trigger' ? 'cron' : 'api',
    };
    const now = new Date().toISOString();
    const record = {
      flowId: newId('flow'),
      groupId,
      code,
      name,
      triggerType: normalizedDsl.triggerType,
      tags: Array.isArray(normalizedDsl.tags) ? normalizedDsl.tags : [],
      description: normalizedDsl.description || null,
      layoutMode: 'vertical' as const,
      latestVersion: 0,
      publishedVersion: null,
      isPublished: false,
      hasDraftVersion: true,
      cronEnabled: normalizedDsl.triggerType === 'cron',
      rowVersion: 1,
      updatedAt: now,
      publishedAt: null,
      draftDsl: normalizedDsl,
      versions: [],
      lastCronFireTime: null,
      lastCronStatus: null,
    };
    store.flows.unshift(record);
    appendAudit(store, {
      entityType: 'flow',
      entityId: record.flowId,
      entityCode: record.code,
      action: 'import',
      detail: { name: record.name },
    });
    res.status(201).json({ flow: toFlowDetail(record) });
  });

  router.get('/flows/:id', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'FLOW_NOT_FOUND', '编排不存在');
      return;
    }
    res.json(toFlowDetail(flow));
  });

  router.put('/flows/:id', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'FLOW_NOT_FOUND', '编排不存在');
      return;
    }
    const expectedVersion = parseIfMatch(req.header('If-Match'));
    if (expectedVersion !== null && expectedVersion !== flow.rowVersion) {
      sendApiError(res, 412, 'CONCURRENCY_CONFLICT', '草稿已被其他操作修改，请刷新后重试');
      return;
    }
    const before = toFlowDetail(flow);
    const draftDsl = req.body?.draftDsl as FlowDefinition | undefined;
    if (!draftDsl || typeof draftDsl !== 'object' || !draftDsl.trigger) {
      sendApiError(res, 400, 'FLOW_DSL_REQUIRED', '缺少有效的 draftDsl');
      return;
    }

    const nextName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (nextName && store.flows.some((f) => f.flowId !== flow.flowId && f.name === nextName)) {
      sendApiError(res, 409, 'FLOW_NAME_DUPLICATE', `编排名称 "${nextName}" 已存在，请更换名称`);
      return;
    }

    flow.draftDsl = structuredClone(draftDsl);
    if (nextName) {
      flow.name = nextName;
      flow.code = nextName;
      flow.draftDsl.name = nextName;
      flow.draftDsl.flowCode = nextName;
    }
    flow.triggerType = flow.draftDsl.trigger.type === 'cron_trigger' ? 'cron' : 'api';
    flow.draftDsl.triggerType = flow.triggerType;
    if (typeof req.body?.description === 'string') {
      flow.description = req.body.description;
      flow.draftDsl.description = req.body.description;
    }
    if (Array.isArray(req.body?.tags)) {
      flow.tags = req.body.tags.map(String);
      flow.draftDsl.tags = [...flow.tags];
    }
    if (req.body?.layoutMode === 'vertical' || req.body?.layoutMode === 'horizontal') {
      flow.layoutMode = req.body.layoutMode;
    }
    flow.hasDraftVersion = true;
    flow.rowVersion += 1;
    flow.updatedAt = new Date().toISOString();

    const diagnostics = validateFlowWithStore(store, flow.draftDsl);
    appendAudit(store, {
      entityType: 'flow',
      entityId: flow.flowId,
      entityCode: flow.code,
      action: 'update_draft',
      beforeSnapshot: before,
      detail: { rowVersion: flow.rowVersion, diagnosticCount: diagnostics.length },
    });
    res.json({ flow: toFlowDetail(flow), diagnostics });
  });

  router.delete('/flows/:id', (req, res) => {
    const idx = store.flows.findIndex((f) => f.flowId === req.params.id);
    if (idx < 0) {
      sendApiError(res, 404, 'FLOW_NOT_FOUND', '编排不存在');
      return;
    }
    const flow = store.flows[idx];
    if (flow.isPublished) {
      sendApiError(res, 409, 'FLOW_PUBLISHED_CANNOT_DELETE', '请先撤回已发布的编排再删除');
      return;
    }
    store.flows.splice(idx, 1);
    appendAudit(store, {
      entityType: 'flow',
      entityId: flow.flowId,
      entityCode: flow.code,
      action: 'delete',
      beforeSnapshot: toFlowSummary(flow),
    });
    res.status(204).end();
  });

  router.post('/flows/:id/validate', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'FLOW_NOT_FOUND', '编排不存在');
      return;
    }
    const dsl = (req.body?.draftDsl as FlowDefinition | undefined) ?? flow.draftDsl;
    const diagnostics = validateFlowWithStore(store, dsl);
    const hasError = diagnostics.some((d) => d.severity === 'error');
    res.json({ valid: !hasError, diagnostics });
  });

  router.post('/flows/:id/draft', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'FLOW_NOT_FOUND', '编排不存在');
      return;
    }
    if (!flow.hasDraftVersion) {
      const baseVer = flow.publishedVersion
        ? flow.versions.find((v) => v.meta.version === flow.publishedVersion)
        : flow.versions[0];
      if (baseVer) {
        flow.draftDsl = structuredClone(baseVer.dsl);
      }
      flow.hasDraftVersion = true;
      flow.rowVersion += 1;
      flow.updatedAt = new Date().toISOString();
      appendAudit(store, {
        entityType: 'flow',
        entityId: flow.flowId,
        entityCode: flow.code,
        action: 'create_draft',
        detail: { baseVersion: baseVer?.meta.version ?? null },
      });
    }
    res.json(toFlowDetail(flow));
  });

  router.delete('/flows/:id/draft', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'FLOW_NOT_FOUND', '编排不存在');
      return;
    }
    if (!flow.hasDraftVersion) {
      sendApiError(res, 400, 'FLOW_NO_ACTIVE_DRAFT', '当前没有可撤销的草稿版本');
      return;
    }
    const baseVer = flow.publishedVersion
      ? flow.versions.find((v) => v.meta.version === flow.publishedVersion)
      : flow.versions[0];
    if (!baseVer) {
      sendApiError(res, 400, 'FLOW_CANNOT_DISCARD_INITIAL_DRAFT', '该编排尚无已发布版本，无法撤销初始草稿');
      return;
    }
    const before = toFlowDetail(flow);
    flow.draftDsl = structuredClone(baseVer.dsl);
    flow.name = flow.draftDsl.name;
    flow.code = flow.draftDsl.flowCode;
    flow.triggerType = flow.draftDsl.trigger.type === 'cron_trigger' ? 'cron' : 'api';
    flow.description = flow.draftDsl.description ?? '';
    flow.tags = [...(flow.draftDsl.tags ?? [])];
    flow.hasDraftVersion = false;
    flow.rowVersion += 1;
    flow.updatedAt = new Date().toISOString();
    appendAudit(store, {
      entityType: 'flow',
      entityId: flow.flowId,
      entityCode: flow.code,
      action: 'discard_draft',
      beforeSnapshot: before,
      detail: { restoredVersion: baseVer.meta.version },
    });
    res.json(toFlowDetail(flow));
  });

  router.post('/flows/:id/publish', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'FLOW_NOT_FOUND', '编排不存在');
      return;
    }
    const diagnostics = validateFlowWithStore(store, flow.draftDsl);
    const errors = diagnostics.filter((d) => d.severity === 'error');
    if (errors.length > 0) {
      sendApiError(res, 400, 'FLOW_VALIDATION_FAILED', `发布失败：存在 ${errors.length} 处静态校验错误`, errors);
      return;
    }

    const now = new Date().toISOString();
    const nextVersion = flow.latestVersion + 1;
    const dslSnapshot = structuredClone(flow.draftDsl);
    const changeComment =
      typeof req.body?.changeComment === 'string' && req.body.changeComment.trim()
        ? req.body.changeComment.trim()
        : `发布 v${nextVersion}`;

    const trigger = dslSnapshot.trigger;
    const meta = {
      versionId: newId('ver'),
      flowId: flow.flowId,
      version: nextVersion,
      dslSha256: sha256Hex(JSON.stringify(dslSnapshot)),
      httpMethod: trigger.type === 'api_trigger' ? trigger.config.method : null,
      httpPath: trigger.type === 'api_trigger' ? trigger.config.path : null,
      normalizedPath: trigger.type === 'api_trigger' ? normalizePath(trigger.config.path) : null,
      cronExpression: trigger.type === 'cron_trigger' ? trigger.config.cronExpression : null,
      timeZone: trigger.type === 'cron_trigger' ? trigger.config.timeZone : null,
      changeComment,
      publishedAt: now,
    };

    flow.versions.unshift({ meta, dsl: dslSnapshot });
    flow.latestVersion = nextVersion;
    flow.publishedVersion = nextVersion;
    flow.isPublished = true;
    flow.hasDraftVersion = false;
    flow.publishedAt = now;
    flow.updatedAt = now;
    if (trigger.type === 'cron_trigger') {
      flow.cronEnabled = trigger.config.enabled;
    }

    appendAudit(store, {
      entityType: 'flow',
      entityId: flow.flowId,
      entityCode: flow.code,
      action: 'publish',
      detail: { version: nextVersion, changeComment },
    });
    res.json(toFlowDetail(flow));
  });

  router.post('/flows/:id/withdraw', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'FLOW_NOT_FOUND', '编排不存在');
      return;
    }
    const prevVersion = flow.publishedVersion;
    flow.isPublished = false;
    flow.publishedVersion = null;
    flow.hasDraftVersion = true;
    flow.updatedAt = new Date().toISOString();
    appendAudit(store, {
      entityType: 'flow',
      entityId: flow.flowId,
      entityCode: flow.code,
      action: 'withdraw',
      detail: { previousPublishedVersion: prevVersion },
    });
    res.json(toFlowDetail(flow));
  });

  router.post('/flows/:id/clone', (req, res) => {
    const source = store.flows.find((f) => f.flowId === req.params.id);
    if (!source) {
      sendApiError(res, 404, 'FLOW_NOT_FOUND', '源编排不存在');
      return;
    }
    const newCode =
      typeof req.body?.newCode === 'string' && req.body.newCode.trim()
        ? req.body.newCode.trim()
        : `${source.code}_copy_${Date.now().toString().slice(-4)}`;
    const newName =
      typeof req.body?.newName === 'string' && req.body.newName.trim()
        ? req.body.newName.trim()
        : `${source.name} 副本`;
    const groupId =
      typeof req.body?.groupId === 'string' && req.body.groupId ? req.body.groupId : source.groupId;

    const now = new Date().toISOString();
    const clonedDsl = structuredClone(source.draftDsl);
    clonedDsl.flowCode = newCode;
    clonedDsl.name = newName;
    const cloned = {
      flowId: newId('flow'),
      groupId,
      code: newCode,
      name: newName,
      triggerType: source.triggerType,
      tags: [...source.tags],
      description: source.description,
      layoutMode: source.layoutMode,
      latestVersion: 0,
      publishedVersion: null,
      isPublished: false,
      hasDraftVersion: true,
      cronEnabled: source.triggerType === 'cron',
      rowVersion: 1,
      updatedAt: now,
      publishedAt: null,
      draftDsl: clonedDsl,
      versions: [],
      lastCronFireTime: null,
      lastCronStatus: null,
    };
    store.flows.unshift(cloned);
    appendAudit(store, {
      entityType: 'flow',
      entityId: cloned.flowId,
      entityCode: cloned.code,
      action: 'clone',
      detail: { sourceFlowCode: source.code },
    });
    res.status(201).json(toFlowDetail(cloned));
  });

  router.post('/flows/:id/debug', async (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'FLOW_NOT_FOUND', '编排不存在');
      return;
    }
    const incomingDsl = req.body?.dsl as FlowDefinition | undefined;
    const rawInput = (req.body?.input ?? {}) as DebugExecuteInput;
    const exec = await executeFlowDebug(store, flow, incomingDsl, rawInput);
    store.executions.unshift(exec);
    res.json({
      executionId: exec.executionId,
      traceId: exec.traceId,
      status: exec.status,
    });
  });

  router.get('/flows/:id/export-json', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'FLOW_NOT_FOUND', '编排不存在');
      return;
    }
    const doc: FlowExportDocument = {
      schemaVersion: '2.0',
      exportedAtUtc: new Date().toISOString(),
      flowCode: flow.code,
      name: flow.name,
      triggerType: flow.triggerType,
      description: flow.description,
      tags: [...flow.tags],
      layoutMode: flow.layoutMode,
      version: flow.publishedVersion,
      dsl: structuredClone(flow.draftDsl),
    };
    res.json(doc);
  });

  router.get('/flows/:id/versions', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'FLOW_NOT_FOUND', '编排不存在');
      return;
    }
    const items = flow.versions.map((v) => v.meta);
    res.json(paginateItems(items, req));
  });

  router.get('/flows/:id/versions/diff', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'FLOW_NOT_FOUND', '编排不存在');
      return;
    }
    const fromKey = String(req.query.from ?? '');
    const toKey = String(req.query.to ?? 'draft');

    const resolveDsl = (key: string): { label: string; dsl: FlowDefinition } | null => {
      if (key === 'draft') return { label: 'draft', dsl: flow.draftDsl };
      const verNum = Number.parseInt(key, 10);
      const found = flow.versions.find((v) => v.meta.version === verNum);
      return found ? { label: `v${verNum}`, dsl: found.dsl } : null;
    };

    const fromRes = resolveDsl(fromKey);
    const toRes = resolveDsl(toKey);
    if (!fromRes || !toRes) {
      sendApiError(res, 404, 'VERSION_NOT_FOUND', '指定的对比版本不存在');
      return;
    }
    res.json(computeFlowDiff(flow.flowId, fromRes.label, toRes.label, fromRes.dsl, toRes.dsl));
  });

  router.get('/flows/:id/versions/:version', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'FLOW_NOT_FOUND', '编排不存在');
      return;
    }
    const key = String(req.params.version);
    if (key === 'draft') {
      res.json({
        version: null,
        isDraft: true,
        changeComment: '编辑中的未发布版本',
        publishedAt: flow.updatedAt,
        dsl: structuredClone(flow.draftDsl),
      });
      return;
    }
    const verNum = Number.parseInt(key, 10);
    const found = flow.versions.find((v) => v.meta.version === verNum);
    if (!found) {
      sendApiError(res, 404, 'VERSION_NOT_FOUND', `版本 v${key} 不存在`);
      return;
    }
    res.json({
      version: found.meta.version,
      isDraft: false,
      changeComment: found.meta.changeComment,
      publishedAt: found.meta.publishedAt,
      dsl: structuredClone(found.dsl),
    });
  });

  router.post('/flows/:id/rollback', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'FLOW_NOT_FOUND', '编排不存在');
      return;
    }
    const targetVersion = Number(req.body?.targetVersion);
    const mode = req.body?.mode as 'runtime_only' | 'restore_draft' | 'both' | undefined;
    const target = flow.versions.find((v) => v.meta.version === targetVersion);
    if (!target) {
      sendApiError(res, 404, 'VERSION_NOT_FOUND', `版本 v${targetVersion} 不存在`);
      return;
    }
    const before = toFlowSummary(flow);
    const now = new Date().toISOString();
    if (mode === 'restore_draft' || mode === 'both' || !mode) {
      flow.draftDsl = structuredClone(target.dsl);
      flow.rowVersion += 1;
    }
    if (mode === 'runtime_only' || mode === 'both' || !mode) {
      flow.publishedVersion = targetVersion;
      flow.isPublished = true;
      flow.hasDraftVersion = false;
      flow.publishedAt = now;
    } else if (mode === 'restore_draft') {
      flow.hasDraftVersion = true;
    }
    flow.updatedAt = now;
    appendAudit(store, {
      entityType: 'flow',
      entityId: flow.flowId,
      entityCode: flow.code,
      action: 'rollback',
      beforeSnapshot: before,
      detail: { targetVersion, mode: mode ?? 'both' },
    });
    res.json(toFlowDetail(flow));
  });

  // ---------- Connections ----------
  router.get('/connection-types', (_req, res) => {
    res.json(store.connectionTypes);
  });

  router.get('/connections', (req, res) => {
    const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim().toLowerCase() : '';
    const kind = typeof req.query.kind === 'string' ? req.query.kind.trim() : '';
    const providerType = typeof req.query.providerType === 'string' ? req.query.providerType.trim() : '';
    const groupName = typeof req.query.groupName === 'string' ? req.query.groupName.trim() : '';

    let items = store.connections.map((c) => toConnectionDto(c));
    if (kind) items = items.filter((c) => c.kind === kind);
    if (providerType) items = items.filter((c) => c.providerType === providerType);
    if (groupName) items = items.filter((c) => c.groupName === groupName);
    if (keyword) {
      items = items.filter((c) => {
        const cfg = c.config ?? {};
        const endpoint =
          c.kind === 'http'
            ? String(cfg.baseUrl ?? '')
            : `${String(cfg.host ?? '')}:${String(cfg.port ?? '')}`;
        return (
          c.name.toLowerCase().includes(keyword) ||
          c.code.toLowerCase().includes(keyword) ||
          c.groupName.toLowerCase().includes(keyword) ||
          (c.description ?? '').toLowerCase().includes(keyword) ||
          endpoint.toLowerCase().includes(keyword)
        );
      });
    }
    res.json(paginateItems(items, req));
  });

  router.post('/connections', (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const providerType = String(req.body?.providerType ?? '');
    const matchedType = store.connectionTypes.find((t) => t.providerType === providerType);
    if (!code || !name || !matchedType) {
      sendApiError(res, 400, 'CONNECTION_INVALID_INPUT', '连接编码、名称与连接器类型不能为空');
      return;
    }
    if (store.connections.some((c) => c.meta.code === code)) {
      sendApiError(res, 409, 'CONNECTION_CODE_DUPLICATE', `连接编码 "${code}" 已存在`);
      return;
    }
    const kind = matchedType.kind;
    const config = (req.body?.config && typeof req.body.config === 'object' ? req.body.config : {}) as Record<
      string,
      unknown
    >;
    const secretValues = applySecretPatch({}, req.body?.secrets as Record<string, SecretFieldPatch> | undefined);
    const now = new Date().toISOString();
    const connectionId = newId('conn');
    const defaultActions = createBuiltinConnectionActions(connectionId, kind, now);
    const record = {
      meta: {
        connectionId,
        code,
        name,
        kind: kind as 'http' | 'database' | 'redis',
        providerType: providerType as 'http' | 'mysql' | 'sqlserver' | 'postgresql' | 'redis',
        groupName: typeof req.body?.groupName === 'string' && req.body.groupName ? req.body.groupName : '默认分组',
        tags: Array.isArray(req.body?.tags) ? req.body.tags.map(String) : [],
        description: typeof req.body?.description === 'string' ? req.body.description : null,
        enabled: true,
        config,
        configHash: sha256Hex(JSON.stringify(config)),
        health: null,
        rowVersion: 1,
        createdAt: now,
        updatedAt: now,
      },
      secretValues,
      actions: defaultActions,
      dbSchema: [],
    };
    store.connections.unshift(record);
    appendAudit(store, {
      entityType: 'connection',
      entityId: record.meta.connectionId,
      entityCode: record.meta.code,
      action: 'create',
      detail: { providerType, name },
    });
    res.status(201).json(toConnectionDto(record));
  });

  router.get('/connections/:connectionId', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    res.json(toConnectionDto(conn, true));
  });

  router.put('/connections/:connectionId', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    const expectedVersion = parseIfMatch(req.header('If-Match'));
    if (expectedVersion !== null && expectedVersion !== conn.meta.rowVersion) {
      sendApiError(res, 412, 'CONCURRENCY_CONFLICT', '连接配置已被修改，请刷新重试');
      return;
    }
    const before = toConnectionDto(conn);
    if (typeof req.body?.name === 'string' && req.body.name.trim()) conn.meta.name = req.body.name.trim();
    if (typeof req.body?.groupName === 'string') conn.meta.groupName = req.body.groupName.trim() || '默认分组';
    if (Array.isArray(req.body?.tags)) conn.meta.tags = req.body.tags.map(String);
    if (typeof req.body?.description === 'string') conn.meta.description = req.body.description;
    if (typeof req.body?.enabled === 'boolean') conn.meta.enabled = req.body.enabled;
    if (req.body?.config && typeof req.body.config === 'object') {
      conn.meta.config = structuredClone(req.body.config as Record<string, unknown>);
      conn.meta.configHash = sha256Hex(JSON.stringify(conn.meta.config));
    }
    conn.secretValues = applySecretPatch(
      conn.secretValues,
      req.body?.secrets as Record<string, SecretFieldPatch> | undefined,
    );
    conn.meta.rowVersion += 1;
    conn.meta.updatedAt = new Date().toISOString();

    appendAudit(store, {
      entityType: 'connection',
      entityId: conn.meta.connectionId,
      entityCode: conn.meta.code,
      action: 'update',
      beforeSnapshot: before,
      detail: { rowVersion: conn.meta.rowVersion },
    });
    res.json(toConnectionDto(conn));
  });

  router.delete('/connections/:connectionId', (req, res) => {
    const idx = store.connections.findIndex((c) => c.meta.connectionId === req.params.connectionId);
    if (idx < 0) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    const conn = store.connections[idx];
    store.connections.splice(idx, 1);
    appendAudit(store, {
      entityType: 'connection',
      entityId: conn.meta.connectionId,
      entityCode: conn.meta.code,
      action: 'delete',
      beforeSnapshot: toConnectionDto(conn),
    });
    res.status(204).end();
  });

  router.post('/connections/:connectionId/test', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    const now = new Date().toISOString();
    if (conn.meta.kind === 'http') {
      const baseUrl = String(conn.meta.config?.baseUrl ?? '');
      const check = validateOutboundUrl(baseUrl, store.runtimeSettings.blockPrivateNetworks);
      if (!check.ok) {
        conn.meta.health = {
          connectionCode: conn.meta.code,
          healthy: false,
          lastLatencyMs: 2,
          lastCheckedAtUtc: now,
          lastError: check.message,
          circuitOpen: false,
        };
        res.json({
          succeeded: false,
          latencyMs: 2,
          message: check.message,
          errorCode: check.code,
          checkedAtUtc: now,
        });
        return;
      }
    }

    const latencyMs = conn.meta.kind === 'redis' ? 4 : conn.meta.kind === 'database' ? 12 : 26;
    conn.meta.health = {
      connectionCode: conn.meta.code,
      healthy: true,
      lastLatencyMs: latencyMs,
      lastCheckedAtUtc: now,
      lastError: null,
      circuitOpen: false,
    };
    res.json({
      succeeded: true,
      latencyMs,
      message: '连接配置与连通性探活通过',
      errorCode: null,
      checkedAtUtc: now,
    });
  });

  router.get('/connections/:connectionId/references', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    res.json(collectConnectionReferences(store, conn.meta.code));
  });

  router.get('/connections/:connectionId/actions', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    res.json(conn.actions);
  });

  router.post('/connections/:connectionId/actions', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    const actionCode = typeof req.body?.actionCode === 'string' ? req.body.actionCode.trim() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!actionCode || !name) {
      sendApiError(res, 400, 'ACTION_INVALID_INPUT', '动作编码和名称不能为空');
      return;
    }
    if (conn.actions.some((a) => a.actionCode === actionCode)) {
      sendApiError(res, 409, 'ACTION_CODE_DUPLICATE', `动作编码 "${actionCode}" 已存在`);
      return;
    }
    const action: ConnectionActionDto = {
      actionId: newId('act'),
      connectionId: conn.meta.connectionId,
      actionCode,
      name,
      actionKind:
        req.body?.actionKind === 'http_api' ||
        req.body?.actionKind === 'db_query' ||
        req.body?.actionKind === 'db_execute'
          ? req.body.actionKind
          : conn.meta.kind === 'http'
            ? 'http_api'
            : 'db_query',
      description: typeof req.body?.description === 'string' ? req.body.description : null,
      spec: (req.body?.spec && typeof req.body.spec === 'object' ? req.body.spec : {}) as Record<string, unknown>,
      inputSchema: req.body?.inputSchema ?? { type: 'object', properties: {} },
      outputSchema: req.body?.outputSchema ?? { type: 'object', properties: {} },
      rowVersion: 1,
      updatedAt: new Date().toISOString(),
    };
    conn.actions.push(action);
    appendAudit(store, {
      entityType: 'connection_action',
      entityId: action.actionId,
      entityCode: `${conn.meta.code}.${action.actionCode}`,
      action: 'create',
      detail: { name: action.name, actionKind: action.actionKind },
    });
    res.status(201).json(action);
  });

  router.put('/connections/:connectionId/actions/:actionId', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    const action = conn.actions.find((a) => a.actionId === req.params.actionId);
    if (!action) {
      sendApiError(res, 404, 'ACTION_NOT_FOUND', '动作不存在');
      return;
    }
    const nextCode = typeof req.body?.actionCode === 'string' ? req.body.actionCode.trim() : action.actionCode;
    const nextName = typeof req.body?.name === 'string' ? req.body.name.trim() : action.name;
    if (!nextCode || !nextName) {
      sendApiError(res, 400, 'ACTION_INVALID_INPUT', '动作编码和名称不能为空');
      return;
    }
    if (nextCode !== action.actionCode && conn.actions.some((a) => a.actionCode === nextCode)) {
      sendApiError(res, 409, 'ACTION_CODE_DUPLICATE', `动作编码 "${nextCode}" 已存在`);
      return;
    }
    const before = structuredClone(action);
    action.actionCode = nextCode;
    action.name = nextName;
    if (typeof req.body?.description === 'string') {
      action.description = req.body.description;
    }
    if (req.body?.spec && typeof req.body.spec === 'object') {
      action.spec = structuredClone(req.body.spec as Record<string, unknown>);
    }
    if (req.body?.inputSchema) {
      action.inputSchema = req.body.inputSchema;
    }
    if (req.body?.outputSchema) {
      action.outputSchema = req.body.outputSchema;
    }
    action.rowVersion += 1;
    action.updatedAt = new Date().toISOString();
    appendAudit(store, {
      entityType: 'connection_action',
      entityId: action.actionId,
      entityCode: `${conn.meta.code}.${action.actionCode}`,
      action: 'update',
      beforeSnapshot: before,
      detail: { name: action.name },
    });
    res.json(action);
  });

  router.delete('/connections/:connectionId/actions/:actionId', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    const idx = conn.actions.findIndex((a) => a.actionId === req.params.actionId);
    if (idx < 0) {
      sendApiError(res, 404, 'ACTION_NOT_FOUND', '动作不存在');
      return;
    }
    const [removed] = conn.actions.splice(idx, 1);
    appendAudit(store, {
      entityType: 'connection_action',
      entityId: removed.actionId,
      entityCode: `${conn.meta.code}.${removed.actionCode}`,
      action: 'delete',
      beforeSnapshot: removed,
    });
    res.status(204).end();
  });

  router.post('/connections/:connectionId/actions/:actionId/test', (req, res) => {
    const conn = store.connections.find((c) => c.meta.connectionId === req.params.connectionId);
    if (!conn) {
      sendApiError(res, 404, 'CONNECTION_NOT_FOUND', '连接不存在');
      return;
    }
    const action = conn.actions.find((a) => a.actionId === req.params.actionId);
    if (!action) {
      sendApiError(res, 404, 'ACTION_NOT_FOUND', '动作不存在');
      return;
    }
    res.json({
      succeeded: true,
      connectionCode: conn.meta.code,
      actionCode: action.actionCode,
      durationMs: 18,
      inputsEcho: req.body?.inputs ?? {},
      output:
        action.actionKind === 'http_api'
          ? { statusCode: 200, ok: true, data: { message: 'Action dry-run succeeded' } }
          : { rows: [{ sample_id: 1, status: 'OK' }], rowCount: 1 },
    });
  });

  // ---------- Script Groups, Modules & JS Packages ----------
  router.get('/script-groups', (_req, res) => {
    const groupMap = new Map<string, { groupId: string; name: string; scriptCount: number }>();
    for (const grp of store.scriptGroups) {
      groupMap.set(grp.name, { groupId: grp.groupId, name: grp.name, scriptCount: 0 });
    }
    for (const mod of store.scriptModules) {
      const existing = groupMap.get(mod.groupName);
      if (existing) {
        existing.scriptCount += 1;
      } else {
        groupMap.set(mod.groupName, {
          groupId: `sgrp_${mod.groupName}`,
          name: mod.groupName,
          scriptCount: 1,
        });
      }
    }
    res.json(Array.from(groupMap.values()));
  });

  router.post('/script-groups', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      sendApiError(res, 400, 'SCRIPT_GROUP_NAME_REQUIRED', '分组名称不能为空');
      return;
    }
    if (store.scriptGroups.some((g) => g.name === name)) {
      sendApiError(res, 409, 'SCRIPT_GROUP_DUPLICATE', `分组 "${name}" 已存在`);
      return;
    }
    const created = {
      groupId: newId('sgrp'),
      name,
      scriptCount: 0,
    };
    store.scriptGroups.push(created);
    res.status(201).json(created);
  });

  router.get('/script-modules', (req, res) => {
    const groupName = typeof req.query.groupName === 'string' ? req.query.groupName.trim() : '';
    const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim().toLowerCase() : '';
    let items = store.scriptModules.map((m) => ({
      ...m,
      referenceCount: countScriptModuleReferences(store, m.moduleCode),
    }));
    if (groupName) items = items.filter((m) => m.groupName === groupName);
    if (keyword) {
      items = items.filter(
        (m) =>
          m.name.toLowerCase().includes(keyword) ||
          m.moduleCode.toLowerCase().includes(keyword) ||
          (m.description ?? '').toLowerCase().includes(keyword),
      );
    }
    res.json(paginateItems(items, req));
  });

  router.get('/script-modules/:moduleId', (req, res) => {
    const mod = store.scriptModules.find((m) => m.moduleId === req.params.moduleId);
    if (!mod) {
      sendApiError(res, 404, 'SCRIPT_MODULE_NOT_FOUND', '脚本模块不存在');
      return;
    }
    res.json({
      ...mod,
      referenceCount: countScriptModuleReferences(store, mod.moduleCode),
    });
  });

  router.post('/script-modules', (req, res) => {
    const moduleCode = typeof req.body?.moduleCode === 'string' ? req.body.moduleCode.trim() : '';
    if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(moduleCode)) {
      sendApiError(res, 400, 'SCRIPT_INVALID_CODE', 'moduleCode 必须是合法的 JavaScript 标识符');
      return;
    }
    if (store.scriptModules.some((m) => m.moduleCode === moduleCode)) {
      sendApiError(res, 409, 'SCRIPT_CODE_DUPLICATE', `模块编码 "${moduleCode}" 已存在`);
      return;
    }
    const code = typeof req.body?.code === 'string' ? req.body.code : 'module.exports = {};';
    const now = new Date().toISOString();
    const mod = {
      moduleId: newId('mod'),
      moduleCode,
      name: typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim() : moduleCode,
      groupName: typeof req.body?.groupName === 'string' && req.body.groupName ? req.body.groupName : '通用脚本',
      description: typeof req.body?.description === 'string' ? req.body.description : null,
      code,
      dtsContent: typeof req.body?.dtsContent === 'string' ? req.body.dtsContent : null,
      codeSha256: sha256Hex(code),
      deps: Array.isArray(req.body?.deps) ? req.body.deps : [],
      referenceCount: 0,
      rowVersion: 1,
      createdAt: now,
      updatedAt: now,
    };
    store.scriptModules.unshift(mod);
    appendAudit(store, {
      entityType: 'script_module',
      entityId: mod.moduleId,
      entityCode: mod.moduleCode,
      action: 'create',
      detail: { name: mod.name },
    });
    res.status(201).json(mod);
  });

  router.put('/script-modules/:moduleId', (req, res) => {
    const mod = store.scriptModules.find((m) => m.moduleId === req.params.moduleId);
    if (!mod) {
      sendApiError(res, 404, 'SCRIPT_MODULE_NOT_FOUND', '脚本模块不存在');
      return;
    }
    const expectedVersion = parseIfMatch(req.header('If-Match'));
    if (expectedVersion !== null && expectedVersion !== mod.rowVersion) {
      sendApiError(res, 412, 'CONCURRENCY_CONFLICT', '脚本模块已被修改，请刷新后重试');
      return;
    }
    const before = structuredClone(mod);
    if (typeof req.body?.name === 'string' && req.body.name.trim()) mod.name = req.body.name.trim();
    if (typeof req.body?.groupName === 'string') mod.groupName = req.body.groupName;
    if (typeof req.body?.description === 'string') mod.description = req.body.description;
    if (typeof req.body?.code === 'string') {
      const nextCode: string = req.body.code;
      mod.code = nextCode;
      mod.codeSha256 = sha256Hex(nextCode);
    }
    if (req.body?.dtsContent !== undefined) {
      mod.dtsContent = typeof req.body.dtsContent === 'string' ? req.body.dtsContent : null;
    }
    if (Array.isArray(req.body?.deps)) mod.deps = req.body.deps;
    mod.rowVersion += 1;
    mod.updatedAt = new Date().toISOString();
    mod.referenceCount = countScriptModuleReferences(store, mod.moduleCode);

    appendAudit(store, {
      entityType: 'script_module',
      entityId: mod.moduleId,
      entityCode: mod.moduleCode,
      action: 'update',
      beforeSnapshot: before,
      detail: { rowVersion: mod.rowVersion },
    });
    res.json(mod);
  });

  router.delete('/script-modules/:moduleId', (req, res) => {
    const idx = store.scriptModules.findIndex((m) => m.moduleId === req.params.moduleId);
    if (idx < 0) {
      sendApiError(res, 404, 'SCRIPT_MODULE_NOT_FOUND', '脚本模块不存在');
      return;
    }
    const [removed] = store.scriptModules.splice(idx, 1);
    appendAudit(store, {
      entityType: 'script_module',
      entityId: removed.moduleId,
      entityCode: removed.moduleCode,
      action: 'delete',
      beforeSnapshot: removed,
    });
    res.status(204).end();
  });

  router.post('/script-modules/:moduleId/test', (req, res) => {
    const mod = store.scriptModules.find((m) => m.moduleId === req.params.moduleId);
    if (!mod) {
      sendApiError(res, 404, 'SCRIPT_MODULE_NOT_FOUND', '脚本模块不存在');
      return;
    }
    const exportName = typeof req.body?.exportName === 'string' ? req.body.exportName.trim() : '';
    const args = Array.isArray(req.body?.args) ? req.body.args : [];
    const code = typeof req.body?.codeOverride === 'string' ? req.body.codeOverride : mod.code ?? '';
    const deps = Array.isArray(req.body?.depsOverride) ? req.body.depsOverride : mod.deps;
    try {
      const { durationMs, result } = executeScriptModuleInSandbox(code, exportName, args, {
        store,
        deps,
      });
      res.json({ ok: true, exportName, durationMs, result });
    } catch (err) {
      sendApiError(
        res,
        400,
        'SCRIPT_EXECUTION_ERROR',
        err instanceof Error ? err.message : '脚本试跑失败',
      );
    }
  });

  router.get('/js-packages', (req, res) => {
    const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim().toLowerCase() : '';
    const enabledRaw = typeof req.query.enabled === 'string' ? req.query.enabled.trim() : '';
    let items = store.jsPackages;
    if (enabledRaw === 'true' || enabledRaw === 'false') {
      const targetEnabled = enabledRaw === 'true';
      items = items.filter((p) => p.enabled === targetEnabled);
    }
    if (keyword) {
      items = items.filter(
        (p) =>
          p.packageName.toLowerCase().includes(keyword) ||
          p.defaultAlias.toLowerCase().includes(keyword) ||
          (p.description ?? '').toLowerCase().includes(keyword),
      );
    }
    res.json(items);
  });

  router.post('/js-packages', (req, res) => {
    const packageName = typeof req.body?.packageName === 'string' ? req.body.packageName.trim() : '';
    const defaultAlias = typeof req.body?.defaultAlias === 'string' ? req.body.defaultAlias.trim() : '';
    const bundleCode = typeof req.body?.bundleCode === 'string' ? req.body.bundleCode : '';
    if (!packageName || !defaultAlias) {
      sendApiError(res, 400, 'PKG_INVALID_INPUT', 'packageName 与 defaultAlias 不能为空');
      return;
    }
    const pkg = {
      packageId: newId('pkg'),
      packageName,
      defaultAlias,
      version: typeof req.body?.version === 'string' && req.body.version ? req.body.version : '1.0.0',
      moduleFormat: (req.body?.moduleFormat === 'esm' ? 'esm' : 'cjs') as 'cjs' | 'esm',
      bundleCode,
      dtsContent: typeof req.body?.dtsContent === 'string' ? req.body.dtsContent : null,
      codeSha256: sha256Hex(bundleCode),
      sizeBytes: Buffer.byteLength(bundleCode, 'utf8'),
      enabled: true,
      description: typeof req.body?.description === 'string' ? req.body.description : null,
      referenceCount: 0,
      rowVersion: 1,
      updatedAt: new Date().toISOString(),
    };
    store.jsPackages.unshift(pkg);
    res.status(201).json(pkg);
  });

  router.put('/js-packages/:packageId', (req, res) => {
    const pkg = store.jsPackages.find((p) => p.packageId === req.params.packageId);
    if (!pkg) {
      sendApiError(res, 404, 'PKG_NOT_FOUND', 'JS 包不存在');
      return;
    }
    const version = typeof req.body?.version === 'string' ? req.body.version.trim() : '';
    const defaultAlias = typeof req.body?.defaultAlias === 'string' ? req.body.defaultAlias.trim() : '';
    if (!version || !defaultAlias) {
      sendApiError(res, 400, 'PKG_INVALID_INPUT', '版本号与默认别名不能为空');
      return;
    }
    const bundleCode = typeof req.body?.bundleCode === 'string' ? req.body.bundleCode : pkg.bundleCode;
    pkg.version = version;
    pkg.defaultAlias = defaultAlias;
    pkg.description = typeof req.body?.description === 'string' ? req.body.description : null;
    pkg.bundleCode = bundleCode;
    pkg.codeSha256 = sha256Hex(bundleCode);
    pkg.sizeBytes = Buffer.byteLength(bundleCode, 'utf8');
    pkg.rowVersion += 1;
    pkg.updatedAt = new Date().toISOString();
    res.json(pkg);
  });

  router.patch('/js-packages/:packageId/enabled', (req, res) => {
    const pkg = store.jsPackages.find((p) => p.packageId === req.params.packageId);
    if (!pkg) {
      sendApiError(res, 404, 'PKG_NOT_FOUND', 'JS 包不存在');
      return;
    }
    pkg.enabled = Boolean(req.body?.enabled);
    pkg.rowVersion += 1;
    pkg.updatedAt = new Date().toISOString();
    res.json(pkg);
  });

  router.delete('/js-packages/:packageId', (req, res) => {
    const idx = store.jsPackages.findIndex((p) => p.packageId === req.params.packageId);
    if (idx < 0) {
      sendApiError(res, 404, 'PKG_NOT_FOUND', 'JS 包不存在');
      return;
    }
    store.jsPackages.splice(idx, 1);
    res.status(204).end();
  });

  // ---------- Global Variables ----------
  router.get('/variables', (req, res) => {
    const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim().toLowerCase() : '';
    const groupName = typeof req.query.groupName === 'string' ? req.query.groupName.trim() : '';
    let items = store.variables.map(toGlobalVariableDto);
    if (groupName) items = items.filter((v) => v.groupName === groupName);
    if (keyword) {
      items = items.filter(
        (v) =>
          v.varKey.toLowerCase().includes(keyword) ||
          v.groupName.toLowerCase().includes(keyword) ||
          (v.description ?? '').toLowerCase().includes(keyword),
      );
    }
    res.json(paginateItems(items, req));
  });

  router.post('/variables', (req, res) => {
    const varKey = typeof req.body?.varKey === 'string' ? req.body.varKey.trim() : '';
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(varKey)) {
      sendApiError(res, 400, 'VAR_INVALID_KEY', '变量键名须为字母/下划线开头的标识符');
      return;
    }
    if (store.variables.some((v) => v.varKey === varKey)) {
      sendApiError(res, 409, 'VAR_KEY_DUPLICATE', `全局变量 "${varKey}" 已存在`);
      return;
    }
    const valueType = (['string', 'number', 'boolean', 'json'].includes(req.body?.valueType)
      ? req.body.valueType
      : 'string') as 'string' | 'number' | 'boolean' | 'json';
    const now = new Date().toISOString();
    const record = {
      variableId: newId('var'),
      varKey,
      valueType,
      isSecret: Boolean(req.body?.isSecret),
      rawValue: req.body?.value,
      groupName: typeof req.body?.groupName === 'string' && req.body.groupName ? req.body.groupName : '全局默认',
      description: typeof req.body?.description === 'string' ? req.body.description : null,
      rowVersion: 1,
      createdAt: now,
      updatedAt: now,
    };
    store.variables.unshift(record);
    appendAudit(store, {
      entityType: 'variable',
      entityId: record.variableId,
      entityCode: record.varKey,
      action: 'create',
      detail: { valueType, isSecret: record.isSecret },
    });
    res.status(201).json(toGlobalVariableDto(record));
  });

  router.delete('/variables/:variableId', (req, res) => {
    const idx = store.variables.findIndex((v) => v.variableId === req.params.variableId);
    if (idx < 0) {
      sendApiError(res, 404, 'VAR_NOT_FOUND', '全局变量不存在');
      return;
    }
    const [removed] = store.variables.splice(idx, 1);
    appendAudit(store, {
      entityType: 'variable',
      entityId: removed.variableId,
      entityCode: removed.varKey,
      action: 'delete',
      beforeSnapshot: toGlobalVariableDto(removed),
    });
    res.status(204).end();
  });

  // ---------- OAuth2 Clients / API Keys ----------
  router.get('/oauth-clients', (_req, res) => {
    res.json(store.oauthClients.map((c) => c.dto));
  });

  router.post('/oauth-clients', (req, res) => {
    const clientName = typeof req.body?.clientName === 'string' ? req.body.clientName.trim() : '';
    if (!clientName) {
      sendApiError(res, 400, 'OAUTH_CLIENT_NAME_REQUIRED', '客户端名称不能为空');
      return;
    }
    const oauthClientId = newId('oauth');
    const clientId = `ac_cli_${crypto.randomBytes(6).toString('hex')}`;
    const clientSecret = `ac_sec_${crypto.randomBytes(18).toString('hex')}`;
    const secretPrefix = clientSecret.slice(0, 10);
    const now = new Date().toISOString();
    const dto = {
      oauthClientId,
      apiKeyId: oauthClientId,
      clientId,
      clientName,
      keyName: clientName,
      secretPrefix,
      keyPrefix: secretPrefix,
      scopes: Array.isArray(req.body?.scopes) ? req.body.scopes.map(String) : [],
      allowAllFlows: req.body?.allowAllFlows !== false,
      authorizedFlowIds: Array.isArray(req.body?.authorizedFlowIds) ? req.body.authorizedFlowIds.map(String) : [],
      enabled: true,
      expiresAt: typeof req.body?.expiresAt === 'string' ? req.body.expiresAt : null,
      description: typeof req.body?.description === 'string' ? req.body.description : null,
      rowVersion: 1,
      createdAt: now,
      updatedAt: now,
    };
    store.oauthClients.unshift({ dto, secretHash: hashSecret(clientSecret) });
    appendAudit(store, {
      entityType: 'oauth_client',
      entityId: oauthClientId,
      entityCode: clientId,
      action: 'create',
      detail: { clientName, scopes: dto.scopes },
    });
    res.status(201).json({
      apiKey: dto,
      oauthClientId,
      apiKeyId: oauthClientId,
      clientId,
      clientName,
      clientSecret,
      plainKey: clientSecret,
      secretPrefix,
      keyPrefix: secretPrefix,
      rowVersion: 1,
    });
  });

  router.post('/oauth-clients/:oauthClientId/rotate', (req, res) => {
    const entry = store.oauthClients.find((c) => c.dto.oauthClientId === req.params.oauthClientId);
    if (!entry) {
      sendApiError(res, 404, 'OAUTH_CLIENT_NOT_FOUND', '客户端不存在');
      return;
    }
    const clientSecret = `ac_sec_${crypto.randomBytes(18).toString('hex')}`;
    const secretPrefix = clientSecret.slice(0, 10);
    entry.secretHash = hashSecret(clientSecret);
    entry.dto.secretPrefix = secretPrefix;
    entry.dto.keyPrefix = secretPrefix;
    entry.dto.rowVersion += 1;
    entry.dto.updatedAt = new Date().toISOString();
    appendAudit(store, {
      entityType: 'oauth_client',
      entityId: entry.dto.oauthClientId,
      entityCode: entry.dto.clientId,
      action: 'rotate_secret',
    });
    res.json({
      apiKey: entry.dto,
      oauthClientId: entry.dto.oauthClientId,
      apiKeyId: entry.dto.apiKeyId,
      clientId: entry.dto.clientId,
      clientName: entry.dto.clientName,
      clientSecret,
      plainKey: clientSecret,
      secretPrefix,
      keyPrefix: secretPrefix,
      rowVersion: entry.dto.rowVersion,
    });
  });

  router.put('/oauth-clients/:oauthClientId', (req, res) => {
    const entry = store.oauthClients.find((c) => c.dto.oauthClientId === req.params.oauthClientId);
    if (!entry) {
      sendApiError(res, 404, 'OAUTH_CLIENT_NOT_FOUND', '客户端不存在');
      return;
    }
    const expectedVersion = parseIfMatch(req.header('If-Match'));
    if (expectedVersion !== null && expectedVersion !== entry.dto.rowVersion) {
      sendApiError(res, 412, 'CONCURRENCY_CONFLICT', '客户端状态已变化，请刷新重试');
      return;
    }
    const before = structuredClone(entry.dto);
    if (typeof req.body?.clientName === 'string' && req.body.clientName.trim()) {
      entry.dto.clientName = req.body.clientName.trim();
      entry.dto.keyName = entry.dto.clientName;
    }
    if (Array.isArray(req.body?.scopes)) entry.dto.scopes = req.body.scopes.map(String);
    if (typeof req.body?.allowAllFlows === 'boolean') entry.dto.allowAllFlows = req.body.allowAllFlows;
    if (typeof req.body?.enabled === 'boolean') entry.dto.enabled = req.body.enabled;
    if (req.body?.expiresAt !== undefined) {
      entry.dto.expiresAt = typeof req.body.expiresAt === 'string' ? req.body.expiresAt : null;
    }
    if (typeof req.body?.description === 'string') entry.dto.description = req.body.description;
    entry.dto.rowVersion += 1;
    entry.dto.updatedAt = new Date().toISOString();
    appendAudit(store, {
      entityType: 'oauth_client',
      entityId: entry.dto.oauthClientId,
      entityCode: entry.dto.clientId,
      action: 'update',
      beforeSnapshot: before,
    });
    res.json(entry.dto);
  });

  router.delete('/oauth-clients/:oauthClientId', (req, res) => {
    const idx = store.oauthClients.findIndex((c) => c.dto.oauthClientId === req.params.oauthClientId);
    if (idx < 0) {
      sendApiError(res, 404, 'OAUTH_CLIENT_NOT_FOUND', '客户端不存在');
      return;
    }
    const [removed] = store.oauthClients.splice(idx, 1);
    appendAudit(store, {
      entityType: 'oauth_client',
      entityId: removed.dto.oauthClientId,
      entityCode: removed.dto.clientId,
      action: 'delete',
      beforeSnapshot: removed.dto,
    });
    res.status(204).end();
  });

  // ---------- Executions & Cron Jobs ----------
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

  // ---------- Settings & Audit Logs ----------
  router.get('/settings/runtime', (_req, res) => {
    res.json(store.runtimeSettings);
  });

  router.put('/settings/runtime', (req, res) => {
    const before = structuredClone(store.runtimeSettings);
    if (req.body?.defaultApiTemplate !== undefined) {
      store.runtimeSettings.defaultApiTemplate = req.body.defaultApiTemplate;
    }
    if (req.body?.defaultErrorTemplate !== undefined) {
      store.runtimeSettings.defaultErrorTemplate = req.body.defaultErrorTemplate;
    }
    if (typeof req.body?.blockPrivateNetworks === 'boolean') {
      store.runtimeSettings.blockPrivateNetworks = req.body.blockPrivateNetworks;
    }
    if (Array.isArray(req.body?.allowedOutboundCidrs)) {
      store.runtimeSettings.allowedOutboundCidrs = req.body.allowedOutboundCidrs.map(String);
    }
    if (Array.isArray(req.body?.blockedCidrs)) {
      store.runtimeSettings.blockedCidrs = req.body.blockedCidrs.map(String);
    }
    if (typeof req.body?.maxRedirects === 'number') {
      store.runtimeSettings.maxRedirects = Math.min(10, Math.max(0, req.body.maxRedirects));
    }
    store.runtimeSettings.updatedAt = new Date().toISOString();
    appendAudit(store, {
      entityType: 'system',
      entityId: 'runtime',
      entityCode: 'runtime_settings',
      action: 'update',
      beforeSnapshot: before,
      detail: { blockPrivateNetworks: store.runtimeSettings.blockPrivateNetworks },
    });
    res.json(store.runtimeSettings);
  });

  router.get('/settings/admin-secret', (_req, res) => {
    const source = getEffectiveAdminSecretSource(store);
    res.json({
      configured: source.mode !== 'none',
      updatedAt: store.adminSecret.updatedAt,
    });
  });

  router.put('/settings/admin-secret', (req, res) => {
    const newSecret = typeof req.body?.newSecret === 'string' ? req.body.newSecret.trim() : '';
    if (newSecret.length < 6) {
      sendApiError(res, 400, 'ADMIN_SECRET_TOO_SHORT', '管理密钥长度至少为 6 位');
      return;
    }
    store.adminSecret = {
      hash: hashSecret(newSecret),
      updatedAt: new Date().toISOString(),
    };
    appendAudit(store, {
      entityType: 'system',
      entityId: 'admin-secret',
      entityCode: 'admin_secret',
      action: 'rotate_admin_secret',
    });
    res.json({ configured: true, updatedAt: store.adminSecret.updatedAt });
  });

  router.get('/audit-logs', (req, res) => {
    const entityType = typeof req.query.entityType === 'string' ? req.query.entityType : '';
    const entityCode = typeof req.query.entityCode === 'string' ? req.query.entityCode.trim().toLowerCase() : '';
    let items = store.auditLogs;
    if (entityType) items = items.filter((a) => a.entityType === entityType);
    if (entityCode) {
      items = items.filter(
        (a) =>
          (a.entityCode ?? '').toLowerCase().includes(entityCode) ||
          JSON.stringify(a.detail ?? '').toLowerCase().includes(entityCode),
      );
    }
    res.json(paginateItems(items, req));
  });

  return router;
}
