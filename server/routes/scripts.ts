import { Router } from 'express';
import {
  appendAudit,
  countScriptModuleReferences,
  executeScriptModuleInSandbox,
  newId,
  parseIfMatch,
  sha256Hex,
  type ApiCenterStore,
} from '../store.ts';
import { paginateItems, sendApiError } from './common.ts';

const DEFAULT_SCRIPT_MODULE_CODE = `function run(input) {\n  return { ok: true, input };\n}\n\nmodule.exports = { run };\n`;

export function createScriptsRouter(store: ApiCenterStore): Router {
  const router = Router();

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
    const code =
      typeof req.body?.code === 'string' && req.body.code.length > 0
        ? req.body.code
        : DEFAULT_SCRIPT_MODULE_CODE;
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
    const ifMatch = parseIfMatch(req.header('If-Match'));
    if (ifMatch.present && !ifMatch.valid) {
      sendApiError(res, 400, 'COMMON_VALIDATION_FAILED', '请求头 If-Match 格式非法');
      return;
    }
    if (ifMatch.rowVersion !== null && ifMatch.rowVersion !== mod.rowVersion) {
      sendApiError(res, 409, 'COMMON_CONCURRENCY_CONFLICT', '脚本模块已被修改，请刷新后重试');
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
      res.json({ succeeded: true, durationMs, output: result, logs: [], error: null });
    } catch (err) {
      sendApiError(
        res,
        400,
        'SCRIPT_EXECUTION_ERROR',
        err instanceof Error ? err.message : '脚本试跑失败',
      );
    }
  });

  router.post('/scripts/typings', (req, res) => {
    const mode = typeof req.body?.mode === 'string' ? req.body.mode : 'script_node';
    const imports = Array.isArray(req.body?.imports) ? req.body.imports : [];
    const files: Array<{ filePath: string; content: string }> = [];

    if (mode === 'expression') {
      files.push({
        filePath: 'ts:apicenter/crypto.d.ts',
        content: 'declare const crypto: Record<string, (...args: any[]) => any>;',
      });
    } else {
      files.push({
        filePath: 'ts:apicenter/ctx.d.ts',
        content: 'declare const ctx: { log: Console; http: (...args: any[]) => Promise<any>; cache: Record<string, any>; crypto: Record<string, any>; call: (...args: any[]) => Promise<any>; setVar: (path: string, val: any) => void };',
      });
    }
    files.push({
      filePath: 'ts:apicenter/fn.d.ts',
      content: 'declare const fn: Record<string, (...args: any[]) => any>;',
    });

    for (const item of imports) {
      if (item?.type === 'script_module' && typeof item.moduleCode === 'string') {
        const mod = store.scriptModules.find((m) => m.moduleCode === item.moduleCode);
        const content =
          mod?.dtsContent?.trim() || `declare const ${item.moduleCode}: Record<string, (...args: any[]) => any>;`;
        files.push({
          filePath: `ts:apicenter/modules/${item.moduleCode}.d.ts`,
          content,
        });
      } else if (item?.type === 'js_package' && typeof item.packageName === 'string') {
        const pkg = store.jsPackages.find((p) => p.packageName === item.packageName);
        const alias = (typeof item.alias === 'string' && item.alias) || pkg?.defaultAlias || item.packageName;
        const content = pkg?.dtsContent?.trim() || `declare const ${alias}: any;`;
        files.push({
          filePath: `ts:apicenter/packages/${alias}.d.ts`,
          content,
        });
      }
    }

    res.json({ files });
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

  return router;
}
