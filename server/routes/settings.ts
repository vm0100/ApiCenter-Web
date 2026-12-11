import { Router } from 'express';
import {
  appendAudit,
  hashSecret,
  type ApiCenterStore,
} from '../store.ts';
import { getEffectiveAdminSecretSource, paginateItems, sendApiError } from './common.ts';

export function createSettingsRouter(store: ApiCenterStore): Router {
  const router = Router();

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
