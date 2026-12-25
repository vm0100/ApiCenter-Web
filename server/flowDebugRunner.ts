import crypto from 'node:crypto';
import vm from 'node:vm';
import type {
  ConditionRule,
  DataSchemaNode,
  ExecutionDetailDto,
  ExecutionNodeRecordDto,
  FlowDefinition,
  FlowNode,
  ParamMappingSpec,
  ScriptImportRef,
} from '../src/app/shared/types/apicenter.ts';
import {
  getVarDeclareSchema,
} from '../src/app/shared/lib/flowUtils.ts';
import { newId, type ApiCenterStore, type StoredFlowRecord } from './store.ts';

export interface DebugExecuteInput {
  path?: Record<string, unknown>;
  query?: Record<string, unknown>;
  header?: Record<string, string>;
  body?: unknown;
  rawBody?: string;
  scheduledTime?: string;
  staticInput?: Record<string, unknown>;
}

interface ExecContext {
  request?: Record<string, unknown>;
  trigger?: Record<string, unknown>;
  vars: Record<string, unknown>;
  steps: Record<string, unknown>;
  global: Record<string, unknown>;
  env: Record<string, unknown>;
  locals: Record<string, unknown>;
}

function mergeEntry(
  prevEntry: unknown,
  entry: { output?: unknown; error?: unknown },
): { output?: unknown; error?: unknown } {
  return prevEntry && typeof prevEntry === 'object' && !Array.isArray(prevEntry)
    ? { ...(prevEntry as Record<string, unknown>), ...entry }
    : entry;
}

class FlowExecutionError extends Error {
  code: string;
  httpStatus?: number;
  nodeId?: string;
  details?: unknown;

  constructor(code: string, message: string, opts?: { httpStatus?: number; nodeId?: string; details?: unknown }) {
    super(message);
    this.code = code;
    this.httpStatus = opts?.httpStatus;
    this.nodeId = opts?.nodeId;
    this.details = opts?.details;
  }
}

class EarlyReturnSignal {
  response: { statusCode: number; headers: Record<string, string>; body: unknown } | null;
  summary: Record<string, unknown>;

  constructor(
    response: { statusCode: number; headers: Record<string, string>; body: unknown } | null,
    summary: Record<string, unknown>,
  ) {
    this.response = response;
    this.summary = summary;
  }
}

class LoopBreakSignal {}

function getByPath(root: unknown, dotPath: string): unknown {
  if (!dotPath) return undefined;
  const parts = dotPath
    .replace(/\[(['"]?)([^'"[\]]+)\1\]/g, '.$2')
    .split('.')
    .filter(Boolean);
  let cur: unknown = root;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function setByPath(target: Record<string, unknown>, dotPath: string, value: unknown): void {
  const parts = dotPath
    .replace(/\[(['"]?)([^'"[\]]+)\1\]/g, '.$2')
    .split('.')
    .filter(Boolean);
  if (parts.length === 0) return;
  let cur: Record<string, unknown> = target;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i];
    const next = cur[key];
    if (!next || typeof next !== 'object' || Array.isArray(next)) {
      cur[key] = {};
    }
    cur = cur[key] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = value;
}

function resolveVariablePath(ctx: ExecContext, rawPath: string): unknown {
  const trimmed = rawPath.trim();
  if (!trimmed) return undefined;
  const firstSeg = trimmed.split(/[.[]/, 1)[0];
  if (firstSeg in ctx.locals) {
    if (trimmed === firstSeg) return ctx.locals[firstSeg];
    return getByPath(ctx.locals, trimmed);
  }
  if (trimmed === 'request' || trimmed.startsWith('request.')) {
    return trimmed === 'request' ? ctx.request : getByPath(ctx.request, trimmed.slice('request.'.length));
  }
  if (trimmed === 'trigger' || trimmed.startsWith('trigger.')) {
    return trimmed === 'trigger' ? ctx.trigger : getByPath(ctx.trigger, trimmed.slice('trigger.'.length));
  }
  if (trimmed === 'vars' || trimmed.startsWith('vars.')) {
    return trimmed === 'vars' ? ctx.vars : getByPath(ctx.vars, trimmed.slice('vars.'.length));
  }
  if (trimmed === 'steps' || trimmed.startsWith('steps.') || trimmed.startsWith('steps[')) {
    return trimmed === 'steps' ? ctx.steps : getByPath(ctx.steps, trimmed.slice('steps'.length));
  }
  if (trimmed === 'global' || trimmed.startsWith('global.')) {
    return trimmed === 'global' ? ctx.global : getByPath(ctx.global, trimmed.slice('global.'.length));
  }
  if (trimmed === 'env' || trimmed.startsWith('env.')) {
    return trimmed === 'env' ? ctx.env : getByPath(ctx.env, trimmed.slice('env.'.length));
  }
  return getByPath(ctx.vars, trimmed);
}

function collectExpressionDepSources(
  imports: ScriptImportRef[] | undefined,
  store: ApiCenterStore,
): { sources: Record<string, string>; preloads: Array<{ varName: string; depId: string }> } {
  const sources: Record<string, string> = Object.create(null);
  const preloads: Array<{ varName: string; depId: string }> = [];
  if (!imports || imports.length === 0) return { sources, preloads };

  const visited = new Set<string>();
  const visitDeps = (deps: Array<{ type: 'script_module' | 'js_package'; ref: string; alias?: string }>) => {
    for (const dep of deps) {
      if (dep.type === 'script_module') {
        const mod = store.scriptModules.find((m) => m.moduleCode === dep.ref);
        if (!mod) continue;
        sources[mod.moduleCode] = mod.code ?? 'module.exports = {};';
        if (!visited.has(mod.moduleCode)) {
          visited.add(mod.moduleCode);
          visitDeps(mod.deps);
        }
      } else {
        const pkg = store.jsPackages.find((p) => p.packageName === dep.ref && p.enabled);
        if (!pkg) continue;
        const code = pkg.bundleCode ?? 'module.exports = {};';
        sources[pkg.packageName] = code;
        sources[pkg.defaultAlias] = code;
        if (dep.alias) sources[dep.alias] = code;
      }
    }
  };

  for (const imp of imports) {
    if (imp.type === 'script_module') {
      const mod = store.scriptModules.find((m) => m.moduleCode === imp.moduleCode);
      if (!mod) continue;
      sources[mod.moduleCode] = mod.code ?? 'module.exports = {};';
      if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(mod.moduleCode)) {
        preloads.push({ varName: mod.moduleCode, depId: mod.moduleCode });
      }
      if (!visited.has(mod.moduleCode)) {
        visited.add(mod.moduleCode);
        visitDeps(mod.deps);
      }
    } else {
      const pkg = store.jsPackages.find((p) => p.packageName === imp.packageName && p.enabled);
      if (!pkg) continue;
      const code = pkg.bundleCode ?? 'module.exports = {};';
      sources[pkg.packageName] = code;
      sources[pkg.defaultAlias] = code;
      if (imp.alias) sources[imp.alias] = code;
      const varName = imp.alias || pkg.defaultAlias;
      if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(varName)) {
        preloads.push({ varName, depId: pkg.packageName });
      }
    }
  }

  return { sources, preloads };
}

function runScriptExpression(
  expression: string,
  ctx: ExecContext,
  store: ApiCenterStore,
  imports?: ScriptImportRef[],
): unknown {
  const { sources, preloads } = collectExpressionDepSources(imports, store);
  const ctxPayload = {
    request: ctx.request ?? null,
    trigger: ctx.trigger ?? null,
    vars: ctx.vars,
    steps: ctx.steps,
    global: ctx.global,
    env: ctx.env,
    locals: ctx.locals,
  };
  const localBindings = Object.keys(ctx.locals)
    .filter((k) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k))
    .map((k) => `const ${k} = __ctx.locals[${JSON.stringify(k)}];`)
    .join('\n');
  const depBindings = preloads
    .map((p) => `const ${p.varName} = require(${JSON.stringify(p.depId)});`)
    .join('\n');

  const trimmed = expression.trim();
  const hasExplicitReturn = /\breturn\b/.test(trimmed) || trimmed.includes('\n') || trimmed.includes(';');
  const bodyCode = hasExplicitReturn ? expression : `return (${expression});`;

  const wrapped = `
    "use strict";
    const __ctx = JSON.parse(${JSON.stringify(JSON.stringify(ctxPayload))});
    const __depSources = JSON.parse(${JSON.stringify(JSON.stringify(sources))});
    const __depCache = Object.create(null);
    function require(id) {
      if (Object.prototype.hasOwnProperty.call(__depCache, id)) return __depCache[id];
      if (!Object.prototype.hasOwnProperty.call(__depSources, id)) {
        throw new Error('未引入脚本依赖 "' + id + '"');
      }
      const depMod = { exports: {} };
      const loader = new Function('module', 'exports', 'require', __depSources[id]);
      loader(depMod, depMod.exports, require);
      __depCache[id] = depMod.exports;
      return depMod.exports;
    }
    const request = __ctx.request;
    const trigger = __ctx.trigger;
    const vars = __ctx.vars;
    const steps = __ctx.steps;
    const global = __ctx.global;
    const env = __ctx.env;
    const fn = {
      nowIso: () => new Date().toISOString(),
      nowUnixMs: () => Date.now(),
      nowUnixSec: () => Math.floor(Date.now() / 1000),
    };
    ${localBindings}
    ${depBindings}
    const __res = (function() {
      ${bodyCode}
    })();
    JSON.stringify(__res === undefined ? null : __res);
  `;

  const sandbox = vm.createContext(Object.create(null));
  const jsonOutput = vm.runInContext(wrapped, sandbox, { timeout: 1000 }) as string;
  return jsonOutput ? JSON.parse(jsonOutput) : null;
}

function evalParamSpec(
  spec: ParamMappingSpec | undefined | null,
  ctx: ExecContext,
  store: ApiCenterStore,
): unknown {
  if (!spec) return null;
  switch (spec.sourceType) {
    case 'const':
      return structuredClone(spec.value ?? null);
    case 'select':
      return resolveVariablePath(ctx, spec.path);
    case 'template':
      return (spec.template ?? '').replace(/\{\{([^}]+)\}\}/g, (_full, expr) => {
        const val = resolveVariablePath(ctx, String(expr));
        if (val === undefined || val === null) return '';
        return typeof val === 'object' ? JSON.stringify(val) : String(val);
      });
    case 'script':
      return runScriptExpression(spec.expression, ctx, store, spec.imports);
    case 'object': {
      const out: Record<string, unknown> = {};
      for (const [k, childSpec] of Object.entries(spec.properties ?? {})) {
        out[k] = evalParamSpec(childSpec, ctx, store);
      }
      return out;
    }
    case 'array': {
      const rawArr = evalParamSpec(spec.source, ctx, store);
      const list = Array.isArray(rawArr) ? rawArr : [];
      const itemAlias = spec.itemAlias || 'item';
      const indexAlias = spec.indexAlias || 'index';
      return list.map((item, idx) => {
        const childCtx: ExecContext = {
          ...ctx,
          locals: { ...ctx.locals, [itemAlias]: item, [indexAlias]: idx },
        };
        return evalParamSpec(spec.itemMapping, childCtx, store);
      });
    }
    default:
      return null;
  }
}

function evalConditionRule(rule: ConditionRule, ctx: ExecContext, store: ApiCenterStore): boolean {
  const left = evalParamSpec(rule.left, ctx, store);
  const right = rule.right ? evalParamSpec(rule.right, ctx, store) : undefined;
  switch (rule.operator) {
    case 'eq':
      return left === right;
    case 'ne':
      return left !== right;
    case 'gt':
      return Number(left) > Number(right);
    case 'gte':
      return Number(left) >= Number(right);
    case 'lt':
      return Number(left) < Number(right);
    case 'lte':
      return Number(left) <= Number(right);
    case 'contains':
      return Array.isArray(left) ? left.includes(right) : String(left ?? '').includes(String(right ?? ''));
    case 'starts_with':
      return String(left ?? '').startsWith(String(right ?? ''));
    case 'ends_with':
      return String(left ?? '').endsWith(String(right ?? ''));
    case 'in':
      return Array.isArray(right) ? right.includes(left) : false;
    case 'is_empty':
      return (
        left === undefined ||
        left === null ||
        left === '' ||
        (Array.isArray(left) && left.length === 0) ||
        (typeof left === 'object' && Object.keys(left as object).length === 0)
      );
    case 'is_not_empty':
      return !(
        left === undefined ||
        left === null ||
        left === '' ||
        (Array.isArray(left) && left.length === 0) ||
        (typeof left === 'object' && Object.keys(left as object).length === 0)
      );
    default:
      return false;
  }
}

function defaultValueForSchema(schema: DataSchemaNode | undefined): unknown {
  if (!schema) return null;
  if (schema.default !== undefined) return structuredClone(schema.default);
  if (schema.type === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, prop] of Object.entries(schema.properties ?? {})) {
      out[k] = defaultValueForSchema(prop);
    }
    return out;
  }
  if (schema.type === 'array') return [];
  return undefined;
}

export async function executeFlowDebug(
  store: ApiCenterStore,
  flow: StoredFlowRecord,
  dslInput: FlowDefinition | undefined,
  debugInput: DebugExecuteInput,
): Promise<ExecutionDetailDto> {
  const dsl = structuredClone(dslInput ?? flow.draftDsl);
  const startedAtDate = new Date();
  const executionId = newId('exec');
  const traceId = `tr_${crypto.randomBytes(12).toString('hex')}`;

  const globalMap: Record<string, unknown> = {};
  for (const v of store.variables) {
    globalMap[v.varKey] = v.rawValue;
  }

  const ctx: ExecContext = {
    vars: {},
    steps: {},
    global: globalMap,
    env: {},
    locals: {},
  };

  let entryInput: Record<string, unknown>;
  const nodes: ExecutionNodeRecordDto[] = [];
  let seqNo = 1;
  let finalResponse: ExecutionDetailDto['response'] = null;
  let status: ExecutionDetailDto['status'] = 'succeeded';
  let errorSummary: ExecutionDetailDto['errorSummary'] = null;

  if (dsl.trigger.type === 'api_trigger') {
    const pathParams = debugInput.path ?? {};
    const queryParams = debugInput.query ?? {};
    const headerParams = debugInput.header ?? {};
    const rawPath = dsl.trigger.config.path.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (full, key) => {
      const val = pathParams[key];
      return val !== undefined && val !== null && val !== '' ? encodeURIComponent(String(val)) : full;
    });
    const rawQuery = Object.entries(queryParams)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&');

    ctx.request = {
      method: dsl.trigger.config.method,
      rawPath,
      rawQuery,
      clientIp: '127.0.0.1',
      traceId,
      path: pathParams,
      query: queryParams,
      header: headerParams,
      body: debugInput.body ?? null,
      rawBody:
        debugInput.rawBody ??
        (debugInput.body !== undefined ? JSON.stringify(debugInput.body) : ''),
      auth: {
        authenticated: true,
        authType: dsl.trigger.config.auth.type,
        keyName: 'debug-workbench',
        subject: 'debug-user',
        scopes: dsl.trigger.config.auth.requiredScopes ?? [],
        claims: {},
      },
    };
    entryInput = {
      method: dsl.trigger.config.method,
      rawPath,
      ...(rawQuery ? { rawQuery } : {}),
      path: pathParams,
      query: queryParams,
      header: headerParams,
      ...(debugInput.body !== undefined ? { body: debugInput.body } : {}),
      ...(debugInput.rawBody !== undefined ? { rawBody: debugInput.rawBody } : {}),
    };

    const triggerOutput = {
      authenticated: true,
      path: pathParams,
      query: queryParams,
      header: headerParams,
      ...(debugInput.body !== undefined ? { body: debugInput.body } : {}),
    };
    ctx.steps[dsl.trigger.id] = mergeEntry(ctx.steps[dsl.trigger.id], { output: triggerOutput });
    nodes.push({
      seqNo: seqNo++,
      parentSeqNo: null,
      nodeId: dsl.trigger.id,
      nodeType: dsl.trigger.type,
      nodeName: dsl.trigger.name,
      scopePath: 'root',
      iterationIndex: null,
      attempt: 1,
      status: 'succeeded',
      startedAt: startedAtDate.toISOString(),
      durationMs: 2,
      truncated: false,
      input: entryInput,
      output: triggerOutput,
      meta: { method: dsl.trigger.config.method, path: dsl.trigger.config.path },
      logs: [{ level: 'info', message: `调试入口接收 ${dsl.trigger.config.method} ${rawPath}`, timestamp: startedAtDate.toISOString() }],
      error: null,
    });
  } else {
    const scheduledTime = debugInput.scheduledTime || startedAtDate.toISOString();
    const fireTime = startedAtDate.toISOString();
    const staticInput = debugInput.staticInput ?? dsl.trigger.config.staticInput ?? {};
    ctx.trigger = {
      scheduledTime,
      fireTime,
      triggerSource: 'debug',
      input: staticInput,
    };
    entryInput = {
      triggerSource: 'debug',
      scheduledTime,
      staticInput,
    };
    ctx.steps[dsl.trigger.id] = mergeEntry(ctx.steps[dsl.trigger.id], { output: ctx.trigger });
    nodes.push({
      seqNo: seqNo++,
      parentSeqNo: null,
      nodeId: dsl.trigger.id,
      nodeType: dsl.trigger.type,
      nodeName: dsl.trigger.name,
      scopePath: 'root',
      iterationIndex: null,
      attempt: 1,
      status: 'succeeded',
      startedAt: fireTime,
      durationMs: 2,
      truncated: false,
      input: entryInput,
      output: ctx.trigger,
      meta: { cronExpression: dsl.trigger.config.cronExpression, timeZone: dsl.trigger.config.timeZone },
      logs: [{ level: 'info', message: '在线调试触发 Cron 编排', timestamp: fireTime }],
      error: null,
    });
  }

  const runNodeList = async (
    list: FlowNode[],
    parentScope: string,
    parentSeq: number | null,
    iterationIndex: number | null = null,
  ): Promise<void> => {
    for (const node of list) {
      const scopePath = `${parentScope}/${node.id}`;
      const mySeq = seqNo++;
      const nodeStartMs = Date.now();
      const nodeStartedAt = new Date(nodeStartMs).toISOString();

      let nodeInput: unknown = {};
      let nodeOutput: unknown = null;

      try {
        switch (node.type) {
          case 'var_declare': {
            const schema = getVarDeclareSchema(node);
            const declared = (defaultValueForSchema(schema) as Record<string, unknown>) ?? {};
            for (const [k, val] of Object.entries(declared)) {
              ctx.vars[k] = val;
            }
            nodeInput = { properties: Object.keys(schema.properties ?? {}) };
            nodeOutput = declared;
            break;
          }
          case 'var_assign': {
            const applied: Record<string, unknown> = {};
            for (const item of node.config.assignments) {
              const val = evalParamSpec(item.value, ctx, store);
              setByPath(ctx.vars, item.targetPath, val);
              applied[item.targetPath] = val;
            }
            nodeInput = { targets: node.config.assignments.map((a) => a.targetPath) };
            nodeOutput = applied;
            break;
          }
          case 'list_op': {
            const srcRaw = evalParamSpec(node.config.source, ctx, store);
            const list = Array.isArray(srcRaw) ? srcRaw : [];
            const itemAlias = node.config.itemAlias || 'item';
            const indexAlias = node.config.indexAlias || 'index';
            nodeInput = { count: list.length, operation: node.config.operation };
            switch (node.config.operation) {
              case 'filter':
                nodeOutput = list.filter((it, idx) =>
                  Boolean(
                    runScriptExpression(
                      node.config.predicateExpr || 'true',
                      { ...ctx, locals: { ...ctx.locals, [itemAlias]: it, [indexAlias]: idx } },
                      store,
                    ),
                  ),
                );
                break;
              case 'map':
                nodeOutput = list.map((it, idx) =>
                  evalParamSpec(
                    node.config.mapSpec,
                    { ...ctx, locals: { ...ctx.locals, [itemAlias]: it, [indexAlias]: idx } },
                    store,
                  ),
                );
                break;
              case 'distinct':
                nodeOutput = Array.from(new Set(list.map((i) => JSON.stringify(i)))).map((s) => JSON.parse(s));
                break;
              case 'concat': {
                const second = evalParamSpec(node.config.secondSource, ctx, store);
                nodeOutput = [...list, ...(Array.isArray(second) ? second : [])];
                break;
              }
              case 'slice':
                nodeOutput = list.slice(node.config.start ?? 0, node.config.end);
                break;
              case 'first':
                nodeOutput = list[0] ?? null;
                break;
              case 'last':
                nodeOutput = list[list.length - 1] ?? null;
                break;
              case 'count':
                nodeOutput = list.length;
                break;
              case 'sort': {
                const copy = [...list];
                const field = node.config.sortField;
                const dir = node.config.sortOrder === 'desc' ? -1 : 1;
                copy.sort((a, b) => {
                  const va = field && typeof a === 'object' && a ? (a as Record<string, unknown>)[field] : a;
                  const vb = field && typeof b === 'object' && b ? (b as Record<string, unknown>)[field] : b;
                  return String(va ?? '').localeCompare(String(vb ?? '')) * dir;
                });
                nodeOutput = copy;
                break;
              }
            }
            break;
          }
          case 'condition': {
            let matched = node.config.branches.find((b) => {
              if (b.isDefault) return false;
              if (b.mode === 'expr') {
                return Boolean(runScriptExpression(b.expr || 'false', ctx, store));
              }
              const rules = b.rules ?? [];
              if (rules.length === 0) return false;
              return b.logic === 'or'
                ? rules.some((r) => evalConditionRule(r, ctx, store))
                : rules.every((r) => evalConditionRule(r, ctx, store));
            });
            if (!matched) {
              matched = node.config.branches.find((b) => b.isDefault);
            }
            nodeInput = { branches: node.config.branches.map((b) => b.label) };
            nodeOutput = matched
              ? { matchedBranchId: matched.id, matchedLabel: matched.label }
              : { matchedBranchId: null, matchedLabel: null };
            ctx.steps[node.id] = mergeEntry(ctx.steps[node.id], { output: nodeOutput });
            nodes.push({
              seqNo: mySeq,
              parentSeqNo: parentSeq,
              nodeId: node.id,
              nodeType: node.type,
              nodeName: node.name,
              scopePath: parentScope,
              iterationIndex,
              attempt: 1,
              status: 'succeeded',
              startedAt: nodeStartedAt,
              durationMs: Math.max(1, Date.now() - nodeStartMs),
              truncated: false,
              input: nodeInput,
              output: nodeOutput,
              meta: { nodeType: node.type, ...(matched ? { matchedBranchId: matched.id } : {}) },
              logs: matched ? [{ level: 'info', message: `命中分支「${matched.label}」`, timestamp: nodeStartedAt }] : [],
              error: null,
            });
            if (matched) {
              await runNodeList(matched.steps, `${scopePath}[${matched.id}]`, mySeq, iterationIndex);
            }
            continue;
          }
          case 'foreach': {
            const rawArr = evalParamSpec(node.config.source, ctx, store);
            const items = Array.isArray(rawArr) ? rawArr : [];
            const capped = items.slice(0, Math.max(1, node.config.maxIterations || 100));
            const itemAlias = node.config.itemAlias || 'item';
            const indexAlias = node.config.indexAlias || 'index';
            nodeInput = { totalCount: items.length };
            nodeOutput = { totalCount: items.length, completedCount: capped.length };
            ctx.steps[node.id] = mergeEntry(ctx.steps[node.id], { output: nodeOutput });
            nodes.push({
              seqNo: mySeq,
              parentSeqNo: parentSeq,
              nodeId: node.id,
              nodeType: node.type,
              nodeName: node.name,
              scopePath: parentScope,
              iterationIndex,
              attempt: 1,
              status: 'succeeded',
              startedAt: nodeStartedAt,
              durationMs: Math.max(1, Date.now() - nodeStartMs),
              truncated: false,
              input: nodeInput,
              output: nodeOutput,
              meta: { nodeType: node.type },
              logs: [],
              error: null,
            });
            for (let idx = 0; idx < capped.length; idx += 1) {
              const prevLocals = ctx.locals;
              ctx.locals = { ...prevLocals, [itemAlias]: capped[idx], [indexAlias]: idx };
              let broken = false;
              try {
                await runNodeList(node.config.steps, `${scopePath}[${idx}]`, mySeq, idx);
              } catch (err) {
                if (err instanceof LoopBreakSignal) {
                  broken = true;
                } else {
                  throw err;
                }
              } finally {
                ctx.locals = prevLocals;
              }
              if (broken) break;
            }
            continue;
          }
          case 'while': {
            const logic = node.config.logic ?? 'and';
            const rules = node.config.rules ?? [];
            const maxIterations = node.config.maxIterations ?? 100;
            if (!Number.isInteger(maxIterations) || maxIterations < 1 || maxIterations > 1000) {
              throw new FlowExecutionError(
                'FLOW_DSL_INVALID',
                'while 的 maxIterations 必须为 1~1000 之间的整数。',
                { nodeId: node.id },
              );
            }
            let iterations = 0;
            while (true) {
              const matched =
                rules.length === 0
                  ? false
                  : logic === 'or'
                    ? rules.some((r) => evalConditionRule(r, ctx, store))
                    : rules.every((r) => evalConditionRule(r, ctx, store));
              if (!matched) break;
              if (iterations >= maxIterations) {
                throw new FlowExecutionError(
                  'FLOW_LOOP_LIMIT_EXCEEDED',
                  `while 循环执行次数超过上限 (${maxIterations})。`,
                  { nodeId: node.id },
                );
              }
              const iterIndex = iterations;
              iterations += 1;
              let broken = false;
              try {
                await runNodeList(node.config.steps, `${scopePath}[${iterIndex}]`, mySeq, iterIndex);
              } catch (err) {
                if (err instanceof LoopBreakSignal) {
                  broken = true;
                } else {
                  throw err;
                }
              }
              if (broken) break;
            }
            nodeInput = { logic, maxIterations };
            nodeOutput = { iterations };
            ctx.steps[node.id] = mergeEntry(ctx.steps[node.id], { output: nodeOutput });
            nodes.push({
              seqNo: mySeq,
              parentSeqNo: parentSeq,
              nodeId: node.id,
              nodeType: node.type,
              nodeName: node.name,
              scopePath: parentScope,
              iterationIndex,
              attempt: 1,
              status: 'succeeded',
              startedAt: nodeStartedAt,
              durationMs: Math.max(1, Date.now() - nodeStartMs),
              truncated: false,
              input: nodeInput,
              output: nodeOutput,
              meta: { nodeType: node.type, iterations },
              logs: [],
              error: null,
            });
            continue;
          }
          case 'loop_break': {
            nodeOutput = { broken: true };
            ctx.steps[node.id] = mergeEntry(ctx.steps[node.id], { output: nodeOutput });
            nodes.push({
              seqNo: mySeq,
              parentSeqNo: parentSeq,
              nodeId: node.id,
              nodeType: node.type,
              nodeName: node.name,
              scopePath: parentScope,
              iterationIndex,
              attempt: 1,
              status: 'succeeded',
              startedAt: nodeStartedAt,
              durationMs: Math.max(1, Date.now() - nodeStartMs),
              truncated: false,
              input: null,
              output: nodeOutput,
              meta: { nodeType: node.type },
              logs: [],
              error: null,
            });
            throw new LoopBreakSignal();
          }
          case 'parallel': {
            nodeInput = { branches: node.config.branches.map((b) => b.name) };
            nodeOutput = { branchCount: node.config.branches.length };
            ctx.steps[node.id] = mergeEntry(ctx.steps[node.id], { output: nodeOutput });
            nodes.push({
              seqNo: mySeq,
              parentSeqNo: parentSeq,
              nodeId: node.id,
              nodeType: node.type,
              nodeName: node.name,
              scopePath: parentScope,
              iterationIndex,
              attempt: 1,
              status: 'succeeded',
              startedAt: nodeStartedAt,
              durationMs: 1,
              truncated: false,
              input: nodeInput,
              output: nodeOutput,
              meta: { nodeType: node.type },
              logs: [],
              error: null,
            });
            for (const b of node.config.branches) {
              await runNodeList(b.steps, `${scopePath}[${b.id}]`, mySeq, iterationIndex);
            }
            continue;
          }
          case 'try_catch': {
            nodeInput = {};
            nodeOutput = { status: 'entered' };
            ctx.steps[node.id] = mergeEntry(ctx.steps[node.id], { output: nodeOutput });
            nodes.push({
              seqNo: mySeq,
              parentSeqNo: parentSeq,
              nodeId: node.id,
              nodeType: node.type,
              nodeName: node.name,
              scopePath: parentScope,
              iterationIndex,
              attempt: 1,
              status: 'succeeded',
              startedAt: nodeStartedAt,
              durationMs: 1,
              truncated: false,
              input: nodeInput,
              output: nodeOutput,
              meta: { nodeType: node.type },
              logs: [],
              error: null,
            });
            try {
              await runNodeList(node.config.trySteps, `${scopePath}[try]`, mySeq, iterationIndex);
            } catch (err) {
              if (err instanceof EarlyReturnSignal || err instanceof LoopBreakSignal) throw err;
              const fErr =
                err instanceof FlowExecutionError
                  ? err
                  : new FlowExecutionError('FLOW_STEP_ERROR', err instanceof Error ? err.message : String(err));
              const prevError = ctx.locals.error;
              ctx.locals.error = {
                code: fErr.code,
                message: fErr.message,
                nodeId: fErr.nodeId ?? '',
                nodeName: '',
                scopePath,
                httpStatus: fErr.httpStatus ?? 500,
                details: fErr.details ?? null,
              };
              try {
                await runNodeList(node.config.catchSteps, `${scopePath}[catch]`, mySeq, iterationIndex);
              } finally {
                if (prevError === undefined) {
                  delete ctx.locals.error;
                } else {
                  ctx.locals.error = prevError;
                }
              }
            }
            continue;
          }
          case 'throw_error': {
            const msgVal = evalParamSpec(node.config.message, ctx, store);
            const detailsVal = node.config.details ? evalParamSpec(node.config.details, ctx, store) : undefined;
            nodeInput = { errorCode: node.config.errorCode, httpStatusCode: node.config.httpStatusCode, message: msgVal };
            throw new FlowExecutionError(node.config.errorCode || 'CUSTOM_ERROR', String(msgVal ?? '自定义异常'), {
              httpStatus: node.config.httpStatusCode,
              nodeId: node.id,
              details: detailsVal,
            });
          }
          case 'early_return': {
            const bodyVal = node.config.body ? evalParamSpec(node.config.body, ctx, store) : null;
            const statusVal = Number(evalParamSpec(node.config.statusCode, ctx, store) ?? 200) || 200;
            const headersVal: Record<string, string> = {};
            for (const [k, v] of Object.entries(node.config.headers ?? {})) {
              headersVal[k] = String(evalParamSpec(v, ctx, store) ?? '');
            }
            nodeInput = { statusCode: statusVal };
            nodeOutput = { statusCode: statusVal, body: bodyVal };
            ctx.steps[node.id] = mergeEntry(ctx.steps[node.id], { output: nodeOutput });
            nodes.push({
              seqNo: mySeq,
              parentSeqNo: parentSeq,
              nodeId: node.id,
              nodeType: node.type,
              nodeName: node.name,
              scopePath: parentScope,
              iterationIndex,
              attempt: 1,
              status: 'succeeded',
              startedAt: nodeStartedAt,
              durationMs: 2,
              truncated: false,
              input: nodeInput,
              output: nodeOutput,
              meta: { nodeType: node.type },
              logs: [{ level: 'info', message: '触发提前返回', timestamp: nodeStartedAt }],
              error: null,
            });
            throw new EarlyReturnSignal(
              dsl.trigger.type === 'api_trigger'
                ? { statusCode: statusVal, headers: headersVal, body: bodyVal }
                : null,
              { earlyReturn: true, statusCode: statusVal },
            );
          }
          case 'connector_invoke': {
            const paramsOut: Record<string, unknown> = {};
            if (node.config.mode === 'inline_sql') {
              for (const [k, v] of Object.entries(node.config.inputs.params ?? {})) {
                paramsOut[k] = evalParamSpec(v, ctx, store);
              }
              nodeInput = paramsOut;
              nodeOutput = {
                rows: [
                  {
                    orderNo: 'ORD-20261209-001',
                    userId: paramsOut.userId ?? 'U10086',
                    amount: 899.5,
                    status: 'PAID',
                  },
                  {
                    orderNo: 'ORD-20261209-002',
                    userId: paramsOut.userId ?? 'U10086',
                    amount: 950.0,
                    status: 'SHIPPED',
                  },
                ],
                totalAmount: 1849.5,
                rowCount: 2,
              };
            } else {
              const resolvedInputs: Record<string, unknown> = {};
              for (const bucket of ['path', 'query', 'header', 'params'] as const) {
                const map = node.config.inputs[bucket];
                if (!map) continue;
                const out: Record<string, unknown> = {};
                for (const [k, v] of Object.entries(map)) {
                  out[k] = evalParamSpec(v, ctx, store);
                }
                resolvedInputs[bucket] = out;
              }
              if (node.config.inputs.body) {
                resolvedInputs.body = evalParamSpec(node.config.inputs.body, ctx, store);
              }
              nodeInput = resolvedInputs;
              if (node.config.actionCode === 'db_insert' || node.config.actionCode === 'db_update') {
                const rowsInput = (node.config.inputs as Record<string, unknown>).rows;
                const rowsVal = Array.isArray(rowsInput)
                  ? rowsInput.map((item) => evalParamSpec(item as ParamMappingSpec, ctx, store))
                  : rowsInput
                    ? evalParamSpec(rowsInput as ParamMappingSpec, ctx, store)
                    : [];
                const affectedRows = Array.isArray(rowsVal) ? rowsVal.length : rowsVal ? 1 : 0;
                nodeOutput =
                  node.config.actionCode === 'db_insert'
                    ? {
                        affectedRows,
                        lastInsertId: affectedRows > 0 ? 1 : null,
                      }
                    : {
                        affectedRows,
                      };
              } else {
                nodeOutput = {
                  ok: true,
                  connectionCode: node.config.connectionCode,
                  actionCode: node.config.actionCode,
                  data: resolvedInputs,
                };
              }
            }
            break;
          }
          case 'db_transaction': {
            nodeInput = { connectionCode: node.config.connectionCode };
            nodeOutput = { committed: true };
            ctx.steps[node.id] = mergeEntry(ctx.steps[node.id], { output: nodeOutput });
            nodes.push({
              seqNo: mySeq,
              parentSeqNo: parentSeq,
              nodeId: node.id,
              nodeType: node.type,
              nodeName: node.name,
              scopePath: parentScope,
              iterationIndex,
              attempt: 1,
              status: 'succeeded',
              startedAt: nodeStartedAt,
              durationMs: 2,
              truncated: false,
              input: nodeInput,
              output: nodeOutput,
              meta: { connectionCode: node.config.connectionCode },
              logs: [],
              error: null,
            });
            await runNodeList(node.config.steps, `${scopePath}[tx]`, mySeq, iterationIndex);
            continue;
          }
          case 'redis_lock': {
            nodeInput = {
              connectionCode: node.config.connectionCode,
              conflictPolicy: node.config.conflictPolicy ?? 'fail_fast',
              lockTtlSeconds: node.config.lockTtlSeconds ?? 30,
            };
            nodeOutput = { acquired: true, released: true, lockKey: 'mock:lock', waitedMs: 0 };
            ctx.steps[node.id] = mergeEntry(ctx.steps[node.id], { output: nodeOutput });
            nodes.push({
              seqNo: mySeq,
              parentSeqNo: parentSeq,
              nodeId: node.id,
              nodeType: node.type,
              nodeName: node.name,
              scopePath: parentScope,
              iterationIndex,
              attempt: 1,
              status: 'succeeded',
              startedAt: nodeStartedAt,
              durationMs: 2,
              truncated: false,
              input: nodeInput,
              output: nodeOutput,
              meta: { connectionCode: node.config.connectionCode },
              logs: [],
              error: null,
            });
            await runNodeList(node.config.steps, `${scopePath}[lock]`, mySeq, iterationIndex);
            continue;
          }
          default:
            nodeOutput = { ok: true };
            break;
        }

        ctx.steps[node.id] = mergeEntry(ctx.steps[node.id], { output: nodeOutput });
        nodes.push({
          seqNo: mySeq,
          parentSeqNo: parentSeq,
          nodeId: node.id,
          nodeType: node.type,
          nodeName: node.name,
          scopePath: parentScope,
          iterationIndex,
          attempt: 1,
          status: 'succeeded',
          startedAt: nodeStartedAt,
          durationMs: Math.max(1, Date.now() - nodeStartMs),
          truncated: false,
          input: nodeInput,
          output: nodeOutput,
          meta: { nodeType: node.type },
          logs: [],
          error: null,
        });
      } catch (err) {
        if (err instanceof EarlyReturnSignal || err instanceof LoopBreakSignal) throw err;
        const fErr =
          err instanceof FlowExecutionError
            ? err
            : new FlowExecutionError('NODE_EXECUTION_FAILED', err instanceof Error ? err.message : String(err), {
                nodeId: node.id,
              });

        const errObj = {
          code: fErr.code,
          message: fErr.message,
          nodeId: node.id,
          ...(fErr.httpStatus ? { httpStatus: fErr.httpStatus } : {}),
          ...(fErr.details !== undefined ? { details: fErr.details } : {}),
        };

        if (node.errorPolicy?.mode === 'continue') {
          ctx.steps[node.id] = mergeEntry(ctx.steps[node.id], { output: null, error: errObj });
          nodes.push({
            seqNo: mySeq,
            parentSeqNo: parentSeq,
            nodeId: node.id,
            nodeType: node.type,
            nodeName: node.name,
            scopePath: parentScope,
            iterationIndex,
            attempt: 1,
            status: 'degraded',
            startedAt: nodeStartedAt,
            durationMs: Math.max(1, Date.now() - nodeStartMs),
            truncated: false,
            input: nodeInput,
            output: null,
            meta: { nodeType: node.type, degraded: true },
            logs: [{ level: 'warn', message: `节点容错继续: ${fErr.message}`, timestamp: nodeStartedAt }],
            error: errObj,
          });
          continue;
        }

        nodes.push({
          seqNo: mySeq,
          parentSeqNo: parentSeq,
          nodeId: node.id,
          nodeType: node.type,
          nodeName: node.name,
          scopePath: parentScope,
          iterationIndex,
          attempt: 1,
          status: 'failed',
          startedAt: nodeStartedAt,
          durationMs: Math.max(1, Date.now() - nodeStartMs),
          truncated: false,
          input: nodeInput,
          output: null,
          meta: { nodeType: node.type },
          logs: [{ level: 'error', message: fErr.message, timestamp: nodeStartedAt }],
          error: errObj,
        });
        throw fErr;
      }
    }
  };

  try {
    await runNodeList(dsl.steps, 'root', null);

    if (dsl.response && dsl.response.type === 'api_response') {
      const respNode = dsl.response;
      const respStart = Date.now();
      const statusVal = Number(evalParamSpec(respNode.config.statusCode, ctx, store) ?? 200) || 200;
      const headersVal: Record<string, string> = {
        'Content-Type': respNode.config.contentType || 'application/json',
      };
      for (const [k, v] of Object.entries(respNode.config.headers ?? {})) {
        headersVal[k] = String(evalParamSpec(v, ctx, store) ?? '');
      }
      const bodyVal =
        respNode.config.bodyMode === 'empty'
          ? null
          : evalParamSpec(respNode.config.body, ctx, store);
      finalResponse = { statusCode: statusVal, headers: headersVal, body: bodyVal };
      nodes.push({
        seqNo: seqNo++,
        parentSeqNo: null,
        nodeId: respNode.id,
        nodeType: respNode.type,
        nodeName: respNode.name,
        scopePath: 'root',
        iterationIndex: null,
        attempt: 1,
        status: 'succeeded',
        startedAt: new Date(respStart).toISOString(),
        durationMs: Math.max(1, Date.now() - respStart),
        truncated: false,
        input: { statusCode: statusVal, headers: headersVal, body: bodyVal },
        output: finalResponse,
        meta: { contentType: respNode.config.contentType },
        logs: [],
        error: null,
      });
    }
  } catch (err) {
    if (err instanceof EarlyReturnSignal) {
      finalResponse = err.response;
    } else {
      status = 'failed';
      const fErr =
        err instanceof FlowExecutionError
          ? err
          : new FlowExecutionError('FLOW_DEBUG_FAILED', err instanceof Error ? err.message : String(err));
      errorSummary = {
        code: fErr.code,
        message: fErr.message,
        ...(fErr.nodeId ? { nodeId: fErr.nodeId } : {}),
        ...(fErr.httpStatus ? { httpStatus: fErr.httpStatus } : {}),
        ...(fErr.details !== undefined ? { details: fErr.details } : {}),
      };
    }
  }

  const finishedAtDate = new Date();
  const durationMs = Math.max(1, finishedAtDate.getTime() - startedAtDate.getTime());

  return {
    executionId,
    traceId,
    flowId: flow.flowId,
    flowCode: flow.code,
    flowName: dsl.name || dsl.trigger.name || flow.name,
    flowVersion: flow.publishedVersion ?? flow.latestVersion,
    triggerType: dsl.trigger.type === 'cron_trigger' ? 'cron' : 'api',
    triggerSource: 'debug',
    status,
    startedAt: startedAtDate.toISOString(),
    finishedAt: finishedAtDate.toISOString(),
    durationMs,
    summary: {
      executedNodes: nodes.length,
      ...(finalResponse ? { statusCode: finalResponse.statusCode } : {}),
    },
    errorSummary,
    entryInput,
    response: finalResponse,
    flowDsl: dsl,
    nodes,
  };
}
