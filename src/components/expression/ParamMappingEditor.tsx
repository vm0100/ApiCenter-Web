import { useState } from 'react';
import { Braces, ChevronDown, Lock, Plus, Trash2 } from 'lucide-react';
import type {
  JsPackageDto,
  ParamMappingSpec,
  ScriptModuleDto,
  VariableTreeNode,
} from '../../types/apicenter';
import { ScriptImportsGear } from '../drawers/ScriptImportsGear';

interface ParamMappingEditorProps {
  value: ParamMappingSpec;
  onChange: (next: ParamMappingSpec) => void;
  variables: VariableTreeNode[];
  scriptModules?: ScriptModuleDto[];
  jsPackages?: JsPackageDto[];
  label?: string;
  compact?: boolean;
  depth?: number;
}

function flattenVariableTree(nodes: VariableTreeNode[], out: Array<{ path: string; label: string; type: string; isSecret?: boolean }> = []) {
  for (const n of nodes) {
    if (!n.children || n.children.length === 0) {
      out.push({ path: n.path, label: n.label, type: n.dataType, isSecret: n.isSecret });
    } else {
      out.push({ path: n.path, label: n.label, type: n.dataType, isSecret: n.isSecret });
      flattenVariableTree(n.children, out);
    }
  }
  return out;
}

export function ParamMappingEditor({
  value,
  onChange,
  variables,
  scriptModules = [],
  jsPackages = [],
  label,
  compact = false,
  depth = 0,
}: ParamMappingEditorProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [newPropKey, setNewPropKey] = useState('');

  const flatVars = flattenVariableTree(variables).filter(
    (v) =>
      !search.trim() ||
      v.path.toLowerCase().includes(search.toLowerCase()) ||
      v.label.toLowerCase().includes(search.toLowerCase()),
  );

  const switchMode = (nextMode: ParamMappingSpec['sourceType']) => {
    switch (nextMode) {
      case 'const':
        onChange({ sourceType: 'const', value: '' });
        break;
      case 'select':
        onChange({ sourceType: 'select', path: '' });
        break;
      case 'template':
        onChange({ sourceType: 'template', template: '' });
        break;
      case 'script':
        onChange({
          sourceType: 'script',
          expression: '',
          imports: value.sourceType === 'script' ? value.imports : undefined,
        });
        break;
      case 'object':
        onChange({ sourceType: 'object', properties: {} });
        break;
      case 'array':
        onChange({
          sourceType: 'array',
          source: { sourceType: 'select', path: '' },
          itemAlias: 'item',
          indexAlias: 'index',
          itemMapping: { sourceType: 'select', path: 'item' },
        });
        break;
    }
  };

  const insertVariable = (varPath: string) => {
    if (value.sourceType === 'select') {
      onChange({ sourceType: 'select', path: varPath });
    } else if (value.sourceType === 'template') {
      onChange({ sourceType: 'template', template: `${value.template}{{${varPath}}}` });
    } else if (value.sourceType === 'script') {
      onChange({
        sourceType: 'script',
        expression: `${value.expression}${varPath}`,
        imports: value.imports,
      });
    }
    setPickerOpen(false);
  };

  return (
    <div className={`space-y-1.5 ${depth > 0 ? 'rounded-lg border border-slate-200 bg-slate-50/70 p-2' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        {label && <span className="text-[11px] font-medium text-slate-600">{label}</span>}
        <div className="flex items-center gap-1">
          <select
            value={value.sourceType}
            onChange={(e) => switchMode(e.target.value as ParamMappingSpec['sourceType'])}
            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-700"
          >
            <option value="const">常量 (const)</option>
            <option value="select">变量选择 (select)</option>
            <option value="template">模板插值 (template)</option>
            <option value="script">JS 表达式 (script)</option>
            {depth < 3 && <option value="object">对象映射 (object)</option>}
            {depth < 3 && <option value="array">数组映射 (array)</option>}
          </select>

          {(value.sourceType === 'select' || value.sourceType === 'template' || value.sourceType === 'script') && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setPickerOpen((o) => !o)}
                className="inline-flex items-center gap-0.5 rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-[#2563eb] hover:bg-blue-100"
                title="插入上游变量"
              >
                <Braces className="h-3 w-3" />
                变量
                <ChevronDown className="h-2.5 w-2.5" />
              </button>
              {pickerOpen && (
                <div className="absolute right-0 z-40 mt-1 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="搜索 request / vars / steps / global..."
                    className="mb-1.5 w-full rounded-md border border-slate-200 px-2 py-1 text-[11px] focus:border-blue-500 focus:outline-none"
                    autoFocus
                  />
                  <div className="max-h-52 overflow-y-auto divide-y divide-slate-50">
                    {flatVars.length === 0 ? (
                      <div className="py-4 text-center text-[11px] text-slate-400">无匹配变量</div>
                    ) : (
                      flatVars.map((v) => (
                        <button
                          key={v.path}
                          type="button"
                          onClick={() => insertVariable(v.path)}
                          className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left hover:bg-blue-50"
                        >
                          <span className="flex items-center gap-1 truncate font-mono text-[11px] text-slate-800">
                            {v.isSecret && <Lock className="h-2.5 w-2.5 shrink-0 text-amber-500" />}
                            {v.path}
                          </span>
                          <span className="shrink-0 rounded bg-slate-100 px-1 text-[10px] text-slate-500">{v.type}</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
          {value.sourceType === 'script' && (scriptModules.length > 0 || jsPackages.length > 0) && (
            <ScriptImportsGear
              imports={value.imports ?? []}
              scriptModules={scriptModules}
              jsPackages={jsPackages}
              onChange={(nextImports) =>
                onChange({
                  sourceType: 'script',
                  expression: value.expression,
                  imports: nextImports.length > 0 ? nextImports : undefined,
                })
              }
            />
          )}
        </div>
      </div>

      {value.sourceType === 'const' && (
        <input
          value={
            typeof value.value === 'object' && value.value !== null
              ? JSON.stringify(value.value)
              : String(value.value ?? '')
          }
          onChange={(e) => {
            const raw = e.target.value;
            let parsed: unknown = raw;
            if (raw === 'true') parsed = true;
            else if (raw === 'false') parsed = false;
            else if (raw !== '' && !Number.isNaN(Number(raw)) && /^-?\d+(\.\d+)?$/.test(raw)) parsed = Number(raw);
            onChange({ sourceType: 'const', value: parsed });
          }}
          placeholder="输入常量值..."
          className={`w-full rounded-lg border border-slate-200 bg-white px-2.5 ${compact ? 'py-1' : 'py-1.5'} font-mono text-xs focus:border-blue-500 focus:outline-none`}
        />
      )}

      {value.sourceType === 'select' && (
        <input
          value={value.path}
          onChange={(e) => onChange({ sourceType: 'select', path: e.target.value })}
          placeholder="例如：request.body.userId 或 steps.build_sso.output.ssoUrl"
          className={`w-full rounded-lg border border-slate-200 bg-white px-2.5 ${compact ? 'py-1' : 'py-1.5'} font-mono text-xs text-blue-700 focus:border-blue-500 focus:outline-none`}
        />
      )}

      {value.sourceType === 'template' && (
        <input
          value={value.template}
          onChange={(e) => onChange({ sourceType: 'template', template: e.target.value })}
          placeholder="例如：https://{{global.SHUJIAN_HOST}}/api/{{request.path.tenantCode}}"
          className={`w-full rounded-lg border border-slate-200 bg-white px-2.5 ${compact ? 'py-1' : 'py-1.5'} font-mono text-xs focus:border-blue-500 focus:outline-none`}
        />
      )}

      {value.sourceType === 'script' && (
        <input
          value={value.expression}
          onChange={(e) =>
            onChange({
              sourceType: 'script',
              expression: e.target.value,
              imports: value.imports,
            })
          }
          placeholder="例如：fn.upper(request.path.tenantCode)"
          className={`w-full rounded-md border border-slate-200 bg-[#f6f8fb] px-2.5 ${compact ? 'py-1' : 'py-1.5'} font-mono text-xs text-indigo-700 placeholder:text-slate-400 focus:border-[#3b82f6] focus:bg-white focus:outline-none`}
        />
      )}

      {value.sourceType === 'object' && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
          {Object.entries(value.properties || {}).map(([k, spec]) => (
            <div key={k} className="rounded-md border border-slate-200 bg-white p-2">
              <div className="mb-1 flex items-center justify-between">
                <span className="font-mono text-[11px] font-semibold text-slate-800">{k}</span>
                <button
                  type="button"
                  onClick={() => {
                    const nextProps = { ...value.properties };
                    delete nextProps[k];
                    onChange({ sourceType: 'object', properties: nextProps });
                  }}
                  className="text-slate-400 hover:text-red-500"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
              <ParamMappingEditor
                value={spec}
                onChange={(nextChild) =>
                  onChange({
                    sourceType: 'object',
                    properties: { ...value.properties, [k]: nextChild },
                  })
                }
                variables={variables}
                scriptModules={scriptModules}
                jsPackages={jsPackages}
                compact
                depth={depth + 1}
              />
            </div>
          ))}
          <div className="flex gap-1.5">
            <input
              value={newPropKey}
              onChange={(e) => setNewPropKey(e.target.value)}
              placeholder="新增输出字段名..."
              className="flex-1 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px]"
            />
            <button
              type="button"
              onClick={() => {
                if (!newPropKey.trim()) return;
                onChange({
                  sourceType: 'object',
                  properties: {
                    ...value.properties,
                    [newPropKey.trim()]: { sourceType: 'const', value: '' },
                  },
                });
                setNewPropKey('');
              }}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-3 w-3" />
              加字段
            </button>
          </div>
        </div>
      )}

      {value.sourceType === 'array' && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
          <ParamMappingEditor
            label="源数组 (source)"
            value={value.source}
            onChange={(nextSrc) => onChange({ ...value, source: nextSrc })}
            variables={variables}
            scriptModules={scriptModules}
            jsPackages={jsPackages}
            compact
            depth={depth + 1}
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              value={value.itemAlias || 'item'}
              onChange={(e) => onChange({ ...value, itemAlias: e.target.value })}
              placeholder="itemAlias"
              className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px]"
            />
            <input
              value={value.indexAlias || 'index'}
              onChange={(e) => onChange({ ...value, indexAlias: e.target.value })}
              placeholder="indexAlias"
              className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px]"
            />
          </div>
          <ParamMappingEditor
            label="元素映射 (itemMapping)"
            value={value.itemMapping}
            onChange={(nextItem) => onChange({ ...value, itemMapping: nextItem })}
            variables={variables}
            scriptModules={scriptModules}
            jsPackages={jsPackages}
            compact
            depth={depth + 1}
          />
        </div>
      )}
    </div>
  );
}
