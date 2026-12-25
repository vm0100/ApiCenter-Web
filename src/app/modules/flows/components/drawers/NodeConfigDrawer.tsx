import { useCallback, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, Trash2, X } from 'lucide-react';
import { previewCronNextRuns } from '../../api';
import { ConnectorIconBadge } from '@/app/shared/components/ConnectorIconBadge';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import {
  ANCHORED_TYPES,
  collectAvailableVariables,
  findNodeLocation,
  generateDefaultNodeName,
  getSlotSteps,
} from '@/app/shared/lib/flowUtils';
import { toast } from '@/app/shared/lib/toast';
import type {
  ConnectionDto,
  ConnectorDescriptor,
  FlowDefinition,
  FlowNode,
  GlobalVariableDto,
  JsPackageDto,
  NodeDescriptorDto,
  ScriptModuleDto,
  ValidationDiagnostic,
} from '@/app/shared/types/apicenter';
import { getNodeVisual } from '../canvas/nodeVisuals';
import {
  ConditionForm,
  EarlyReturnForm,
  ForeachForm,
  LoopBreakForm,
  ParallelForm,
  ThrowErrorForm,
  TryCatchForm,
  WhileForm,
} from './forms/ControlFlowForms';
import {
  ConnectorInvokeForm,
  DbTransactionForm,
  RedisLockForm,
} from './forms/IntegrationNodeForms';
import { ApiResponseForm, ApiTriggerForm, CronTriggerForm } from './forms/TriggerResponseForms';
import { SseEmitForm } from './forms/SseNodeForms';
import {
  ListOpForm,
  VarAssignForm,
  VarDeclareForm,
} from './forms/VariableDataForms';

interface NodeConfigDrawerProps {
  dsl: FlowDefinition;
  node: FlowNode;
  nodePath?: string | null;
  diagnostics?: ValidationDiagnostic[];
  nodeDescriptors: NodeDescriptorDto[];
  globalVariables: GlobalVariableDto[];
  connections: ConnectionDto[];
  connectorDescriptors?: ConnectorDescriptor[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  onUpdateNode: (nodeId: string, updater: (draft: FlowNode) => void) => void;
  onDeleteTrigger?: () => void;
  onDeleteNode?: (nodeId: string) => void;
  onFieldBlur?: () => void;
  onClose?: () => void;
  readOnly?: boolean;
  autoFocusName?: boolean;
}

export function NodeConfigDrawer({
  dsl,
  node,
  nodePath,
  diagnostics = [],
  nodeDescriptors,
  globalVariables,
  connections,
  connectorDescriptors = [],
  scriptModules,
  jsPackages,
  onUpdateNode,
  onDeleteTrigger,
  onDeleteNode,
  onFieldBlur,
  onClose,
  readOnly = false,
  autoFocusName = false,
}: NodeConfigDrawerProps) {
  const effectiveNodePath = nodePath ?? node.id;
  const nodeIdentity = `${effectiveNodePath}:${node.type}`;
  const [cronPreviewState, setCronPreviewState] = useState<{
    key: string;
    runs: string[];
  } | null>(null);

  const cronPreview = cronPreviewState?.key === nodeIdentity ? cronPreviewState.runs : [];

  const nodeTypeLabel = useMemo(
    () => nodeDescriptors.find((d) => d.type === node.type)?.label ?? node.type,
    [nodeDescriptors, node.type],
  );

  const variables = useMemo(
    () => collectAvailableVariables(dsl, effectiveNodePath, globalVariables),
    [dsl, effectiveNodePath, globalVariables],
  );

  const isAnchored = ANCHORED_TYPES.has(node.type);
  const { Icon, bg } = getNodeVisual(node.type);

  const mutate = useCallback(
    (fn: (draft: FlowNode) => void) => {
      if (readOnly) return;
      onUpdateNode(effectiveNodePath, fn);
    },
    [readOnly, onUpdateNode, effectiveNodePath],
  );

  const previewCron = async (expr: string) => {
    const timeZone = node.type === 'cron_trigger' ? node.config.timeZone : 'Asia/Shanghai';
    try {
      const res = await previewCronNextRuns(expr, timeZone, 5);
      setCronPreviewState({ key: nodeIdentity, runs: res.nextRuns });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const commonProps = {
    dsl,
    variables,
    connections,
    scriptModules,
    jsPackages,
    readOnly,
    mutate,
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-card">
      <div className="shrink-0 border-b border-border bg-card px-4 py-3">
        <div className="flex items-start gap-2.5">
          {(() => {
            const boundConn =
              node.type === 'connector_invoke'
                ? connections.find((c) => c.code === node.config.connectionCode)
                : undefined;
            if (boundConn) {
              const boundDescriptor = connectorDescriptors.find(
                (d) => d.providerCode === boundConn.providerType,
              );
              return (
                <ConnectorIconBadge
                  providerCode={boundConn.providerType}
                  icon={boundDescriptor?.icon}
                  size="sm"
                  showTag={false}
                  className="mt-0.5"
                />
              );
            }
            return (
              <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white ${bg}`}>
                <Icon className="h-4 w-4" />
              </div>
            );
          })()}

          <div className="min-w-0 flex-1">
            {readOnly ? (
              <div className="truncate py-0.5 text-sm font-semibold text-foreground">
                {node.name.trim() ||
                  (node.type === 'api_trigger' || node.type === 'cron_trigger'
                    ? '未命名编排'
                    : '未命名步骤')}
              </div>
            ) : (
              <Input
                autoFocus={autoFocusName && !node.name.trim()}
                value={node.name}
                onChange={(e) =>
                  mutate((d) => {
                    d.name = e.target.value;
                  })
                }
                onBlur={() => {
                  if (!node.name.trim()) {
                    let fallbackName: string;
                    if (isAnchored) {
                      fallbackName = generateDefaultNodeName(nodeTypeLabel, []);
                    } else {
                      const loc = findNodeLocation(dsl, effectiveNodePath);
                      const siblings = loc
                        ? (getSlotSteps(dsl, loc.parentNodeId, loc.slot) ?? dsl.steps)
                        : dsl.steps;
                      const otherSiblings = loc
                        ? siblings.filter((_, idx) => idx !== loc.index)
                        : siblings;
                      const baseName =
                        node.type === 'connector_invoke'
                          ? (connections.find((c) => c.code === node.config.connectionCode)?.name ?? nodeTypeLabel)
                          : nodeTypeLabel;
                      fallbackName = generateDefaultNodeName(baseName, otherSiblings);
                    }
                    mutate((d) => {
                      d.name = fallbackName;
                    });
                  }
                  onFieldBlur?.();
                }}
                placeholder={
                  node.type === 'api_trigger' || node.type === 'cron_trigger'
                    ? '输入编排名称'
                    : '输入步骤名称'
                }
                className="-mx-1.5 h-7 w-[calc(100%+0.75rem)] border-transparent bg-transparent px-1.5 text-sm font-semibold text-foreground shadow-none hover:border-border focus-visible:border-ring focus-visible:bg-card"
              />
            )}

            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
              <span className="font-medium">{nodeTypeLabel}</span>
              {readOnly && <Badge variant="secondary">只读</Badge>}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            {node.type === 'cron_trigger' && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => previewCron(node.config.cronExpression)}
                className="text-primary hover:bg-primary/10 hover:text-primary"
                title="预览未来 5 次触发时间"
              >
                预览触发
              </Button>
            )}
            {!readOnly && (node.type === 'api_trigger' || node.type === 'cron_trigger') && onDeleteTrigger && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={onDeleteTrigger}
                className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                title="删除触发节点并重新选择触发方式"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
            {!readOnly && !isAnchored && onDeleteNode && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => onDeleteNode(effectiveNodePath)}
                className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                title="删除此节点"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
            {onClose && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={onClose}
                className="text-muted-foreground hover:text-foreground"
                title="关闭"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="px-4 py-4 text-xs">
          <fieldset
            disabled={readOnly}
            onBlurCapture={(e) => {
              if (
                !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
              ) {
                return;
              }
              if (
                e.relatedTarget instanceof Element &&
                e.relatedTarget.closest('[role="dialog"], [role="listbox"]')
              ) {
                return;
              }
              onFieldBlur?.();
            }}
            className="min-w-0 space-y-5 disabled:opacity-95"
          >
            {node.type === 'api_trigger' && (
              <ApiTriggerForm key={`${node.type}:${readOnly}`} {...commonProps} node={node} />
            )}
            {node.type === 'cron_trigger' && (
              <CronTriggerForm {...commonProps} node={node} cronPreview={cronPreview} />
            )}
            {node.type === 'api_response' && (
              <ApiResponseForm
                {...commonProps}
                node={node}
                isSseMode={dsl.trigger.type === 'api_trigger' && dsl.trigger.config.responseMode === 'sse'}
              />
            )}
            {node.type === 'sse_emit' && <SseEmitForm {...commonProps} node={node} />}
            {node.type === 'connector_invoke' && <ConnectorInvokeForm {...commonProps} node={node} />}
            {node.type === 'db_transaction' && <DbTransactionForm {...commonProps} node={node} />}
            {node.type === 'redis_lock' && <RedisLockForm {...commonProps} node={node} />}
            {node.type === 'var_declare' && (
              <VarDeclareForm key={`${node.type}:${readOnly}`} {...commonProps} node={node} />
            )}
            {node.type === 'var_assign' && <VarAssignForm {...commonProps} node={node} />}
            {node.type === 'list_op' && <ListOpForm {...commonProps} node={node} />}
            {node.type === 'condition' && <ConditionForm {...commonProps} node={node} />}
            {node.type === 'foreach' && <ForeachForm {...commonProps} node={node} />}
            {node.type === 'while' && <WhileForm {...commonProps} node={node} />}
            {node.type === 'loop_break' && <LoopBreakForm />}
            {node.type === 'parallel' && <ParallelForm {...commonProps} node={node} />}
            {node.type === 'try_catch' && <TryCatchForm />}
            {node.type === 'throw_error' && <ThrowErrorForm {...commonProps} node={node} />}
            {node.type === 'early_return' && <EarlyReturnForm {...commonProps} node={node} />}
          </fieldset>
        </div>
      </ScrollArea>

      {diagnostics.length > 0 && (() => {
        const hasError = diagnostics.some((d) => d.severity === 'error');
        return (
          <div
            className={`max-h-36 shrink-0 overflow-y-auto border-t px-4 py-2.5 text-[11.5px] leading-relaxed ${
              hasError
                ? 'border-rose-200 bg-rose-50/90 text-rose-800'
                : 'border-amber-200 bg-amber-50/90 text-amber-800'
            }`}
          >
            <div className="mb-1 flex items-center gap-1.5 font-semibold">
              {hasError ? (
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              )}
              <span>节点校验{hasError ? '存在错误' : '提示'} ({diagnostics.length})</span>
            </div>
            <ul className="list-disc space-y-0.5 pl-4">
              {diagnostics.map((d, idx) => (
                <li key={`${d.code}:${d.fieldPath ?? ''}:${idx}`}>{d.message}</li>
              ))}
            </ul>
          </div>
        );
      })()}
    </div>
  );
}
