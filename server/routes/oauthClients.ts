import crypto from 'node:crypto';
import { Router } from 'express';
import {
  appendAudit,
  hashSecret,
  newId,
  parseIfMatch,
  type ApiCenterStore,
} from '../store.ts';
import { sendApiError } from './common.ts';

export function createOAuthClientsRouter(store: ApiCenterStore): Router {
  const router = Router();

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
    const ifMatch = parseIfMatch(req.header('If-Match'));
    if (ifMatch.present && !ifMatch.valid) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '请求头 If-Match 格式非法');
      return;
    }
    if (ifMatch.rowVersion !== null && ifMatch.rowVersion !== entry.dto.rowVersion) {
      sendApiError(res, 409, 'COMMON_CONCURRENCY_CONFLICT', '客户端状态已变化，请刷新重试');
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

  return router;
}
