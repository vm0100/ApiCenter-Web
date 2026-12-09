import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Code2, Package, Play, Plus, Save, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { LightCodeBlock, LightCodeEditor } from '../components/common/LightCodeEditor';
import type { JsPackageDto, ScriptModuleDto } from '../types/apicenter';

function extractModuleExports(code?: string): string[] {
  if (!code) return [];
  const names = new Set<string>();
  const exportsBlock = /module\.exports\s*=\s*\{([^}]+)\}/m.exec(code);
  if (exportsBlock) {
    for (const part of exportsBlock[1].split(',')) {
      const key = part.split(':')[0]?.trim();
      if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) names.add(key);
    }
  }
  const propAssign = /(?:module\.)?exports\.([A-Za-z_$][A-Za-z0-9_$]*)\s*=/g;
  let m: RegExpExecArray | null;
  while ((m = propAssign.exec(code)) !== null) {
    names.add(m[1]);
  }
  return Array.from(names);
}

export function ScriptsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const tab = location.pathname.includes('/packages') ? 'packages' : 'modules';

  const [modules, setModules] = useState<ScriptModuleDto[]>([]);
  const [packages, setPackages] = useState<JsPackageDto[]>([]);
  const [selectedModId, setSelectedModId] = useState<string | null>(null);
  const [editCode, setEditCode] = useState('');
  const [editDts, setEditDts] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [testExport, setTestExport] = useState('');
  const [testArgs, setTestArgs] = useState('[{"userId":"U10086"},"secret_key",900]');
  const [testOutput, setTestOutput] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showNewMod, setShowNewMod] = useState(false);
  const [newMod, setNewMod] = useState({ moduleCode: '', name: '', description: '' });

  const [showNewPkg, setShowNewPkg] = useState(false);
  const [newPkg, setNewPkg] = useState({
    packageName: '',
    defaultAlias: '',
    version: '1.0.0',
    bundleCode: 'module.exports = { hello: (n) => "Hello " + n };',
  });

  const loadAll = async () => {
    const [mRes, pkgList] = await Promise.all([
      apiRequest<{ items: ScriptModuleDto[] }>('/script-modules?pageSize=100'),
      apiRequest<JsPackageDto[]>('/js-packages'),
    ]);
    setModules(mRes.items);
    setPackages(pkgList);
    if (!selectedModId && mRes.items.length > 0) {
      await selectModule(mRes.items[0]);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectModule = async (m: ScriptModuleDto) => {
    setSelectedModId(m.moduleId);
    let detail = m;
    if (m.code === undefined) {
      detail = await apiRequest<ScriptModuleDto>(`/script-modules/${m.moduleId}`);
    }
    const exportsList = extractModuleExports(detail.code);
    setEditCode(detail.code ?? '');
    setEditDts(detail.dtsContent ?? '');
    setEditDesc(detail.description ?? '');
    setTestExport(exportsList[0] ?? 'run');
    setTestOutput(null);
  };

  const selectedMod = modules.find((m) => m.moduleId === selectedModId) ?? null;

  const handleSaveModule = async () => {
    if (!selectedMod) return;
    setErrorMsg(null);
    try {
      const updated = await apiRequest<ScriptModuleDto>(`/script-modules/${selectedMod.moduleId}`, {
        method: 'PUT',
        ifMatch: selectedMod.rowVersion,
        body: {
          name: selectedMod.name,
          groupName: selectedMod.groupName,
          description: editDesc,
          code: editCode,
          dtsContent: editDts || null,
          deps: selectedMod.deps,
        },
      });
      setNotice(`模块 ${updated.moduleCode} 已保存并全流程热生效（影响 ${updated.referenceCount} 处引用）`);
      await loadAll();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleTestModule = async () => {
    if (!selectedMod || !testExport) return;
    setErrorMsg(null);
    try {
      const args = JSON.parse(testArgs || '[]');
      const res = await apiRequest(`/script-modules/${selectedMod.moduleId}/test`, {
        method: 'POST',
        body: { exportName: testExport, args, codeOverride: editCode },
      });
      setTestOutput(JSON.stringify(res, null, 2));
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : '参数 JSON 无效');
    }
  };

  const handleCreateModule = async () => {
    if (!newMod.moduleCode.trim()) return;
    try {
      const created = await apiRequest<ScriptModuleDto>('/script-modules', {
        method: 'POST',
        body: {
          moduleCode: newMod.moduleCode.trim(),
          name: newMod.name.trim() || newMod.moduleCode.trim(),
          description: newMod.description,
          code: `function run(input) {\n  return { ok: true, input };\n}\n\nmodule.exports = { run };`,
        },
      });
      setShowNewMod(false);
      setNewMod({ moduleCode: '', name: '', description: '' });
      await loadAll();
      await selectModule(created);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleDeleteModule = async (m: ScriptModuleDto) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/script-modules/${m.moduleId}`, { method: 'DELETE' });
      setSelectedModId(null);
      loadAll();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleCreatePkg = async () => {
    if (!newPkg.packageName.trim() || !newPkg.defaultAlias.trim()) return;
    await apiRequest('/js-packages', {
      method: 'POST',
      body: {
        ...newPkg,
        moduleFormat: 'cjs',
      },
    });
    setShowNewPkg(false);
    loadAll();
  };

  const togglePkg = async (p: JsPackageDto) => {
    await apiRequest(`/js-packages/${p.packageId}/enabled`, {
      method: 'PATCH',
      body: { enabled: !p.enabled },
    });
    loadAll();
  };

  const deletePkg = async (p: JsPackageDto) => {
    await apiRequest(`/js-packages/${p.packageId}`, { method: 'DELETE' });
    loadAll();
  };

  return (
    <div className="flex h-full w-full flex-col bg-white">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 px-4">
        <div className="flex items-center gap-4">
          <h1 className="text-sm font-semibold text-slate-900">共享脚本库</h1>
          <div className="flex rounded-md border border-slate-200 bg-[#f8fafc] p-0.5 text-xs">
            <button
              onClick={() => navigate('/scripts/modules')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium ${
                tab === 'modules' ? 'bg-white text-[#2563eb] shadow-2xs' : 'text-slate-600'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              脚本模块 ({modules.length})
            </button>
            <button
              onClick={() => navigate('/scripts/packages')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium ${
                tab === 'packages' ? 'bg-white text-[#2563eb] shadow-2xs' : 'text-slate-600'
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              第三方 JS 包 ({packages.length})
            </button>
          </div>
        </div>
        <button
          onClick={() => (tab === 'modules' ? setShowNewMod(true) : setShowNewPkg(true))}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#2563eb] px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
        >
          <Plus className="h-3.5 w-3.5" />
          {tab === 'modules' ? '新建脚本模块' : '导入 JS 包'}
        </button>
      </header>

      {notice && (
        <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-1.5 text-xs text-emerald-700">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="border-b border-rose-200 bg-rose-50 px-4 py-1.5 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      {tab === 'modules' ? (
        /* Full-Height IDE 3-Column Split */
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left Module Tree List */}
          <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-[#fbfcfe]">
            <div className="border-b border-slate-200 px-3 py-2 text-[11px] font-semibold text-slate-500">
              模块目录 ({modules.length})
            </div>
            <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
              {modules.map((m) => {
                const active = m.moduleId === selectedModId;
                const exportsList = extractModuleExports(m.code);
                return (
                  <div
                    key={m.moduleId}
                    onClick={() => selectModule(m)}
                    className={`cursor-pointer px-3 py-2.5 transition-colors ${
                      active
                        ? 'border-l-2 border-l-[#2563eb] bg-blue-50/70'
                        : 'border-l-2 border-l-transparent bg-white hover:bg-[#f8fbff]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-xs font-semibold text-slate-900">
                        {m.moduleCode}
                      </span>
                      <span className="shrink-0 text-[10.5px] text-slate-400 tabular-nums">
                        引用 {m.referenceCount}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-slate-500">{m.name}</div>
                    {exportsList.length > 0 && (
                      <div className="mt-1 truncate font-mono text-[10.5px] text-blue-600/85">
                        {exportsList.map((ex) => `.${ex}()`).join(' · ')}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>

          {/* Center Full-Height Light Code Editor */}
          {selectedMod ? (
            <>
              <section className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white">
                <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-[#fbfcfe] px-4">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="font-mono text-xs font-semibold text-[#2563eb]">
                      {selectedMod.moduleCode}
                    </span>
                    <span className="text-slate-300">/</span>
                    <input
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      placeholder="模块说明..."
                      className="min-w-0 flex-1 bg-transparent text-xs text-slate-600 focus:text-slate-900 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[11px] text-slate-400">v{selectedMod.rowVersion}</span>
                    <button
                      onClick={() => handleDeleteModule(selectedMod)}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1 text-xs text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      删除
                    </button>
                    <button
                      onClick={handleSaveModule}
                      className="inline-flex items-center gap-1 rounded-md bg-[#2563eb] px-3 py-1 text-xs font-medium text-white hover:bg-blue-700"
                    >
                      <Save className="h-3.5 w-3.5" />
                      保存并热生效
                    </button>
                  </div>
                </div>

                <div className="flex min-h-0 flex-1 flex-col p-3">
                  <LightCodeEditor
                    value={editCode}
                    onChange={setEditCode}
                    headerTitle="CommonJS 模块源码 (module.exports · fn.* · global.*)"
                    language="JavaScript"
                    fillHeight
                  />
                </div>
              </section>

              {/* Right Full-Height Test Runner & .d.ts Split */}
              <aside className="flex w-88 shrink-0 flex-col border-l border-slate-200 bg-[#fbfcfe]">
                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3.5 space-y-4 text-xs">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-slate-800">导出函数独立试跑</h3>
                      <button
                        onClick={handleTestModule}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700"
                      >
                        <Play className="h-3 w-3" />
                        执行试跑
                      </button>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-500">导出函数名</label>
                      <input
                        value={testExport}
                        onChange={(e) => setTestExport(e.target.value)}
                        list="script-export-candidates"
                        placeholder="例如：run"
                        className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                      />
                      <datalist id="script-export-candidates">
                        {extractModuleExports(editCode).map((ex) => (
                          <option key={ex} value={ex} />
                        ))}
                      </datalist>
                    </div>
                    <LightCodeEditor
                      value={testArgs}
                      onChange={setTestArgs}
                      headerTitle="入参数组 (JSON Array)"
                      language="JSON"
                      rows={4}
                    />
                    {testOutput && (
                      <LightCodeBlock
                        title="试跑返回结果"
                        tone="success"
                        language="JSON"
                        code={testOutput}
                        maxHeightClass="max-h-56"
                      />
                    )}
                  </div>

                  <div className="flex min-h-[180px] flex-1 flex-col border-t border-slate-200 pt-3">
                    <LightCodeEditor
                      value={editDts}
                      onChange={setEditDts}
                      headerTitle="TypeScript 类型声明 (.d.ts)"
                      language="TypeScript"
                      fillHeight
                    />
                  </div>
                </div>
              </aside>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
              请选择或新建脚本模块
            </div>
          )}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto bg-[#f8fafc] p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {packages.map((p) => (
              <div key={p.packageId} className="flex flex-col rounded-lg border border-slate-200 bg-white p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-sm font-semibold text-slate-900">{p.packageName}</span>
                    <span className="ml-2 font-mono text-[11px] text-slate-400">v{p.version}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      onClick={() => togglePkg(p)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                        p.enabled
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                      }`}
                    >
                      {p.enabled ? '已启用' : '已停用'}
                    </button>
                    <button
                      onClick={() => deletePkg(p)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="删除 JS 包"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="mt-1 text-slate-500">
                  默认别名：<code className="font-mono text-[#2563eb]">{p.defaultAlias}</code>
                </div>
                <p className="mt-1 mb-3 text-slate-600">{p.description}</p>
                <LightCodeBlock
                  title="Bundle Info"
                  language="JSON"
                  code={
                    p.bundleCode ??
                    JSON.stringify(
                      {
                        format: p.moduleFormat,
                        sizeBytes: p.sizeBytes,
                        sha256: p.codeSha256,
                      },
                      null,
                      2,
                    )
                  }
                  maxHeightClass="max-h-36"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {showNewMod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-lg text-xs">
            <h2 className="text-sm font-semibold text-slate-900">新建共享脚本模块</h2>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block font-medium text-slate-700">moduleCode（合法 JS 标识符）*</label>
                <input
                  value={newMod.moduleCode}
                  onChange={(e) => setNewMod((p) => ({ ...p, moduleCode: e.target.value }))}
                  placeholder="signatureUtils"
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">模块名称</label>
                <input
                  value={newMod.name}
                  onChange={(e) => setNewMod((p) => ({ ...p, name: e.target.value }))}
                  placeholder="签名工具"
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-700">说明</label>
                <input
                  value={newMod.description}
                  onChange={(e) => setNewMod((p) => ({ ...p, description: e.target.value }))}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setShowNewMod(false)}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                onClick={handleCreateModule}
                className="rounded-md bg-[#2563eb] px-3.5 py-1.5 font-medium text-white hover:bg-blue-700"
              >
                创建
              </button>
            </div>
          </div>
        </div>
      )}

      {showNewPkg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-lg text-xs">
            <h2 className="text-sm font-semibold text-slate-900">导入托管第三方 JS 单文件包</h2>
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={newPkg.packageName}
                  onChange={(e) => setNewPkg((p) => ({ ...p, packageName: e.target.value }))}
                  placeholder="packageName"
                  className="rounded-md border border-slate-200 px-2.5 py-1.5 font-mono"
                />
                <input
                  value={newPkg.defaultAlias}
                  onChange={(e) => setNewPkg((p) => ({ ...p, defaultAlias: e.target.value }))}
                  placeholder="defaultAlias"
                  className="rounded-md border border-slate-200 px-2.5 py-1.5 font-mono"
                />
                <input
                  value={newPkg.version}
                  onChange={(e) => setNewPkg((p) => ({ ...p, version: e.target.value }))}
                  placeholder="1.0.0"
                  className="rounded-md border border-slate-200 px-2.5 py-1.5 font-mono"
                />
              </div>
              <LightCodeEditor
                value={newPkg.bundleCode}
                onChange={(v) => setNewPkg((p) => ({ ...p, bundleCode: v }))}
                headerTitle="Bundle Code"
                language="JavaScript"
                rows={9}
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setShowNewPkg(false)}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                onClick={handleCreatePkg}
                className="rounded-md bg-[#2563eb] px-3.5 py-1.5 font-medium text-white hover:bg-blue-700"
              >
                导入
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
