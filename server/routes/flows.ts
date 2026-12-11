import { Router } from 'express';
import type {
  FlowDefinition,
  FlowExportDocument,
} from '../../src/app/shared/types/apicenter.ts';
import {
  appendAudit,
  buildOpenApiDocument,
  computeFlowDiff,
  createDefaultFlowDsl,
  createFlowEditorTemplate,
  newId,
  normalizePath,
  parseIfMatch,
  sha256Hex,
  toFlowDetail,
  toFlowSummary,
  validateFlowWithStore,
  type ApiCenterStore,
} from '../store.ts';
import { executeFlowDebug, type DebugExecuteInput } from '../flowDebugRunner.ts';
import { paginateItems, sendApiError } from './common.ts';

export function createFlowsRouter(store: ApiCenterStore): Router {
  const router = Router();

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

  router.get('/openapi.json', (_req, res) => {
    res.json(buildOpenApiDocument(store));
  });

  router.get('/flows', (req, res) => {
    const groupId = typeof req.query.groupId === 'string' ? req.query.groupId : '';
    const triggerType = typeof req.query.triggerType === 'string' ? req.query.triggerType : '';
    const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim().toLowerCase() : '';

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
    res.json(paginateItems(list, req));
  });

  router.get('/flows/template', (req, res) => {
    const triggerTypeRaw = typeof req.query.triggerType === 'string' ? req.query.triggerType.trim() : '';
    const triggerType = triggerTypeRaw === 'api' || triggerTypeRaw === 'cron' ? triggerTypeRaw : undefined;
    res.json(createFlowEditorTemplate(triggerType));
  });

  router.post('/flows/validate', (req, res) => {
    const dsl = req.body?.draftDsl as FlowDefinition | undefined;
    if (!dsl || typeof dsl !== 'object' || !dsl.trigger) {
      sendApiError(res, 400, 'FLOW_DSL_REQUIRED', '缺少有效的 draftDsl');
      return;
    }
    const diagnostics = validateFlowWithStore(store, dsl);
    const hasError = diagnostics.some((d) => d.severity === 'error');
    res.json({ valid: !hasError, diagnostics });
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

  return router;
}
