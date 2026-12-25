import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import type {
  FlowDefinition,
  FlowGroupDto,
} from '../../src/app/shared/types/apicenter.ts';
import { collectFlowGroupSubtreeIds } from '../../src/app/shared/lib/flowUtils.ts';
import {
  appendAudit,
  buildApiResponseConfig,
  buildOpenApiDocument,
  buildThrowErrorConfig,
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

const FLOW_CODE_SLUG_RE = /^[a-zA-Z][a-zA-Z0-9_-]{1,63}$/;

function setFlowETag(res: Response, rowVersion: number): void {
  res.setHeader('ETag', `"v${rowVersion}"`);
}

function buildFlowGroupTree(store: ApiCenterStore): FlowGroupDto[] {
  const counts = new Map<string, number>();
  for (const f of store.flows) {
    counts.set(f.groupId, (counts.get(f.groupId) ?? 0) + 1);
  }
  const nodesById = new Map<string, FlowGroupDto>();
  for (const g of store.groups) {
    nodesById.set(g.groupId, {
      id: g.id ?? g.groupId,
      groupId: g.groupId,
      parentId: g.parentId,
      name: g.name,
      sortOrder: g.sortOrder,
      flowCount: counts.get(g.groupId) ?? 0,
      createdAt: g.createdAt ?? new Date().toISOString(),
      children: [],
    });
  }
  const roots: FlowGroupDto[] = [];
  for (const node of nodesById.values()) {
    const parent = node.parentId ? nodesById.get(node.parentId) : undefined;
    if (parent && parent.groupId !== node.groupId) {
      parent.children!.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortNodes = (list: FlowGroupDto[]) => {
    list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    for (const item of list) {
      if (item.children && item.children.length > 0) sortNodes(item.children);
    }
  };
  sortNodes(roots);
  return roots;
}

function resolveFlowSlugCode(
  store: ApiCenterStore,
  rawCode: string,
  name: string,
): { ok: true; code: string } | { ok: false; status: number; code: string; message: string } {
  const trimmed = rawCode.trim();
  if (trimmed) {
    if (!FLOW_CODE_SLUG_RE.test(trimmed)) {
      return {
        ok: false,
        status: 400,
        code: 'COMMON_VALIDATION_FAILED',
        message: `编排编码 '${trimmed}' 非法，必须以字母开头且仅包含字母、数字、下划线或连字符（2~64位）。`,
      };
    }
    if (store.flows.some((f) => f.code === trimmed)) {
      return {
        ok: false,
        status: 409,
        code: 'COMMON_DUPLICATE_CODE',
        message: `编排编码 '${trimmed}' 已存在。`,
      };
    }
    return { ok: true, code: trimmed };
  }
  const asciiBase = name.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/^_+/, '');
  const prefix = /^[a-zA-Z]/.test(asciiBase) ? asciiBase.slice(0, 48) : 'flow';
  let candidate = `${prefix}_${crypto.randomBytes(3).toString('hex')}`;
  while (store.flows.some((f) => f.code === candidate)) {
    candidate = `${prefix}_${crypto.randomBytes(3).toString('hex')}`;
  }
  return { ok: true, code: candidate };
}

export function createFlowsRouter(store: ApiCenterStore): Router {
  const router = Router();

  router.get('/node-descriptors', (req, res) => {
    const category = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
    const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim().toLowerCase() : '';
    let list = store.nodeDescriptors.map((d) => {
      if (d.type === 'throw_error') {
        return { ...d, defaultConfig: buildThrowErrorConfig(store.runtimeSettings?.defaultErrorTemplate) };
      }
      if (d.type === 'early_return') {
        const apiCfg = buildApiResponseConfig(store.runtimeSettings?.defaultApiTemplate);
        return {
          ...d,
          defaultConfig: apiCfg,
          defaultConfigByTrigger: {
            ...(d.defaultConfigByTrigger ?? {}),
            api: apiCfg,
          },
        };
      }
      return d;
    });
    if (category) list = list.filter((d) => d.category.toLowerCase() === category);
    if (keyword) {
      list = list.filter(
        (d) =>
          (d.displayName ?? d.label).toLowerCase().includes(keyword) ||
          d.type.toLowerCase().includes(keyword) ||
          d.description.toLowerCase().includes(keyword),
      );
    }
    res.json(list);
  });

  router.get('/flow-groups', (_req, res) => {
    res.json(buildFlowGroupTree(store));
  });

  router.post('/flow-groups', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '分组名称不能为空');
      return;
    }
    const parentId = typeof req.body?.parentId === 'string' && req.body.parentId.trim() ? req.body.parentId.trim() : null;
    if (parentId && !store.groups.some((g) => g.groupId === parentId)) {
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '父级编排分组不存在');
      return;
    }
    if (store.groups.some((g) => g.parentId === parentId && g.name.toLowerCase() === name.toLowerCase())) {
      sendApiError(res, 409, 'COMMON_DUPLICATE_CODE', `同级已存在名为 '${name}' 的编排分组。`);
      return;
    }
    const groupId = newId('grp');
    const sortOrder = typeof req.body?.sortOrder === 'number' && Number.isFinite(req.body.sortOrder)
      ? Math.trunc(req.body.sortOrder)
      : store.groups.length + 1;
    const group: FlowGroupDto = {
      id: groupId,
      groupId,
      parentId,
      name,
      sortOrder,
      flowCount: 0,
      createdAt: new Date().toISOString(),
      children: [],
    };
    store.groups.push(group);
    res.status(201).json(group);
  });

  router.put('/flow-groups/:groupId', (req, res) => {
    const group = store.groups.find((g) => g.groupId === req.params.groupId);
    if (!group) {
      sendApiError(res, 404, 'COMMON_NOT_FOUND', `分组 '${req.params.groupId}' 不存在。`);
      return;
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '分组名称不能为空。');
      return;
    }
    if (name.length > 100) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '分组名称长度不能超过 100 个字符。');
      return;
    }
    const nextParentId =
      typeof req.body?.parentId === 'string' && req.body.parentId.trim()
        ? req.body.parentId.trim()
        : null;
    if (store.groups.some((g) => g.groupId !== group.groupId && g.parentId === nextParentId && g.name.toLowerCase() === name.toLowerCase())) {
      sendApiError(res, 409, 'COMMON_DUPLICATE_CODE', `同级已存在名为 '${name}' 的编排分组。`);
      return;
    }
    if (nextParentId !== null) {
      if (nextParentId === group.groupId) {
        sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '分组不能将自身设置为父分组。');
        return;
      }
      const lookup = new Map(store.groups.map((g) => [g.groupId, g]));
      if (!lookup.has(nextParentId)) {
        sendApiError(res, 404, 'COMMON_NOT_FOUND', `目标父分组 '${nextParentId}' 不存在。`);
        return;
      }
      let current: string | null = nextParentId;
      const visited = new Set<string>([group.groupId]);
      while (current) {
        if (visited.has(current)) {
          sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '分组层级不允许形成循环引用。');
          return;
        }
        visited.add(current);
        current = lookup.get(current)?.parentId ?? null;
      }
    }
    group.name = name;
    group.parentId = nextParentId;
    if (typeof req.body?.sortOrder === 'number' && Number.isFinite(req.body.sortOrder)) {
      group.sortOrder = Math.trunc(req.body.sortOrder);
    }
    const flowCount = store.flows.filter((f) => f.groupId === group.groupId).length;
    res.json({
      id: group.id ?? group.groupId,
      groupId: group.groupId,
      parentId: group.parentId,
      name: group.name,
      sortOrder: group.sortOrder,
      flowCount,
      createdAt: group.createdAt ?? new Date().toISOString(),
      children: [],
    });
  });

  router.delete('/flow-groups/:groupId', (req, res) => {
    const idx = store.groups.findIndex((g) => g.groupId === req.params.groupId);
    if (idx < 0) {
      sendApiError(res, 404, 'COMMON_NOT_FOUND', `分组 '${req.params.groupId}' 不存在。`);
      return;
    }
    const group = store.groups[idx];
    const hasChildren = store.groups.some((g) => g.parentId === group.groupId);
    const hasFlows = store.flows.some((f) => f.groupId === group.groupId);
    if (hasChildren || hasFlows) {
      sendApiError(
        res,
        409,
        'FLOW_GROUP_NOT_EMPTY',
        `分组 '${group.name}' 下仍存在子分组或活跃编排，无法删除。`,
      );
      return;
    }
    store.groups.splice(idx, 1);
    res.status(204).end();
  });

  router.get('/openapi.json', (_req, res) => {
    res.json(buildOpenApiDocument(store));
  });

  router.get('/flows', (req, res) => {
    const groupId = typeof req.query.groupId === 'string' ? req.query.groupId : '';
    const triggerType = typeof req.query.triggerType === 'string' ? req.query.triggerType : '';
    const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim().toLowerCase() : '';

    let list = store.flows.map(toFlowSummary);
    if (groupId) {
      const subtreeIds = new Set(collectFlowGroupSubtreeIds(buildFlowGroupTree(store), groupId));
      list = list.filter((f) => subtreeIds.has(f.groupId));
    }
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
    const apiTemplate =
      store.runtimeSettings.defaultApiTemplate ?? store.runtimeSettings.templateDefaults.apiTemplate;
    res.json(createFlowEditorTemplate(triggerType, apiTemplate));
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
    if (req.body?.layoutMode !== undefined && req.body.layoutMode !== 'vertical') {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '不支持的布局模式，仅支持 vertical');
      return;
    }
    if (!name) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '编排名称不能为空');
      return;
    }
    if (incomingDsl && typeof incomingDsl === 'object' && !incomingDsl.trigger) {
      sendApiError(res, 422, 'FLOW_DSL_INVALID', '编排首节点（触发器）不能为空。');
      return;
    }
    const codeInput = typeof req.body?.code === 'string' ? req.body.code : '';
    const codeResult = resolveFlowSlugCode(store, codeInput, name);
    if (!codeResult.ok) {
      sendApiError(res, codeResult.status, codeResult.code, codeResult.message);
      return;
    }
    const code = codeResult.code;
    const triggerType: 'api' | 'cron' =
      incomingDsl?.trigger?.type === 'cron_trigger' ||
      (!incomingDsl && req.body?.triggerType === 'cron') ||
      incomingDsl?.triggerType === 'cron'
        ? 'cron'
        : 'api';
    const description =
      typeof req.body?.description === 'string'
        ? req.body.description
        : incomingDsl?.description ?? '';
    const tags = Array.isArray(req.body?.tags)
      ? req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
      : [];
    const requestedGroupId = typeof req.body?.groupId === 'string' ? req.body.groupId.trim() : '';
    if (requestedGroupId && !store.groups.some((g) => g.groupId === requestedGroupId)) {
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '编排分组不存在');
      return;
    }
    const groupId = requestedGroupId || store.groups[0]?.groupId || 'grp_core';

    const now = new Date().toISOString();
    const dsl: FlowDefinition =
      incomingDsl && typeof incomingDsl === 'object' && incomingDsl.trigger
        ? {
            ...structuredClone(incomingDsl),
            schemaVersion: '2.0',
            flowCode: code,
            name,
            triggerType,
            tags: [...tags],
            description,
          }
        : createDefaultFlowDsl({
            flowCode: code,
            name,
            triggerType,
            description,
            apiResponseTemplate:
              store.runtimeSettings.defaultApiTemplate ?? store.runtimeSettings.templateDefaults.apiTemplate,
          });
    dsl.tags = [...tags];

    const record = {
      flowId: newId('flow'),
      groupId,
      code,
      name,
      triggerType,
      tags,
      description: description || null,
      layoutMode: 'vertical' as const,
      latestVersion: 0,
      publishedVersion: null,
      isPublished: false,
      hasDraftVersion: true,
      cronEnabled: true,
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
      entityCode: record.code,
      action: 'create',
      detail: { name: record.name, triggerType },
    });
    setFlowETag(res, record.rowVersion);
    res.status(201).json(toFlowDetail(record));
  });

  router.get('/flows/:id', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '编排不存在');
      return;
    }
    setFlowETag(res, flow.rowVersion);
    res.json(toFlowDetail(flow));
  });

  router.put('/flows/:id', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '编排不存在');
      return;
    }
    const ifMatch = parseIfMatch(req.header('If-Match'));
    if (!ifMatch.present) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '缺少必需的并发控制请求头 If-Match（格式："v{rowVersion}"）。');
      return;
    }
    if (!ifMatch.valid) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '请求头 If-Match 格式非法，期望格式为 "v{rowVersion}"。');
      return;
    }
    if (ifMatch.rowVersion !== flow.rowVersion) {
      sendApiError(res, 409, 'COMMON_CONCURRENCY_CONFLICT', '草稿已被其他操作修改，请刷新后重试');
      return;
    }
    if (req.body?.layoutMode !== undefined && req.body.layoutMode !== 'vertical') {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '不支持的布局模式，仅支持 vertical');
      return;
    }
    const before = toFlowDetail(flow);
    const draftDsl = req.body?.draftDsl as FlowDefinition | undefined;
    if (!draftDsl || typeof draftDsl !== 'object') {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '草稿 DSL 不能为空');
      return;
    }
    if (!draftDsl.trigger) {
      sendApiError(res, 422, 'FLOW_DSL_INVALID', '编排首节点（触发器）不能为空。');
      return;
    }

    const nextName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!nextName) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '编排名称不能为空');
      return;
    }
    if (typeof req.body?.groupId === 'string' && req.body.groupId.trim()) {
      const nextGroupId = req.body.groupId.trim();
      if (!store.groups.some((g) => g.groupId === nextGroupId)) {
        sendApiError(res, 404, 'COMMON_NOT_FOUND', '编排分组不存在');
        return;
      }
      flow.groupId = nextGroupId;
    }

    const nextTriggerType = draftDsl.trigger.type === 'cron_trigger' ? 'cron' : 'api';
    if (nextTriggerType !== flow.triggerType && flow.isPublished) {
      sendApiError(res, 422, 'FLOW_DSL_INVALID', '已发布编排请先撤回下线后再切换触发类型。');
      return;
    }

    flow.draftDsl = structuredClone(draftDsl);
    flow.name = nextName;
    flow.draftDsl.name = nextName;
    flow.draftDsl.flowCode = flow.code;
    flow.triggerType = nextTriggerType;
    flow.draftDsl.triggerType = nextTriggerType;
    if (typeof req.body?.description === 'string') {
      flow.description = req.body.description;
      flow.draftDsl.description = req.body.description;
    } else {
      flow.description = null;
      flow.draftDsl.description = '';
    }
    flow.tags = Array.isArray(req.body?.tags)
      ? req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
      : [];
    flow.draftDsl.tags = [...flow.tags];
    flow.layoutMode = 'vertical';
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
    setFlowETag(res, flow.rowVersion);
    res.json({ flow: toFlowDetail(flow), diagnostics });
  });

  router.delete('/flows/:id', (req, res) => {
    const idx = store.flows.findIndex((f) => f.flowId === req.params.id);
    if (idx < 0) {
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '编排不存在');
      return;
    }
    const flow = store.flows[idx];
    if (flow.isPublished) {
      sendApiError(res, 409, 'FLOW_HAS_PUBLISHED_RELEASE', '请先撤回已发布的编排再删除');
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
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '编排不存在');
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
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '编排不存在');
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
    setFlowETag(res, flow.rowVersion);
    res.json(toFlowDetail(flow));
  });

  router.delete('/flows/:id/draft', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '编排不存在');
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
    setFlowETag(res, flow.rowVersion);
    res.json(toFlowDetail(flow));
  });

  router.post('/flows/:id/publish', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '编排不存在');
      return;
    }
    const diagnostics = validateFlowWithStore(store, flow.draftDsl);
    const errors = diagnostics.filter((d) => d.severity === 'error');
    if (errors.length > 0) {
      sendApiError(res, 422, errors[0].code, `发布失败：存在 ${errors.length} 处静态校验错误`, { diagnostics });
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
    setFlowETag(res, flow.rowVersion);
    res.json(toFlowDetail(flow));
  });

  router.post('/flows/:id/withdraw', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '编排不存在');
      return;
    }
    if (!flow.isPublished) {
      sendApiError(res, 409, 'FLOW_NOT_PUBLISHED', '编排尚未发布，无法撤回');
      return;
    }
    const prevVersion = flow.publishedVersion;
    flow.isPublished = false;
    flow.hasDraftVersion = true;
    flow.updatedAt = new Date().toISOString();
    appendAudit(store, {
      entityType: 'flow',
      entityId: flow.flowId,
      entityCode: flow.code,
      action: 'withdraw',
      detail: { previousPublishedVersion: prevVersion },
    });
    setFlowETag(res, flow.rowVersion);
    res.json(toFlowDetail(flow));
  });

  router.post('/flows/:id/clone', (req, res) => {
    const source = store.flows.find((f) => f.flowId === req.params.id);
    if (!source) {
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '源编排不存在');
      return;
    }
    const rawNewCode = typeof req.body?.newCode === 'string' ? req.body.newCode.trim() : '';
    if (!rawNewCode || !FLOW_CODE_SLUG_RE.test(rawNewCode)) {
      sendApiError(
        res,
        400,
        'COMMON_VALIDATION_FAILED',
        `克隆编码 '${rawNewCode}' 非法，必须以字母开头且仅包含字母、数字、下划线或连字符（2~64位）。`,
      );
      return;
    }
    if (store.flows.some((f) => f.code === rawNewCode)) {
      sendApiError(res, 409, 'COMMON_DUPLICATE_CODE', `编排编码 '${rawNewCode}' 已存在。`);
      return;
    }
    const newName =
      typeof req.body?.newName === 'string' && req.body.newName.trim()
        ? req.body.newName.trim()
        : `${source.name} 副本`;
    const groupId =
      typeof req.body?.groupId === 'string' && req.body.groupId ? req.body.groupId : source.groupId;

    const now = new Date().toISOString();
    const clonedDsl = structuredClone(source.draftDsl);
    clonedDsl.flowCode = rawNewCode;
    clonedDsl.name = newName;
    const cloned = {
      flowId: newId('flow'),
      groupId,
      code: rawNewCode,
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
    setFlowETag(res, cloned.rowVersion);
    res.status(201).json(toFlowDetail(cloned));
  });

  router.post('/flows/:id/debug', async (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '编排不存在');
      return;
    }
    const incomingDsl = req.body?.draftDsl as FlowDefinition | undefined;
    const rawInput = (req.body?.input ?? {}) as DebugExecuteInput;
    const triggerTime = typeof req.body?.triggerTime === 'string' ? req.body.triggerTime : undefined;
    const debugInput: DebugExecuteInput =
      triggerTime && !rawInput.scheduledTime ? { ...rawInput, scheduledTime: triggerTime } : rawInput;
    const exec = await executeFlowDebug(store, flow, incomingDsl, debugInput);
    store.executions.unshift(exec);
    res.json({
      executionId: exec.executionId,
      traceId: exec.traceId,
      status: exec.status,
    });
  });

  router.get('/flows/:id/versions', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '编排不存在');
      return;
    }
    const items = flow.versions.map((v) => v.meta);
    res.json(paginateItems(items, req));
  });

  router.get('/flows/:id/versions/diff', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '编排不存在');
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
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '指定的对比版本不存在');
      return;
    }
    res.json(computeFlowDiff(flow.flowId, fromRes.label, toRes.label, fromRes.dsl, toRes.dsl));
  });

  router.get('/flows/:id/versions/:version', (req, res) => {
    const flow = store.flows.find((f) => f.flowId === req.params.id);
    if (!flow) {
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '编排不存在');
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
      sendApiError(res, 404, 'COMMON_NOT_FOUND', `版本 v${key} 不存在`);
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
      sendApiError(res, 404, 'COMMON_NOT_FOUND', '编排不存在');
      return;
    }
    const targetVersion = Number(req.body?.targetVersion);
    const mode = req.body?.mode as 'runtime_only' | 'restore_draft' | 'both' | undefined;
    const target = flow.versions.find((v) => v.meta.version === targetVersion);
    if (!target) {
      sendApiError(res, 404, 'COMMON_NOT_FOUND', `版本 v${targetVersion} 不存在`);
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
    setFlowETag(res, flow.rowVersion);
    res.json(toFlowDetail(flow));
  });

  return router;
}
