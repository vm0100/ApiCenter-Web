import { useEffect, useRef, useState } from 'react';
import { listConnections, listConnectorDescriptors } from '@/app/modules/connections/api';
import { listJsPackages, listScriptModules } from '@/app/modules/scripts/api';
import { listVariables } from '@/app/modules/variables/api';
import { toast } from '@/app/shared/lib/toast';
import type {
  ConnectionDto,
  ConnectorDescriptor,
  FlowGroupDto,
  GlobalVariableDto,
  JsPackageDto,
  NodeDescriptorDto,
  ScriptModuleDto,
} from '@/app/shared/types/apicenter';
import { listFlowGroups, listNodeDescriptors } from '../api';

export type RightPanelMode = 'palette' | 'config' | null;

export interface UseFlowEditorResourcesOptions {
  rightMode: RightPanelMode;
  pendingTrigger: boolean;
  settingsOpen: boolean;
}

export interface FlowEditorResources {
  nodeDescriptors: NodeDescriptorDto[];
  loadingDescriptors: boolean;
  globalVars: GlobalVariableDto[];
  connections: ConnectionDto[];
  connectorDescriptors: ConnectorDescriptor[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  groupTree: FlowGroupDto[];
}

export function useFlowEditorResources({
  rightMode,
  pendingTrigger,
  settingsOpen,
}: UseFlowEditorResourcesOptions): FlowEditorResources {
  const [nodeDescriptors, setNodeDescriptors] = useState<NodeDescriptorDto[]>([]);
  const [loadingDescriptors, setLoadingDescriptors] = useState(false);
  const [globalVars, setGlobalVars] = useState<GlobalVariableDto[]>([]);
  const [connections, setConnections] = useState<ConnectionDto[]>([]);
  const [connectorDescriptors, setConnectorDescriptors] = useState<ConnectorDescriptor[]>([]);
  const [scriptModules, setScriptModules] = useState<ScriptModuleDto[]>([]);
  const [jsPackages, setJsPackages] = useState<JsPackageDto[]>([]);
  const [groupTree, setGroupTree] = useState<FlowGroupDto[]>([]);

  const descriptorsRequestedRef = useRef(false);
  const configAssetsRequestedRef = useRef(false);

  useEffect(() => {
    let active = true;
    listConnectorDescriptors()
      .then((list) => {
        if (active) setConnectorDescriptors(list);
      })
      .catch(() => {
        // Fallback to built-in icon visuals when descriptor endpoint is unavailable
      });
    listConnections({ pageSize: 100 })
      .then((res) => {
        if (active) setConnections(res.items);
      })
      .catch((e) => {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (rightMode !== 'palette' && rightMode !== 'config') return;
    if (descriptorsRequestedRef.current) return;
    descriptorsRequestedRef.current = true;
    setLoadingDescriptors(true);
    listNodeDescriptors()
      .then((descriptors) => {
        setNodeDescriptors(descriptors);
      })
      .catch((e) => {
        descriptorsRequestedRef.current = false;
        toast.error(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        setLoadingDescriptors(false);
      });
  }, [rightMode]);

  useEffect(() => {
    if (rightMode !== 'config' || pendingTrigger) return;
    if (configAssetsRequestedRef.current) return;
    configAssetsRequestedRef.current = true;
    Promise.all([
      listVariables({ pageSize: 100 }),
      listConnections({ pageSize: 100 }),
      listScriptModules({ pageSize: 100 }),
      listJsPackages(),
    ])
      .then(([vRes, cRes, mRes, pkgList]) => {
        setGlobalVars(vRes.items);
        setConnections(cRes.items);
        setScriptModules(mRes.items);
        setJsPackages(pkgList);
      })
      .catch((e) => {
        configAssetsRequestedRef.current = false;
        toast.error(e instanceof Error ? e.message : String(e));
      });
  }, [rightMode, pendingTrigger]);

  useEffect(() => {
    if (rightMode !== 'palette') return;
    let active = true;
    listConnections({ pageSize: 100 })
      .then((res) => {
        if (active) setConnections(res.items);
      })
      .catch((e) => {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, [rightMode]);

  useEffect(() => {
    if (!settingsOpen) return;
    let active = true;
    listFlowGroups()
      .then((tree) => {
        if (active) setGroupTree(tree);
      })
      .catch((e) => {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, [settingsOpen]);

  return {
    nodeDescriptors,
    loadingDescriptors,
    globalVars,
    connections,
    connectorDescriptors,
    scriptModules,
    jsPackages,
    groupTree,
  };
}
