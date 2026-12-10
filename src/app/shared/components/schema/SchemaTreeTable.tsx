import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { Checkbox } from '@/app/shared/components/ui/checkbox';
import { Input } from '@/app/shared/components/ui/input';
import { SelectField } from '@/app/shared/components/ui/select-field';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/app/shared/components/ui/table';
import { cn } from '@/app/shared/lib/utils';
import type { DataSchemaNode, DataSchemaType } from '@/app/shared/types/apicenter';

export type ApiBodyType = 'form-data' | 'x-www-form-urlencoded' | 'raw' | 'binary';
export type ApiFieldDataType = 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array';

export interface ApiSchemaField {
  id: string;
  name: string;
  dataType: ApiFieldDataType;
  required: boolean;
  description: string;
  children?: ApiSchemaField[];
}

export const BODY_CONTENT_TYPES = [
  { value: 'application/json', label: 'Json (application/json)' },
  { value: 'application/xml', label: 'XML (application/xml)' },
  { value: 'text/plain', label: 'Text (text/plain)' },
];

const SCHEMA_TYPE_OPTIONS = [
  { value: 'object', label: 'object' },
  { value: 'array', label: 'array' },
  { value: 'string', label: 'string' },
  { value: 'integer', label: 'integer' },
  { value: 'number', label: 'number' },
  { value: 'boolean', label: 'boolean' },
];

let schemaUidSeq = 1;
function nextSchemaUid(prefix: string): string {
  schemaUidSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${schemaUidSeq}`;
}

export function createEmptyRootSchema(rootName: string): ApiSchemaField {
  return {
    id: nextSchemaUid('root'),
    name: rootName,
    dataType: 'object',
    required: true,
    description: '',
    children: [],
  };
}

export function inferFieldTreeFromJson(value: unknown, name: string): ApiSchemaField {
  if (Array.isArray(value)) {
    const first = value[0];
    const children =
      first && typeof first === 'object' && !Array.isArray(first)
        ? Object.entries(first as Record<string, unknown>).map(([k, v]) => inferFieldTreeFromJson(v, k))
        : [];
    return {
      id: nextSchemaUid('fld'),
      name,
      dataType: 'array',
      required: true,
      description: '',
      children,
    };
  }
  if (value !== null && typeof value === 'object') {
    return {
      id: nextSchemaUid('fld'),
      name,
      dataType: 'object',
      required: true,
      description: '',
      children: Object.entries(value as Record<string, unknown>).map(([k, v]) =>
        inferFieldTreeFromJson(v, k),
      ),
    };
  }
  const dataType: ApiFieldDataType =
    typeof value === 'boolean'
      ? 'boolean'
      : typeof value === 'number'
        ? Number.isInteger(value)
          ? 'integer'
          : 'number'
        : 'string';
  return {
    id: nextSchemaUid('fld'),
    name,
    dataType,
    required: true,
    description: '',
  };
}

function toApiFieldDataType(type: DataSchemaType): ApiFieldDataType {
  return type === 'any' ? 'object' : type;
}

export function dataSchemaToFieldTree(
  schema: DataSchemaNode | undefined,
  rootName = 'RequestBody',
): ApiSchemaField {
  if (!schema) return createEmptyRootSchema(rootName);

  const convert = (node: DataSchemaNode, name: string, isRequired: boolean, isRoot: boolean): ApiSchemaField => {
    const dataType = toApiFieldDataType(node.type);
    const requiredSet = new Set(node.required ?? []);
    let children: ApiSchemaField[] | undefined;

    if (dataType === 'object') {
      children = Object.entries(node.properties ?? {}).map(([k, child]) =>
        convert(child, k, requiredSet.has(k), false),
      );
    } else if (dataType === 'array') {
      if (node.items && node.items.type === 'object' && node.items.properties) {
        const itemReq = new Set(node.items.required ?? []);
        children = Object.entries(node.items.properties).map(([k, child]) =>
          convert(child, k, itemReq.has(k), false),
        );
      } else {
        children = [];
      }
    }

    return {
      id: nextSchemaUid(isRoot ? 'root' : 'fld'),
      name,
      dataType,
      required: isRoot ? true : isRequired,
      description: node.description ?? '',
      ...(children !== undefined ? { children } : {}),
    };
  };

  return convert(schema, rootName, true, true);
}

export function fieldTreeToDataSchema(field: ApiSchemaField): DataSchemaNode {
  const base: DataSchemaNode = {
    type: field.dataType,
    ...(field.description.trim() ? { description: field.description.trim() } : {}),
  };

  if (field.dataType === 'object') {
    const properties: Record<string, DataSchemaNode> = {};
    const required: string[] = [];
    for (const child of field.children ?? []) {
      const key = child.name.trim();
      if (!key) continue;
      properties[key] = fieldTreeToDataSchema(child);
      if (child.required) required.push(key);
    }
    base.properties = properties;
    if (required.length > 0) base.required = required;
  } else if (field.dataType === 'array') {
    const itemProps: Record<string, DataSchemaNode> = {};
    const itemReq: string[] = [];
    for (const child of field.children ?? []) {
      const key = child.name.trim();
      if (!key) continue;
      itemProps[key] = fieldTreeToDataSchema(child);
      if (child.required) itemReq.push(key);
    }
    if (Object.keys(itemProps).length > 0) {
      base.items = {
        type: 'object',
        properties: itemProps,
        ...(itemReq.length > 0 ? { required: itemReq } : {}),
      };
    } else {
      base.items = { type: 'any' };
    }
  }

  return base;
}

function updateSchemaNode(
  node: ApiSchemaField,
  targetId: string,
  updater: (target: ApiSchemaField) => ApiSchemaField,
): ApiSchemaField {
  if (node.id === targetId) return updater(node);
  if (!node.children) return node;
  return {
    ...node,
    children: node.children.map((child) => updateSchemaNode(child, targetId, updater)),
  };
}

function removeSchemaNode(node: ApiSchemaField, targetId: string): ApiSchemaField {
  if (!node.children) return node;
  return {
    ...node,
    children: node.children
      .filter((child) => child.id !== targetId)
      .map((child) => removeSchemaNode(child, targetId)),
  };
}

export function appendChildSchemaNode(node: ApiSchemaField, parentId: string): ApiSchemaField {
  if (node.id === parentId) {
    const nextChild: ApiSchemaField = {
      id: nextSchemaUid('fld'),
      name: '',
      dataType: 'string',
      required: false,
      description: '',
    };
    return {
      ...node,
      children: [...(node.children ?? []), nextChild],
    };
  }
  if (!node.children) return node;
  return {
    ...node,
    children: node.children.map((child) => appendChildSchemaNode(child, parentId)),
  };
}

interface SchemaTreeTableProps {
  root: ApiSchemaField;
  showRequired: boolean;
  onChange: (next: ApiSchemaField) => void;
  readOnly?: boolean;
  compact?: boolean;
  hideRoot?: boolean;
}

export function SchemaTreeTable({
  root,
  showRequired,
  onChange,
  readOnly = false,
  compact = false,
  hideRoot = false,
}: SchemaTreeTableProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const renderRows = (
    node: ApiSchemaField,
    depth: number,
    isRoot: boolean,
    siblingsHaveExpandable: boolean,
  ): ReactNode[] => {
    const canHaveChildren = node.dataType === 'object' || node.dataType === 'array';
    const isOpen = !collapsed[node.id];
    const stepPx = compact ? 14 : 18;
    const chevronSlotPx = 20;
    const indentPx =
      depth * stepPx + (depth > 0 && !siblingsHaveExpandable ? chevronSlotPx : 0);
    const cellPad = compact ? 'px-1.5 py-1.5' : 'py-1.5';

    const rows: ReactNode[] = [
      <TableRow key={node.id}>
        <TableCell className={cn(compact ? 'min-w-[118px] pl-1.5 pr-1 py-1.5' : 'w-[30%] py-1.5')}>
          <div className="flex items-center gap-1" style={{ paddingLeft: `${indentPx}px` }}>
            {canHaveChildren ? (
              <button
                type="button"
                onClick={() => setCollapsed((prev) => ({ ...prev, [node.id]: !prev[node.id] }))}
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
              </button>
            ) : siblingsHaveExpandable ? (
              <span className="w-4 shrink-0" />
            ) : null}
            {isRoot ? (
              <span title={node.name} className="truncate text-xs font-medium text-foreground">
                {node.name}
              </span>
            ) : (
              <Input
                size="sm"
                value={node.name}
                disabled={readOnly}
                onChange={(e) =>
                  onChange(updateSchemaNode(root, node.id, (t) => ({ ...t, name: e.target.value })))
                }
                placeholder="字段名"
                className="font-mono"
              />
            )}
          </div>
        </TableCell>
        <TableCell className={cn(compact ? 'w-[84px]' : 'w-[120px]', cellPad)}>
          <SelectField
            size="sm"
            value={node.dataType}
            disabled={readOnly}
            onValueChange={(nextType) =>
              onChange(
                updateSchemaNode(root, node.id, (t) => ({
                  ...t,
                  dataType: nextType as ApiFieldDataType,
                  children: nextType === 'object' || nextType === 'array' ? t.children ?? [] : undefined,
                })),
              )
            }
            options={SCHEMA_TYPE_OPTIONS}
          />
        </TableCell>
        {showRequired && (
          <TableCell className={cn(compact ? 'w-[38px]' : 'w-[54px]', cellPad, 'text-center')}>
            {isRoot ? (
              <span className="text-xs text-muted-foreground">是</span>
            ) : (
              <div className="flex justify-center">
                <Checkbox
                  checked={node.required}
                  disabled={readOnly}
                  aria-label="是否必填"
                  onCheckedChange={(checked) =>
                    onChange(updateSchemaNode(root, node.id, (t) => ({ ...t, required: Boolean(checked) })))
                  }
                />
              </div>
            )}
          </TableCell>
        )}
        <TableCell className={cellPad}>
          <Input
            size="sm"
            value={node.description}
            disabled={readOnly}
            onChange={(e) =>
              onChange(updateSchemaNode(root, node.id, (t) => ({ ...t, description: e.target.value })))
            }
            placeholder="请输入描述"
          />
        </TableCell>
        {!readOnly && (
          <TableCell
            className={cn(
              compact ? 'w-[52px] pr-1.5 pl-1 py-1.5' : 'w-[64px] py-1.5',
              'text-right whitespace-nowrap',
            )}
          >
            <div className="inline-flex items-center gap-0.5">
              {canHaveChildren && (
                <button
                  type="button"
                  onClick={() => {
                    setCollapsed((prev) => ({ ...prev, [node.id]: false }));
                    onChange(appendChildSchemaNode(root, node.id));
                  }}
                  className="flex h-6 w-6 items-center justify-center rounded text-primary hover:bg-primary/10"
                  title="新增子字段"
                  aria-label="新增子字段"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              )}
              {!isRoot && (
                <button
                  type="button"
                  onClick={() => onChange(removeSchemaNode(root, node.id))}
                  className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  title="删除字段"
                  aria-label="删除字段"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </TableCell>
        )}
      </TableRow>,
    ];

    if (canHaveChildren && isOpen && node.children && node.children.length > 0) {
      const childHasExpandable = node.children.some(
        (c) => c.dataType === 'object' || c.dataType === 'array',
      );
      for (const child of node.children) {
        rows.push(...renderRows(child, depth + 1, false, childHasExpandable));
      }
    }
    return rows;
  };

  const rootChildren = root.children ?? [];
  const rootChildrenHaveExpandable = rootChildren.some(
    (c) => c.dataType === 'object' || c.dataType === 'array',
  );

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead className={compact ? 'h-7 px-2 text-[11px] text-muted-foreground' : undefined}>
              名称 <span className="text-destructive">*</span>
            </TableHead>
            <TableHead className={compact ? 'h-7 px-1.5 text-[11px] text-muted-foreground' : undefined}>
              数据类型 <span className="text-destructive">*</span>
            </TableHead>
            {showRequired && (
              <TableHead
                className={cn('text-center', compact && 'h-7 px-1 text-[11px] text-muted-foreground')}
              >
                必填
              </TableHead>
            )}
            <TableHead className={compact ? 'h-7 px-1.5 text-[11px] text-muted-foreground' : undefined}>
              描述
            </TableHead>
            {!readOnly && (
              <TableHead
                className={cn('text-right', compact && 'h-7 px-2 text-[11px] text-muted-foreground')}
              >
                操作
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {hideRoot ? (
            rootChildren.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={3 + (showRequired ? 1 : 0) + (!readOnly ? 1 : 0)}
                  className="py-5 text-center text-xs text-muted-foreground"
                >
                  {readOnly ? '暂无属性' : '暂无属性，点击右上角「新增」添加属性'}
                </TableCell>
              </TableRow>
            ) : (
              rootChildren.flatMap((child) =>
                renderRows(child, 0, false, rootChildrenHaveExpandable),
              )
            )
          ) : (
            renderRows(root, 0, true, root.dataType === 'object' || root.dataType === 'array')
          )}
        </TableBody>
      </Table>
    </div>
  );
}
