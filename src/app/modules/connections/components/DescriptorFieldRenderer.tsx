import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/app/shared/components/ui/button';
import { Checkbox } from '@/app/shared/components/ui/checkbox';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { SelectField } from '@/app/shared/components/ui/select-field';
import {
  evaluateVisibleWhen,
  getByDotPath,
  setByDotPath,
} from '@/app/shared/lib/connectorSchemaUtils';
import type { ConnectorFieldSpec } from '@/app/shared/types/apicenter';

export const DESCRIPTOR_SECTION_LABELS: Record<string, string> = {
  basic: '基础连接配置',
  auth: '身份认证',
  security: '安全与权限',
  tls: 'TLS 证书',
  pool: '连接池与超时',
  resilience: '熔断与容错',
};

export function getDescriptorSectionLabel(section: string): string {
  return DESCRIPTOR_SECTION_LABELS[section] ?? section;
}

interface DescriptorFieldControlProps {
  field: ConnectorFieldSpec;
  config: Record<string, unknown>;
  readOnly?: boolean;
  hideLabel?: boolean;
  error?: string;
  onChange: (nextConfig: Record<string, unknown>) => void;
}

interface KeyValueRow {
  id: string;
  key: string;
  value: string;
}

function normalizeKeyValueMap(rawValue: unknown): Record<string, string> {
  if (!rawValue || typeof rawValue !== 'object' || Array.isArray(rawValue)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawValue as Record<string, unknown>)) {
    if (k.trim()) {
      result[k] = String(v ?? '');
    }
  }
  return result;
}

function toKeyValueMap(rows: KeyValueRow[]): Record<string, string> {
  const nextMap: Record<string, string> = {};
  for (const row of rows) {
    if (row.key.trim()) {
      nextMap[row.key] = row.value;
    }
  }
  return nextMap;
}

interface KeyValueFieldControlProps {
  field: ConnectorFieldSpec;
  config: Record<string, unknown>;
  rawValue: unknown;
  readOnly: boolean;
  hideLabel: boolean;
  onChange: (nextConfig: Record<string, unknown>) => void;
}

function KeyValueFieldControl({
  field,
  config,
  rawValue,
  readOnly,
  hideLabel,
  onChange,
}: KeyValueFieldControlProps) {
  const rowSeqRef = useRef(1);
  const lastEmittedJsonRef = useRef<string | null>(null);

  const externalMap = useMemo(() => normalizeKeyValueMap(rawValue), [rawValue]);
  const externalJson = useMemo(() => JSON.stringify(externalMap), [externalMap]);

  const [rows, setRows] = useState<KeyValueRow[]>(() =>
    Object.entries(externalMap).map(([key, value]) => ({
      id: `kv-${rowSeqRef.current++}`,
      key,
      value,
    })),
  );

  useEffect(() => {
    if (lastEmittedJsonRef.current === externalJson) {
      lastEmittedJsonRef.current = null;
      return;
    }
    setRows((prev) => {
      if (JSON.stringify(toKeyValueMap(prev)) === externalJson) {
        return prev;
      }
      return Object.entries(externalMap).map(([key, value]) => ({
        id: `kv-${rowSeqRef.current++}`,
        key,
        value,
      }));
    });
  }, [externalJson, externalMap]);

  const commitRows = (nextRows: KeyValueRow[]) => {
    setRows(nextRows);
    const nextMap = toKeyValueMap(nextRows);
    const nextJson = JSON.stringify(nextMap);
    if (nextJson !== externalJson) {
      lastEmittedJsonRef.current = nextJson;
      onChange(setByDotPath(config, field.key, nextMap));
    }
  };

  return (
    <div className="space-y-1.5">
      {(!hideLabel || !readOnly) && (
        <div className={hideLabel ? 'flex items-center justify-end' : 'flex items-center justify-between'}>
          {!hideLabel && (
            <Label>
              {field.label} {field.required && <span className="text-destructive">*</span>}
            </Label>
          )}
          {!readOnly && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() =>
                commitRows([...rows, { id: `kv-${rowSeqRef.current++}`, key: '', value: '' }])
              }
              className="text-primary hover:bg-primary/10 hover:text-primary"
            >
              <Plus className="h-3 w-3" />
              添加项
            </Button>
          )}
        </div>
      )}
      {rows.length === 0 ? (
        <div className="rounded-md border border-dashed border-border px-3 py-2 text-[11px] text-muted-foreground">
          暂无配置项
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => (
            <div key={row.id} className="flex items-center gap-2">
              <Input
                value={row.key}
                disabled={readOnly}
                placeholder="Key"
                onChange={(e) => {
                  const nextKey = e.target.value;
                  commitRows(
                    rows.map((r) => (r.id === row.id ? { ...r, key: nextKey } : r)),
                  );
                }}
                className="w-1/3 font-mono"
              />
              <Input
                value={row.value}
                disabled={readOnly}
                placeholder="Value"
                onChange={(e) => {
                  const nextVal = e.target.value;
                  commitRows(
                    rows.map((r) => (r.id === row.id ? { ...r, value: nextVal } : r)),
                  );
                }}
                className="min-w-0 flex-1 font-mono"
              />
              {!readOnly && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => commitRows(rows.filter((r) => r.id !== row.id))}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      {field.description && <p className="text-[11px] text-muted-foreground">{field.description}</p>}
    </div>
  );
}

export function DescriptorFieldControl({
  field,
  config,
  readOnly = false,
  hideLabel = false,
  error,
  onChange,
}: DescriptorFieldControlProps) {
  if (!evaluateVisibleWhen(field.visibleWhen, config)) {
    return null;
  }

  const rawValue = getByDotPath(config, field.key) ?? field.defaultValue;

  if (field.fieldType === 'boolean') {
    const checked = Boolean(rawValue);
    return (
      <div className="space-y-1">
        <div className="flex items-center gap-2 pt-0.5">
          <Checkbox
            id={`field-${field.key}`}
            checked={checked}
            disabled={readOnly}
            onCheckedChange={(next) => onChange(setByDotPath(config, field.key, Boolean(next)))}
          />
          <Label htmlFor={`field-${field.key}`} className="cursor-pointer font-normal text-foreground">
            {hideLabel ? (checked ? '启用' : '关闭') : field.label}
          </Label>
        </div>
        {field.description && <p className="text-[11px] text-muted-foreground">{field.description}</p>}
      </div>
    );
  }

  if (field.fieldType === 'select') {
    const options = (field.options ?? []).map((opt) => ({ value: opt, label: opt }));
    const strVal = rawValue !== undefined && rawValue !== null ? String(rawValue) : '';
    return (
      <div className="space-y-1.5">
        {!hideLabel && (
          <Label>
            {field.label} {field.required && <span className="text-destructive">*</span>}
          </Label>
        )}
        <SelectField
          value={strVal}
          disabled={readOnly}
          onValueChange={(next) => onChange(setByDotPath(config, field.key, next))}
          options={options}
          placeholder={`请选择${field.label}`}
        />
        {error ? (
          <p className="text-[11px] text-destructive">{error}</p>
        ) : (
          field.description && <p className="text-[11px] text-muted-foreground">{field.description}</p>
        )}
      </div>
    );
  }

  if (field.fieldType === 'key_value') {
    return (
      <KeyValueFieldControl
        field={field}
        config={config}
        rawValue={rawValue}
        readOnly={readOnly}
        hideLabel={hideLabel}
        onChange={onChange}
      />
    );
  }

  if (field.fieldType === 'number') {
    const numStr = rawValue !== undefined && rawValue !== null ? String(rawValue) : '';
    return (
      <div className="space-y-1.5">
        {!hideLabel && (
          <Label>
            {field.label} {field.required && <span className="text-destructive">*</span>}
          </Label>
        )}
        <Input
          type="number"
          disabled={readOnly}
          aria-invalid={Boolean(error)}
          value={numStr}
          onChange={(e) => {
            const val = e.target.value;
            onChange(setByDotPath(config, field.key, val === '' ? undefined : Number(val)));
          }}
          className="font-mono"
        />
        {error ? (
          <p className="text-[11px] text-destructive">{error}</p>
        ) : (
          field.description && <p className="text-[11px] text-muted-foreground">{field.description}</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {!hideLabel && (
        <Label>
          {field.label} {field.required && <span className="text-destructive">*</span>}
        </Label>
      )}
      <Input
        disabled={readOnly}
        aria-invalid={Boolean(error)}
        value={rawValue !== undefined && rawValue !== null ? String(rawValue) : ''}
        onChange={(e) => onChange(setByDotPath(config, field.key, e.target.value))}
        placeholder={field.description ?? ''}
        className="font-mono"
      />
      {error ? (
        <p className="text-[11px] text-destructive">{error}</p>
      ) : (
        field.description && <p className="text-[11px] text-muted-foreground">{field.description}</p>
      )}
    </div>
  );
}
