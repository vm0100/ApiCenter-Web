import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import { toast } from '@/app/shared/lib/toast';
import type {
  ActionUiField,
  JsPackageDto,
  ParamMappingSpec,
  ScriptModuleDto,
  VariableTreeNode,
} from '@/app/shared/types/apicenter';
import { ParamMappingEditor } from '../../../expression/ParamMappingEditor';
import { isParamMappingSpec } from './shared';

export function ParamMappingListWidget({
  field,
  mapValue,
  onChangeMap,
  props,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
}: {
  field: ActionUiField;
  mapValue: Record<string, unknown>;
  onChangeMap: (next: Record<string, ParamMappingSpec>) => void;
  props: Record<string, unknown>;
  variables: VariableTreeNode[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  readOnly: boolean;
}) {
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draftKeyName, setDraftKeyName] = useState('');
  const allowManualAdd = props.allowManualAdd !== false;

  const entries: Array<[string, ParamMappingSpec]> = Object.entries(mapValue).map(([k, v]) => [
    k,
    isParamMappingSpec(v) ? v : { sourceType: 'const', value: v ?? '' },
  ]);

  const commitRename = (oldKey: string) => {
    const trimmed = draftKeyName.trim();
    setEditingKey(null);
    if (!trimmed || trimmed === oldKey) return;
    if (trimmed in mapValue) {
      toast.warning(`参数 '${trimmed}' 已存在`);
      return;
    }
    const next: Record<string, ParamMappingSpec> = {};
    for (const [k, spec] of entries) {
      next[k === oldKey ? trimmed : k] = spec;
    }
    onChangeMap(next);
  };

  const handleAddParam = () => {
    let idx = entries.length + 1;
    let nextKey = `param${idx}`;
    while (nextKey in mapValue) {
      idx++;
      nextKey = `param${idx}`;
    }
    const next: Record<string, ParamMappingSpec> = {};
    for (const [k, spec] of entries) next[k] = spec;
    next[nextKey] = { sourceType: 'select', path: '' };
    onChangeMap(next);
  };

  const handleRemove = (targetKey: string) => {
    const next: Record<string, ParamMappingSpec> = {};
    for (const [k, spec] of entries) {
      if (k !== targetKey) next[k] = spec;
    }
    onChangeMap(next);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{field.label}</span>
        {!readOnly && allowManualAdd && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={handleAddParam}
            className="text-primary hover:bg-primary/10 hover:text-primary"
          >
            <Plus className="h-3 w-3" />
            添加参数
          </Button>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="rounded-md border border-dashed border-border py-3.5 text-center text-[11.5px] text-muted-foreground">
          暂无参数映射，点击右上角「添加参数」声明运行参数
        </div>
      ) : (
        <div className="space-y-2.5">
          {entries.map(([paramKey, paramSpec]) => (
            <div key={paramKey} className="space-y-1.5 rounded-md border border-border/70 bg-muted/20 p-2.5">
              <div className="flex items-center justify-between gap-2">
                {editingKey === paramKey && !readOnly ? (
                  <Input
                    size="sm"
                    autoFocus
                    value={draftKeyName}
                    onChange={(e) => setDraftKeyName(e.target.value)}
                    onBlur={() => commitRename(paramKey)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename(paramKey);
                      if (e.key === 'Escape') setEditingKey(null);
                    }}
                    className="h-6 w-48 font-mono text-xs"
                  />
                ) : (
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => {
                      if (readOnly) return;
                      setEditingKey(paramKey);
                      setDraftKeyName(paramKey);
                    }}
                    className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-foreground hover:text-primary"
                    title={readOnly ? paramKey : '点击重命名参数'}
                  >
                    <span className="h-2 w-2 rounded-full border-2 border-emerald-500" />
                    {paramKey}
                  </button>
                )}

                {!readOnly && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => handleRemove(paramKey)}
                    className="text-muted-foreground hover:text-destructive"
                    title="移除参数"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>

              <ParamMappingEditor
                scriptModules={scriptModules}
                jsPackages={jsPackages}
                value={paramSpec}
                onChange={(nextVal) => {
                  const next: Record<string, ParamMappingSpec> = {};
                  for (const [k, spec] of entries) {
                    next[k] = k === paramKey ? nextVal : spec;
                  }
                  onChangeMap(next);
                }}
                variables={variables}
                compact
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
