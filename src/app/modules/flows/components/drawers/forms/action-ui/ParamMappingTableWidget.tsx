import { useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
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
import type {
  ActionUiField,
  JsPackageDto,
  ParamMappingSpec,
  ScriptModuleDto,
  VariableTreeNode,
} from '@/app/shared/types/apicenter';
import { MappingValueField } from '../../../expression/ParamMappingEditor';
import {
  asRecord,
  isParamMappingSpec,
  LOCATION_OPTIONS,
  type PredefinedParamRow,
} from './shared';

export function ParamMappingTableWidget({
  field,
  apiParamsValue,
  onChangeApiParams,
  props,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
}: {
  field: ActionUiField;
  apiParamsValue: Record<string, unknown>;
  onChangeApiParams: (next: Record<string, Record<string, ParamMappingSpec>>) => void;
  props: Record<string, unknown>;
  variables: VariableTreeNode[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  readOnly: boolean;
}) {
  const predefined = useMemo<PredefinedParamRow[]>(() => {
    if (!Array.isArray(props.predefinedRows)) return [];
    return props.predefinedRows
      .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
      .map((r) => ({
        name: String(r.name ?? ''),
        in: (r.in === 'path' || r.in === 'header' || r.in === 'query' ? r.in : 'query') as
          | 'path'
          | 'query'
          | 'header',
        type: String(r.type ?? 'string'),
        required: Boolean(r.required),
        lockedMeta: Boolean(r.lockedMeta),
      }))
      .filter((r) => Boolean(r.name));
  }, [props.predefinedRows]);

  const rows = useMemo(() => {
    const result: Array<PredefinedParamRow & { value: ParamMappingSpec; isCustom: boolean }> = [];
    const seen = new Set<string>();

    const readSpec = (loc: 'path' | 'query' | 'header', name: string): ParamMappingSpec => {
      const bucket = asRecord(apiParamsValue[loc]);
      const raw = bucket[name];
      return isParamMappingSpec(raw) ? raw : { sourceType: 'select', path: '' };
    };

    for (const row of predefined) {
      seen.add(`${row.in}:${row.name}`);
      result.push({
        ...row,
        value: readSpec(row.in, row.name),
        isCustom: false,
      });
    }

    for (const loc of ['header', 'query', 'path'] as const) {
      const bucket = asRecord(apiParamsValue[loc]);
      for (const [name, raw] of Object.entries(bucket)) {
        if (seen.has(`${loc}:${name}`)) continue;
        result.push({
          name,
          in: loc,
          type: 'string',
          required: false,
          lockedMeta: false,
          value: isParamMappingSpec(raw) ? raw : { sourceType: 'select', path: '' },
          isCustom: true,
        });
      }
    }

    return result;
  }, [predefined, apiParamsValue]);

  const allowAddCustomRow = props.allowAddCustomRow !== false;

  const updateRowValue = (loc: 'path' | 'query' | 'header', name: string, spec: ParamMappingSpec) => {
    const next = {
      path: { ...(asRecord(apiParamsValue.path) as Record<string, ParamMappingSpec>) },
      query: { ...(asRecord(apiParamsValue.query) as Record<string, ParamMappingSpec>) },
      header: { ...(asRecord(apiParamsValue.header) as Record<string, ParamMappingSpec>) },
    };
    next[loc][name] = spec;
    onChangeApiParams(next);
  };

  const addCustomRow = () => {
    const next = {
      path: { ...(asRecord(apiParamsValue.path) as Record<string, ParamMappingSpec>) },
      query: { ...(asRecord(apiParamsValue.query) as Record<string, ParamMappingSpec>) },
      header: { ...(asRecord(apiParamsValue.header) as Record<string, ParamMappingSpec>) },
    };
    let idx = Object.keys(next.query).length + 1;
    let name = `param${idx}`;
    while (name in next.query) {
      idx++;
      name = `param${idx}`;
    }
    next.query[name] = { sourceType: 'select', path: '' };
    onChangeApiParams(next);
  };

  const removeCustomRow = (loc: 'path' | 'query' | 'header', name: string) => {
    const next = {
      path: { ...(asRecord(apiParamsValue.path) as Record<string, ParamMappingSpec>) },
      query: { ...(asRecord(apiParamsValue.query) as Record<string, ParamMappingSpec>) },
      header: { ...(asRecord(apiParamsValue.header) as Record<string, ParamMappingSpec>) },
    };
    delete next[loc][name];
    onChangeApiParams(next);
  };

  const changeCustomRowMeta = (
    oldLoc: 'path' | 'query' | 'header',
    oldName: string,
    newLoc: 'path' | 'query' | 'header',
    newName: string,
    spec: ParamMappingSpec,
  ) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const next = {
      path: { ...(asRecord(apiParamsValue.path) as Record<string, ParamMappingSpec>) },
      query: { ...(asRecord(apiParamsValue.query) as Record<string, ParamMappingSpec>) },
      header: { ...(asRecord(apiParamsValue.header) as Record<string, ParamMappingSpec>) },
    };
    delete next[oldLoc][oldName];
    next[newLoc][trimmed] = spec;
    onChangeApiParams(next);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{field.label}</span>
        {!readOnly && allowAddCustomRow && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={addCustomRow}
            className="text-primary hover:bg-primary/10 hover:text-primary"
          >
            <Plus className="h-3 w-3" />
            添加参数
          </Button>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-md border border-dashed border-border py-3.5 text-center text-[11.5px] text-muted-foreground">
          当前接口未定义请求参数
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="w-[120px]">参数名称</TableHead>
                <TableHead className="w-[90px]">位置</TableHead>
                <TableHead className="w-[70px]">类型</TableHead>
                <TableHead>字段来源</TableHead>
                <TableHead className="w-[44px] text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={`${row.in}:${row.name}`}>
                  <TableCell className="font-mono text-xs">
                    {row.isCustom && !readOnly ? (
                      <Input
                        size="sm"
                        defaultValue={row.name}
                        onBlur={(e) => {
                          if (e.target.value.trim() !== row.name) {
                            changeCustomRowMeta(row.in, row.name, row.in, e.target.value, row.value);
                          }
                        }}
                        className="h-7 font-mono text-xs"
                      />
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        {row.name}
                        {row.required && <span className="text-destructive">*</span>}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {row.isCustom && !readOnly ? (
                      <SelectField
                        size="sm"
                        value={row.in}
                        onValueChange={(nextLoc) =>
                          changeCustomRowMeta(
                            row.in,
                            row.name,
                            nextLoc as 'path' | 'query' | 'header',
                            row.name,
                            row.value,
                          )
                        }
                        options={LOCATION_OPTIONS}
                      />
                    ) : (
                      <Badge variant="secondary" className="font-mono">
                        {row.in}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-[11px] text-muted-foreground">{row.type}</TableCell>
                  <TableCell>
                    <MappingValueField
                      value={row.value}
                      disabled={readOnly}
                      expectedType={row.type}
                      onChange={(nextSpec) => updateRowValue(row.in, row.name, nextSpec)}
                      variables={variables}
                      scriptModules={scriptModules}
                      jsPackages={jsPackages}
                      compact
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    {row.isCustom && !readOnly ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => removeCustomRow(row.in, row.name)}
                        className="text-muted-foreground hover:text-destructive"
                        title="删除参数"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    ) : (
                      <span className="text-[11px] text-muted-foreground">--</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
