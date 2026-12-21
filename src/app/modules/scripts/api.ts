import { apiRequest } from '@/app/core/http/client';
import type {
  JsPackageDto,
  ScriptGroupDto,
  ScriptImportRef,
  ScriptModuleDep,
  ScriptModuleDto,
  ScriptTestResponseDto,
  ScriptTypingsResponseDto,
} from '@/app/shared/types/apicenter';

export function listScriptGroups(): Promise<ScriptGroupDto[]> {
  return apiRequest<ScriptGroupDto[]>('/script-groups');
}

export function createScriptGroup(name: string): Promise<ScriptGroupDto> {
  return apiRequest<ScriptGroupDto>('/script-groups', {
    method: 'POST',
    body: { name },
  });
}

export function listScriptModules(params?: {
  pageSize?: number;
  groupName?: string;
  keyword?: string;
}): Promise<{ items: ScriptModuleDto[] }> {
  const qs = new URLSearchParams();
  qs.set('pageSize', String(params?.pageSize ?? 100));
  if (params?.groupName) qs.set('groupName', params.groupName);
  if (params?.keyword) qs.set('keyword', params.keyword);
  return apiRequest<{ items: ScriptModuleDto[] }>(`/script-modules?${qs.toString()}`);
}

export function getScriptModule(moduleId: string): Promise<ScriptModuleDto> {
  return apiRequest<ScriptModuleDto>(`/script-modules/${moduleId}`);
}

export function createScriptModule(payload: {
  moduleCode: string;
  name: string;
  groupName: string;
  description?: string | null;
  code?: string;
  deps?: ScriptModuleDep[];
}): Promise<ScriptModuleDto> {
  return apiRequest<ScriptModuleDto>('/script-modules', {
    method: 'POST',
    body: payload,
  });
}

export function updateScriptModule(
  moduleId: string,
  payload: {
    name?: string;
    groupName?: string;
    description?: string | null;
    code?: string;
    dtsContent?: string | null;
    deps?: ScriptModuleDep[];
  },
  rowVersion: number,
): Promise<ScriptModuleDto> {
  return apiRequest<ScriptModuleDto>(`/script-modules/${moduleId}`, {
    method: 'PUT',
    ifMatch: rowVersion,
    body: payload,
  });
}

export function deleteScriptModule(moduleId: string): Promise<void> {
  return apiRequest<void>(`/script-modules/${moduleId}`, { method: 'DELETE' });
}

export function testScriptModule(
  moduleId: string,
  payload: {
    exportName: string;
    args: unknown[];
    codeOverride?: string;
    depsOverride?: ScriptModuleDep[];
  },
): Promise<ScriptTestResponseDto> {
  return apiRequest<ScriptTestResponseDto>(`/script-modules/${moduleId}/test`, {
    method: 'POST',
    body: payload,
  });
}

export function listJsPackages(params?: {
  keyword?: string;
  enabled?: boolean;
}): Promise<JsPackageDto[]> {
  const qs = new URLSearchParams();
  if (params?.keyword) qs.set('keyword', params.keyword);
  if (typeof params?.enabled === 'boolean') qs.set('enabled', String(params.enabled));
  const query = qs.toString();
  return apiRequest<JsPackageDto[]>(query ? `/js-packages?${query}` : '/js-packages');
}

export function createJsPackage(payload: {
  packageName: string;
  defaultAlias: string;
  version: string;
  moduleFormat?: 'cjs' | 'esm';
  bundleCode: string;
  description?: string | null;
}): Promise<JsPackageDto> {
  return apiRequest<JsPackageDto>('/js-packages', {
    method: 'POST',
    body: payload,
  });
}

export function updateJsPackage(
  packageId: string,
  payload: {
    version: string;
    defaultAlias: string;
    description?: string | null;
    bundleCode: string;
  },
): Promise<JsPackageDto> {
  return apiRequest<JsPackageDto>(`/js-packages/${packageId}`, {
    method: 'PUT',
    body: payload,
  });
}

export function setJsPackageEnabled(packageId: string, enabled: boolean): Promise<JsPackageDto> {
  return apiRequest<JsPackageDto>(`/js-packages/${packageId}/enabled`, {
    method: 'PATCH',
    body: { enabled },
  });
}

export function deleteJsPackage(packageId: string): Promise<void> {
  return apiRequest<void>(`/js-packages/${packageId}`, { method: 'DELETE' });
}

export function fetchScriptTypings(payload: {
  mode: 'expression' | 'script_module';
  imports: ScriptImportRef[];
}): Promise<ScriptTypingsResponseDto> {
  return apiRequest<ScriptTypingsResponseDto>('/scripts/typings', {
    method: 'POST',
    body: {
      mode: payload.mode,
      imports: payload.imports.map((item) =>
        item.type === 'script_module'
          ? { type: 'script_module', moduleCode: item.moduleCode }
          : {
              type: 'js_package',
              packageName: item.packageName,
              ...(item.alias ? { alias: item.alias } : {}),
            },
      ),
    },
  });
}
