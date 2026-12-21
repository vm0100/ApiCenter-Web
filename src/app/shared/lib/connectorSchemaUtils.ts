import type { ConnectorDescriptor, ParamMappingSpec } from '@/app/shared/types/apicenter';

export function getByDotPath(obj: Record<string, unknown> | undefined | null, dotPath: string): unknown {
  if (!obj || !dotPath) return undefined;
  const segments = dotPath.split('.').filter(Boolean);
  let cur: unknown = obj;
  for (const seg of segments) {
    if (!cur || typeof cur !== 'object' || Array.isArray(cur)) return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur;
}

export function setByDotPath(
  obj: Record<string, unknown>,
  dotPath: string,
  value: unknown,
): Record<string, unknown> {
  const segments = dotPath.split('.').filter(Boolean);
  if (segments.length === 0) return obj;

  const root: Record<string, unknown> = { ...obj };
  let cur: Record<string, unknown> = root;
  for (let i = 0; i < segments.length - 1; i++) {
    const key = segments[i];
    const existing = cur[key];
    const next =
      existing && typeof existing === 'object' && !Array.isArray(existing)
        ? { ...(existing as Record<string, unknown>) }
        : {};
    cur[key] = next;
    cur = next;
  }

  const leafKey = segments[segments.length - 1];
  if (value === undefined) {
    delete cur[leafKey];
  } else {
    cur[leafKey] = value;
  }
  return root;
}

export function buildDefaultConfigFromDescriptor(
  descriptor: ConnectorDescriptor,
): Record<string, unknown> {
  let result: Record<string, unknown> = {};
  for (const field of descriptor.connectionFields) {
    if (field.defaultValue !== undefined) {
      result = setByDotPath(result, field.key, structuredCloneSafe(field.defaultValue));
    }
  }
  return result;
}

export function evaluateVisibleWhen(
  expr: string | null | undefined,
  values: Record<string, unknown>,
): boolean {
  if (!expr || !expr.trim()) return true;

  const orParts = expr.split('||');
  return orParts.some((orClause) => {
    const andParts = orClause.split('&&');
    return andParts.every((atom) => evaluateComparisonAtom(atom.trim(), values));
  });
}

function evaluateComparisonAtom(atom: string, values: Record<string, unknown>): boolean {
  if (!atom) return true;

  const neqIdx = atom.indexOf('!=');
  if (neqIdx >= 0) {
    const lhs = atom.slice(0, neqIdx).trim();
    const rhs = parseLiteral(atom.slice(neqIdx + 2).trim());
    return getByDotPath(values, lhs) !== rhs;
  }

  const eqIdx = atom.indexOf('==');
  if (eqIdx >= 0) {
    const lhs = atom.slice(0, eqIdx).trim();
    const rhs = parseLiteral(atom.slice(eqIdx + 2).trim());
    return getByDotPath(values, lhs) === rhs;
  }

  return Boolean(getByDotPath(values, atom));
}

function parseLiteral(raw: string): unknown {
  if ((raw.startsWith("'") && raw.endsWith("'")) || (raw.startsWith('"') && raw.endsWith('"'))) {
    return raw.slice(1, -1);
  }
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw === 'null') return null;
  if (raw !== '' && !Number.isNaN(Number(raw))) return Number(raw);
  return raw;
}

function structuredCloneSafe<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => structuredCloneSafe(item)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = structuredCloneSafe(v);
  }
  return out as T;
}

export const CONNECTOR_CATEGORY_LABELS: Record<string, string> = {
  http: 'HTTP / API 协议',
  database: '关系型数据库',
  cache: '缓存存储',
  mq: '消息队列',
  storage: '对象存储',
};

export const DELETE_CONDITION_OPERATORS = [
  '=',
  '!=',
  '>',
  '>=',
  '<',
  '<=',
  'IN',
  'NOT IN',
  'LIKE',
  'IS NULL',
  'IS NOT NULL',
] as const;

export function normalizeDeleteConditionOperator(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  return (DELETE_CONDITION_OPERATORS as readonly string[]).includes(upper) ? upper : null;
}

export function requiresDeleteConditionValue(operator: string): boolean {
  const normalized = operator.trim().toUpperCase();
  return normalized !== 'IS NULL' && normalized !== 'IS NOT NULL';
}

export function isFilledParamMappingSpec(spec: ParamMappingSpec): boolean {
  switch (spec.sourceType) {
    case 'select':
      return spec.path.trim().length > 0;
    case 'const':
      if (spec.value === undefined || spec.value === null) return false;
      return typeof spec.value === 'string' ? spec.value.trim().length > 0 : true;
    case 'script':
      return spec.expression.trim().length > 0;
    case 'template':
      return spec.template.trim().length > 0;
    default:
      return true;
  }
}

export function getConnectorCategoryLabel(category: string): string {
  return CONNECTOR_CATEGORY_LABELS[category] ?? category.toUpperCase();
}
