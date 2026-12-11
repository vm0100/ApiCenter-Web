import { Router } from 'express';
import {
  appendAudit,
  newId,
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
