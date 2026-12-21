import { Router } from 'express';
import {
  appendAudit,
  newId,
  parseIfMatch,
  toGlobalVariableDto,
  type ApiCenterStore,
} from '../store.ts';
import { paginateItems, sendApiError } from './common.ts';

export function createVariablesRouter(store: ApiCenterStore): Router {
  const router = Router();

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

  router.put('/variables/:variableId', (req, res) => {
    const record = store.variables.find((v) => v.variableId === req.params.variableId);
    if (!record) {
      sendApiError(res, 404, 'VAR_NOT_FOUND', '全局变量不存在');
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
    if (ifMatch.rowVersion !== record.rowVersion) {
      sendApiError(res, 409, 'COMMON_CONCURRENCY_CONFLICT', `全局变量 '${record.varKey}' 已被其他操作更新`);
      return;
    }

    const before = toGlobalVariableDto(record);
    const nextValueType = (['string', 'number', 'boolean', 'json'].includes(req.body?.valueType)
      ? req.body.valueType
      : record.valueType) as 'string' | 'number' | 'boolean' | 'json';
    const nextIsSecret =
      typeof req.body?.isSecret === 'boolean' ? req.body.isSecret : record.isSecret;

    if (nextIsSecret) {
      const patch = req.body?.secretValue as { mode?: string; value?: unknown } | undefined;
      const mode = patch?.mode ?? 'keep';
      if (mode === 'set') {
        record.rawValue = patch?.value ?? null;
      } else if (mode === 'clear') {
        record.rawValue = null;
      } else if (mode !== 'keep') {
        sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', `非法的敏感变量更新模式：${mode}。`);
        return;
      }
    } else if (req.body && 'value' in req.body) {
      record.rawValue = req.body.value;
    }

    record.valueType = nextValueType;
    record.isSecret = nextIsSecret;
    if (typeof req.body?.groupName === 'string' && req.body.groupName.trim()) {
      record.groupName = req.body.groupName.trim();
    }
    if (req.body && 'description' in req.body) {
      record.description = typeof req.body.description === 'string' ? req.body.description : null;
    }
    record.rowVersion += 1;
    record.updatedAt = new Date().toISOString();

    appendAudit(store, {
      entityType: 'variable',
      entityId: record.variableId,
      entityCode: record.varKey,
      action: 'update',
      beforeSnapshot: before,
      detail: { valueType: record.valueType, isSecret: record.isSecret, rowVersion: record.rowVersion },
    });
    res.setHeader('ETag', `"v${record.rowVersion}"`);
    res.json(toGlobalVariableDto(record));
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

  return router;
}
