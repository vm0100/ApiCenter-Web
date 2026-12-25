import { useMemo } from 'react';
import { Clock, Globe, Loader2, X } from 'lucide-react';
import { Button } from '@/app/shared/components/ui/button';
import { LeftResizeHandle, useResizablePanelWidth } from '@/app/shared/components/ui/resize-handle';
import type {
  ConnectionDto,
  ConnectorDescriptor,
  DragSource,
  DropTarget,
  FlowDefinition,
  FlowNode,
  FlowNodeType,
  GlobalVariableDto,
  JsPackageDto,
  NodeDescriptorDto,
  ScriptModuleDto,
  ValidationDiagnostic,
} from '@/app/shared/types/apicenter';
import type { RightPanelMode } from '../../hooks/useFlowEditorResources';
import { NodePalettePanel } from '../canvas/NodePalettePanel';
import { NodeConfigDrawer } from '../drawers/NodeConfigDrawer';

const DRAWER_WIDTH_STORAGE_KEY = 'apicenter_flow_drawer_width';

export interface FlowEditorRightPanelProps {
  canvasReady: boolean;
  dsl: FlowDefinition | null;
  isEditing: boolean;
  pendingTrigger: boolean;
  rightMode: RightPanelMode;
  selectedNode: FlowNode | null;
  selectedNodeId: string | null;
  diagnostics: ValidationDiagnostic[];
  nodeDescriptors: NodeDescriptorDto[];
  loadingDescriptors: boolean;
  globalVariables: GlobalVariableDto[];
  connections: ConnectionDto[];
  connectorDescriptors?: ConnectorDescriptor[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  activeInsertTarget: DropTarget | null;
  autoFocusName: boolean;
  onPickNode: (nodeType: FlowNodeType) => void;
  onPickConnection: (conn: ConnectionDto) => void;
  onSetDraggingSource: (src: DragSource | null) => void;
  onSelectTriggerType: (triggerType: 'api' | 'cron') => void;
  onUpdateNode: (nodeId: string, updater: (node: FlowNode) => void) => void;
  onDeleteTrigger: () => void;
  onDeleteNode: (nodeId: string) => void;
  onFieldBlur: () => void;
  onClose: () => void;
}

export function FlowEditorRightPanel({
  canvasReady,
  dsl,
  isEditing,
  pendingTrigger,
  rightMode,
  selectedNode,
  selectedNodeId,
  diagnostics,
  nodeDescriptors,
  loadingDescriptors,
  globalVariables,
  connections,
  connectorDescriptors = [],
  scriptModules,
  jsPackages,
  activeInsertTarget,
  autoFocusName,
  onPickNode,
  onPickConnection,
  onSetDraggingSource,
  onSelectTriggerType,
  onUpdateNode,
  onDeleteTrigger,
  onDeleteNode,
  onFieldBlur,
  onClose,
}: FlowEditorRightPanelProps) {
  const {
    width: drawerWidth,
    dragging: drawerDragging,
    handleResizeStart: startResizeDrawer,
    stepWidth: stepDrawerWidth,
  } = useResizablePanelWidth({
    initialWidth: 500,
    minWidth: 380,
    maxWidth: 1080,
    viewportMargin: 240,
    storageKey: DRAWER_WIDTH_STORAGE_KEY,
  });

  const triggerDescriptors = useMemo(
    () => nodeDescriptors.filter((d) => d.type === 'api_trigger' || d.type === 'cron_trigger'),
    [nodeDescriptors],
  );

  const showPalette = canvasReady && dsl !== null && isEditing && !pendingTrigger && rightMode === 'palette';
  const showTriggerPicker = canvasReady && dsl !== null && pendingTrigger && rightMode === 'config';
  const showConfig = canvasReady && dsl !== null && !pendingTrigger && rightMode === 'config' && selectedNode !== null;

  if (!dsl || (!showPalette && !showTriggerPicker && !showConfig)) {
    return null;
  }

  return (
    <aside
      style={{ width: `${drawerWidth}px`, minWidth: '380px' }}
      className="relative flex h-full shrink-0 flex-col border-l border-border bg-card"
    >
      <LeftResizeHandle
        onResizeStart={startResizeDrawer}
        onStep={stepDrawerWidth}
        dragging={drawerDragging}
        currentWidth={drawerWidth}
        minWidth={380}
        maxWidth={1080}
      />

      {showPalette && (
        <>
          <div className="flex h-10 shrink-0 items-center justify-between border-b border-border bg-muted/40 px-3.5">
            <span className="text-xs font-semibold text-foreground">选择节点</span>
            <Button type="button" variant="ghost" size="icon-xs" onClick={onClose} title="关闭">
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
          {loadingDescriptors && nodeDescriptors.length === 0 ? (
            <div className="flex flex-1 items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>正在加载节点目录...</span>
            </div>
          ) : (
            <NodePalettePanel
              dsl={dsl}
              descriptors={nodeDescriptors}
              connections={connections}
              connectorDescriptors={connectorDescriptors}
              activeInsertTarget={activeInsertTarget}
              onPickNode={onPickNode}
              onPickConnection={onPickConnection}
              onSetDraggingSource={onSetDraggingSource}
            />
          )}
        </>
      )}

      {showTriggerPicker && (
        <>
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
            <span className="text-sm font-semibold text-foreground">选择触发方式</span>
            <Button type="button" variant="ghost" size="icon-xs" onClick={onClose} title="关闭">
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
            {loadingDescriptors && triggerDescriptors.length === 0 ? (
              <div className="flex items-center justify-center gap-1.5 py-12 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>正在加载触发方式...</span>
              </div>
            ) : (
              triggerDescriptors.map((desc) => {
                const isApi = desc.type === 'api_trigger';
                return (
                  <button
                    key={desc.type}
                    type="button"
                    onClick={() => onSelectTriggerType(isApi ? 'api' : 'cron')}
                    className={
                      isApi
                        ? 'group flex w-full items-start gap-3.5 rounded-lg border border-border bg-card p-4 text-left transition-all hover:border-primary hover:bg-primary/5'
                        : 'group flex w-full items-start gap-3.5 rounded-lg border border-border bg-card p-4 text-left transition-all hover:border-amber-500 hover:bg-amber-50/40'
                    }
                  >
                    <div
                      className={
                        isApi
                          ? 'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground'
                          : 'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-600 text-white'
                      }
                    >
                      {isApi ? <Globe className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div
                        className={
                          isApi
                            ? 'text-[13px] font-semibold text-foreground group-hover:text-primary'
                            : 'text-[13px] font-semibold text-foreground group-hover:text-amber-700'
                        }
                      >
                        {desc.label}
                      </div>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                        {desc.description}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </>
      )}

      {showConfig && selectedNode && (
        <NodeConfigDrawer
          dsl={dsl}
          node={selectedNode}
          nodePath={selectedNodeId}
          diagnostics={diagnostics}
          nodeDescriptors={nodeDescriptors}
          globalVariables={globalVariables}
          connections={connections}
          connectorDescriptors={connectorDescriptors}
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          onUpdateNode={onUpdateNode}
          onDeleteTrigger={onDeleteTrigger}
          onDeleteNode={onDeleteNode}
          autoFocusName={autoFocusName}
          onFieldBlur={onFieldBlur}
          onClose={onClose}
          readOnly={!isEditing}
        />
      )}
    </aside>
  );
}
