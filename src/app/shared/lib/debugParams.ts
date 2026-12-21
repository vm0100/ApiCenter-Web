import type {
  ApiParamDef,
  ApiTriggerNode,
  CronTriggerNode,
  DataSchemaNode,
  DataSchemaType,
} from '../types/apicenter';

export interface DebugKvRow {
  id: string;
  name: string;
  value: string;
  dataType: ApiParamDef['dataType'];
  required: boolean;
  locked: boolean;
  secret?: boolean;
  description?: string;
}

export interface DebugFormFieldRow {
  id: string;
  name: string;
  value: string;
  dataType: DataSchemaType;
  required: boolean;
  locked: boolean;
  description?: string;
}

export type DebugBodyEditorMode = 'json' | 'form' | 'text';

export interface FlowDebugDraft {
  pathValues: Record<string, string>;
  queryRows: DebugKvRow[];
  headerRows: DebugKvRow[];
  bodyMode: DebugBodyEditorMode;
  bodyJsonText: string;
  bodyRawText: string;
  bodyFormRows: DebugFormFieldRow[];
  cronInputText: string;
  cronScheduledTime: string;
}

export interface FlowDebugPayload {
  path?: Record<string, string>;
  query?: Record<string, unknown>;
  header?: Record<string, string>;
  body?: unknown;
  rawBody?: string;
  scheduledTime?: string;
  staticInput?: Record<string, unknown>;
}

export interface DebugValidationResult {
  ok: boolean;
  payload?: FlowDebugPayload;
  pathErrors: Record<string, string>;
  queryErrors: Record<string, string>;
  headerErrors: Record<string, string>;
  bodyError?: string;
  cronError?: string;
}

let rowSeq = 1;
export function nextDebugRowId(prefix = 'dbg'): string {
  rowSeq += 1;
  return `${prefix}_${rowSeq}`;
}

export function formatValueForInput(val: unknown): string {
  if (val === undefined || val === null) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  return JSON.stringify(val);
}

export function buildSampleValueFromSchema(schema?: DataSchemaNode | null, depth = 0): unknown {
  if (!schema || depth > 8) return {};
  if (schema.default !== undefined) return structuredClone(schema.default);
  switch (schema.type) {
    case 'string':
      return '';
    case 'integer':
    case 'number':
      return 0;
    case 'boolean':
      return false;
    case 'array':
      return schema.items ? [buildSampleValueFromSchema(schema.items, depth + 1)] : [];
    case 'object': {
      const out: Record<string, unknown> = {};
      for (const [k, prop] of Object.entries(schema.properties ?? {})) {
        out[k] = buildSampleValueFromSchema(prop, depth + 1);
      }
      return out;
    }
    case 'any':
    default:
      return null;
  }
}

export function extractApiTriggerParamGroups(trigger: ApiTriggerNode): {
  pathParams: ApiParamDef[];
  queryParams: ApiParamDef[];
  headerParams: ApiParamDef[];
} {
  const pathFromTemplate = Array.from(
    trigger.config.path.matchAll(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g),
  ).map((m) => m[1]);

  const definedPathMap = new Map(
    trigger.config.parameters.filter((p) => p.in === 'path').map((p) => [p.name, p]),
  );

  const pathParams: ApiParamDef[] = [];
  const seenPath = new Set<string>();
  for (const name of pathFromTemplate) {
    seenPath.add(name);
    pathParams.push(
      definedPathMap.get(name) ?? {
        name,
        in: 'path',
        dataType: 'string',
        required: true,
        description: '',
      },
    );
  }
  for (const p of trigger.config.parameters) {
    if (p.in === 'path' && !seenPath.has(p.name)) {
      seenPath.add(p.name);
      pathParams.push(p);
    }
  }

  return {
    pathParams,
    queryParams: trigger.config.parameters.filter((p) => p.in === 'query'),
    headerParams: trigger.config.parameters.filter((p) => p.in === 'header'),
  };
}

export function resolveDefaultBodyMode(trigger: ApiTriggerNode): DebugBodyEditorMode {
  const mode = trigger.config.body.mode;
  if (mode === 'form-data' || mode === 'x-www-form-urlencoded') {
    return 'form';
  }
  if (mode === 'binary') {
    return 'text';
  }
  if (mode === 'raw') {
    const ct = (trigger.config.body.contentType ?? 'application/json').toLowerCase();
    return ct.includes('json') ? 'json' : 'text';
  }
  return 'json';
}

function asRecord(val: unknown): Record<string, unknown> | null {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return null;
  return val as Record<string, unknown>;
}

export function buildInitialDebugDraft(
  trigger: ApiTriggerNode | CronTriggerNode,
  initialEntryInput?: unknown,
): FlowDebugDraft {
  const entry = asRecord(initialEntryInput);

  if (trigger.type === 'cron_trigger') {
    const entryStatic = asRecord(entry?.staticInput);
    const defaultStatic =
      entryStatic ??
      trigger.config.staticInput ??
      asRecord(buildSampleValueFromSchema(trigger.config.staticInputSchema)) ??
      {};
    const scheduled =
      typeof entry?.scheduledTime === 'string' && entry.scheduledTime
        ? entry.scheduledTime
        : new Date().toISOString();

    return {
      pathValues: {},
      queryRows: [],
      headerRows: [],
      bodyMode: 'json',
      bodyJsonText: '{}',
      bodyRawText: '',
      bodyFormRows: [],
      cronInputText: JSON.stringify(defaultStatic, null, 2),
      cronScheduledTime: scheduled,
    };
  }

  const { pathParams, queryParams, headerParams } = extractApiTriggerParamGroups(trigger);
  const entryPath = asRecord(entry?.path);
  const entryQuery = asRecord(entry?.query);
  const entryHeader = asRecord(entry?.header) ?? asRecord(entry?.headers);

  const pathValues: Record<string, string> = {};
  for (const p of pathParams) {
    const initial = entryPath && entryPath[p.name] !== undefined ? entryPath[p.name] : p.defaultValue;
    pathValues[p.name] = formatValueForInput(initial);
  }

  const queryRows: DebugKvRow[] = [];
  const seenQuery = new Set<string>();
  for (const p of queryParams) {
    seenQuery.add(p.name);
    const initial = entryQuery && entryQuery[p.name] !== undefined ? entryQuery[p.name] : p.defaultValue;
    queryRows.push({
      id: nextDebugRowId('q'),
      name: p.name,
      value: formatValueForInput(initial),
      dataType: p.dataType,
      required: p.required,
      locked: true,
      secret: p.secret,
      description: p.description,
    });
  }
  if (entryQuery) {
    for (const [k, v] of Object.entries(entryQuery)) {
      if (seenQuery.has(k)) continue;
      queryRows.push({
        id: nextDebugRowId('q'),
        name: k,
        value: formatValueForInput(v),
        dataType: 'string',
        required: false,
        locked: false,
      });
    }
  }

  const headerRows: DebugKvRow[] = [];
  const seenHeader = new Set<string>();
  for (const p of headerParams) {
    seenHeader.add(p.name);
    const initial =
      entryHeader && entryHeader[p.name] !== undefined ? entryHeader[p.name] : p.defaultValue;
    headerRows.push({
      id: nextDebugRowId('h'),
      name: p.name,
      value: formatValueForInput(initial),
      dataType: p.dataType,
      required: p.required,
      locked: true,
      secret: p.secret,
      description: p.description,
    });
  }
  if (entryHeader) {
    for (const [k, v] of Object.entries(entryHeader)) {
      if (seenHeader.has(k)) continue;
      headerRows.push({
        id: nextDebugRowId('h'),
        name: k,
        value: formatValueForInput(v),
        dataType: 'string',
        required: false,
        locked: false,
      });
    }
  }

  const bodyMode = resolveDefaultBodyMode(trigger);
  const entryBody = entry?.body;
  const entryBodyObj = asRecord(entryBody);
  const schemaProps = trigger.config.body.schema?.properties ?? {};
  const requiredBodyFields = new Set(trigger.config.body.schema?.required ?? []);

  const bodyFormRows: DebugFormFieldRow[] = [];
  const seenBodyField = new Set<string>();
  for (const [k, prop] of Object.entries(schemaProps)) {
    seenBodyField.add(k);
    const initial =
      entryBodyObj && entryBodyObj[k] !== undefined ? entryBodyObj[k] : prop.default;
    bodyFormRows.push({
      id: nextDebugRowId('bf'),
      name: k,
      value: formatValueForInput(initial),
      dataType: prop.type,
      required: requiredBodyFields.has(k),
      locked: true,
      description: prop.description,
    });
  }
  if (entryBodyObj) {
    for (const [k, v] of Object.entries(entryBodyObj)) {
      if (seenBodyField.has(k)) continue;
      bodyFormRows.push({
        id: nextDebugRowId('bf'),
        name: k,
        value: formatValueForInput(v),
        dataType: typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'boolean' : 'string',
        required: false,
        locked: false,
      });
    }
  }

  const initialBodyValue =
    entryBody !== undefined
      ? entryBody
      : trigger.config.body.schema
        ? buildSampleValueFromSchema(trigger.config.body.schema)
        : {};

  const bodyJsonText =
    typeof initialBodyValue === 'string'
      ? initialBodyValue
      : JSON.stringify(initialBodyValue ?? {}, null, 2);

  const bodyRawText =
    typeof entry?.rawBody === 'string'
      ? entry.rawBody
      : typeof entryBody === 'string'
        ? entryBody
        : entryBody !== undefined
          ? JSON.stringify(entryBody, null, 2)
          : '';

  return {
    pathValues,
    queryRows,
    headerRows,
    bodyMode,
    bodyJsonText,
    bodyRawText,
    bodyFormRows,
    cronInputText: '{}',
    cronScheduledTime: new Date().toISOString(),
  };
}

export function coerceParamValue(
  raw: string,
  dataType: DataSchemaType | ApiParamDef['dataType'],
): { ok: true; value: unknown } | { ok: false; error: string } {
  const trimmed = raw.trim();
  switch (dataType) {
    case 'integer': {
      if (!/^-?\d+$/.test(trimmed)) {
        return { ok: false, error: '请输入合法整数' };
      }
      return { ok: true, value: Number.parseInt(trimmed, 10) };
    }
    case 'number': {
      const n = Number(trimmed);
      if (trimmed === '' || !Number.isFinite(n)) {
        return { ok: false, error: '请输入合法数值' };
      }
      return { ok: true, value: n };
    }
    case 'boolean': {
      const lower = trimmed.toLowerCase();
      if (lower === 'true' || lower === '1') return { ok: true, value: true };
      if (lower === 'false' || lower === '0') return { ok: true, value: false };
      return { ok: false, error: '请输入 true 或 false' };
    }
    case 'array': {
      if (trimmed.startsWith('[')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) return { ok: true, value: parsed };
        } catch {
          return { ok: false, error: '数组格式无效，请使用 JSON 数组或逗号分隔' };
        }
      }
      return {
        ok: true,
        value: trimmed
          ? trimmed
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [],
      };
    }
    case 'object': {
      if (!trimmed) return { ok: true, value: {} };
      try {
        return { ok: true, value: JSON.parse(trimmed) };
      } catch {
        return { ok: false, error: '对象格式无效，请输入合法 JSON' };
      }
    }
    case 'any': {
      if (!trimmed) return { ok: true, value: '' };
      try {
        return { ok: true, value: JSON.parse(trimmed) };
      } catch {
        return { ok: true, value: raw };
      }
    }
    case 'string':
    default:
      return { ok: true, value: raw };
  }
}

export function buildPreviewUrl(
  pathTemplate: string,
  pathValues: Record<string, string>,
  queryRows: DebugKvRow[],
): string {
  const resolvedPath = pathTemplate.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (full, key) => {
    const val = pathValues[key]?.trim();
    return val ? encodeURIComponent(val) : full;
  });

  const pairs: string[] = [];
  for (const row of queryRows) {
    const name = row.name.trim();
    if (!name || row.value === '') continue;
    pairs.push(`${encodeURIComponent(name)}=${encodeURIComponent(row.value)}`);
  }
  return pairs.length > 0 ? `${resolvedPath}?${pairs.join('&')}` : resolvedPath;
}

export function validateAndBuildDebugPayload(
  trigger: ApiTriggerNode | CronTriggerNode,
  draft: FlowDebugDraft,
): DebugValidationResult {
  const pathErrors: Record<string, string> = {};
  const queryErrors: Record<string, string> = {};
  const headerErrors: Record<string, string> = {};

  if (trigger.type === 'cron_trigger') {
    return {
      ok: true,
      pathErrors,
      queryErrors,
      headerErrors,
      payload: {
        scheduledTime: new Date().toISOString(),
        staticInput: trigger.config.staticInput ?? {},
      },
    };
  }

  const { pathParams } = extractApiTriggerParamGroups(trigger);
  const pathOut: Record<string, string> = {};
  for (const p of pathParams) {
    const raw = draft.pathValues[p.name] ?? '';
    if (!raw.trim()) {
      pathErrors[p.name] = `请填写路径参数 ${p.name}`;
      continue;
    }
    const coerced = coerceParamValue(raw, p.dataType);
    if (!coerced.ok) {
      pathErrors[p.name] = coerced.error;
    } else {
      pathOut[p.name] = p.dataType === 'string' ? raw : raw.trim();
    }
  }

  const queryOut: Record<string, unknown> = {};
  for (const row of draft.queryRows) {
    const name = row.name.trim();
    if (!name) {
      if (row.value.trim()) {
        queryErrors[row.id] = '请输入参数名';
      }
      continue;
    }
    if (!row.value.trim()) {
      if (row.required) {
        queryErrors[row.id] = `请填写必填参数 ${name}`;
      }
      continue;
    }
    const coerced = coerceParamValue(row.value, row.dataType);
    if (!coerced.ok) {
      queryErrors[row.id] = coerced.error;
    } else {
      queryOut[name] = coerced.value;
    }
  }

  const headerOut: Record<string, string> = {};
  for (const row of draft.headerRows) {
    const name = row.name.trim();
    if (!name) {
      if (row.value.trim()) {
        headerErrors[row.id] = '请输入 Header 名称';
      }
      continue;
    }
    if (!row.value.trim()) {
      if (row.required) {
        headerErrors[row.id] = `请填写必填请求头 ${name}`;
      }
      continue;
    }
    headerOut[name] = row.value;
  }

  let body: unknown = undefined;
  let rawBody: string | undefined = undefined;
  let bodyError: string | undefined = undefined;

  if (trigger.config.body.mode !== 'none') {
    if (draft.bodyMode === 'json') {
      const trimmed = draft.bodyJsonText.trim();
      if (!trimmed) {
        body = {};
      } else {
        try {
          body = JSON.parse(trimmed);
          rawBody = trimmed;
        } catch {
          bodyError = '请求体 JSON 格式无效，请检查语法';
        }
      }
    } else if (draft.bodyMode === 'form') {
      const obj: Record<string, unknown> = {};
      for (const field of draft.bodyFormRows) {
        const key = field.name.trim();
        if (!key) {
          if (field.value.trim()) {
            bodyError = '存在未填写字段名的表单项';
            break;
          }
          continue;
        }
        if (!field.value.trim()) {
          if (field.required) {
            bodyError = `请填写必填字段 ${key}`;
            break;
          }
          continue;
        }
        const coerced = coerceParamValue(field.value, field.dataType);
        if (!coerced.ok) {
          bodyError = `${key}: ${coerced.error}`;
          break;
        }
        obj[key] = coerced.value;
      }
      body = obj;
    } else {
      rawBody = draft.bodyRawText;
      body = draft.bodyRawText;
    }
  }

  const hasErrors =
    Object.keys(pathErrors).length > 0 ||
    Object.keys(queryErrors).length > 0 ||
    Object.keys(headerErrors).length > 0 ||
    Boolean(bodyError);

  if (hasErrors) {
    return {
      ok: false,
      pathErrors,
      queryErrors,
      headerErrors,
      bodyError,
    };
  }

  return {
    ok: true,
    pathErrors,
    queryErrors,
    headerErrors,
    payload: {
      path: pathOut,
      query: queryOut,
      header: headerOut,
      ...(body !== undefined ? { body } : {}),
      ...(rawBody !== undefined ? { rawBody } : {}),
    },
  };
}
