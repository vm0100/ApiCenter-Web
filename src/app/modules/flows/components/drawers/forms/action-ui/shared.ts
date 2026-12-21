import type { ParamMappingSpec } from '@/app/shared/types/apicenter';

export interface PredefinedParamRow {
  name: string;
  in: 'path' | 'query' | 'header';
  type: string;
  required?: boolean;
  lockedMeta?: boolean;
}

export const LOCATION_OPTIONS = [
  { value: 'header', label: 'header' },
  { value: 'query', label: 'query' },
  { value: 'path', label: 'path' },
];

export function isParamMappingSpec(val: unknown): val is ParamMappingSpec {
  return Boolean(
    val &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      typeof (val as { sourceType?: unknown }).sourceType === 'string',
  );
}

export function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

export function stripSchemaPrefix(raw: string): string {
  const idx = raw.lastIndexOf('.');
  return idx >= 0 && idx < raw.length - 1 ? raw.slice(idx + 1) : raw;
}
