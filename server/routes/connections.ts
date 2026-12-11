import { Router } from 'express';
import type {
  ConnectionActionDto,
  SecretFieldPatch,
} from '../../src/app/shared/types/apicenter.ts';
import {
  appendAudit,
  applySecretPatch,
  collectConnectionReferences,
  createBuiltinConnectionActions,
  newId,
  parseIfMatch,
  sha256Hex,
  toConnectionDto,
  validateOutboundUrl,
  type ApiCenterStore,
} from '../store.ts';
import { paginateItems, sendApiError } from './common.ts';

export function createConnectionsRouter(store: ApiCenterStore): Router {
  const router = Router();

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
        groupName:
          typeof req.body?.groupName === 'string' && req.body.groupName
            ? req.body.groupName
            : matchedType.defaultGroupName,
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

  return router;
}
