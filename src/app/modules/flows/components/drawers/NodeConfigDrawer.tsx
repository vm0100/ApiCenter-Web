import { useEffect, useMemo, useState } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import { apiRequest } from '@/app/core/http/client';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { ANCHORED_TYPES, collectAvailableVariables } from '@/app/shared/lib/flowUtils';
import { toast } from '@/app/shared/lib/toast';
import type {
  ConnectionDto,
  FlowDefinition,
  FlowNode,
  GlobalVariableDto,
  JsPackageDto,
  NodeDescriptorDto,
  ScriptModuleDto,
} from '@/app/shared/types/apicenter';
import { getNodeVisual } from '../canvas/nodeVisuals';
import {
  ConditionForm,
  EarlyReturnForm,
  ForeachForm,
  ParallelForm,
  ThrowErrorForm,
  TryCatchForm,
  WhileForm,
} from './forms/ControlFlowForms';
import {
  CacheOpForm,
  ConnectorInvokeForm,
  DbTransactionForm,
  HttpRequestForm,
} from './forms/IntegrationNodeForms';
import { ApiResponseForm, ApiTriggerForm, CronTriggerForm } from './forms/TriggerResponseForms';
import {
  JsonTransformForm,
  ListOpForm,
  VarAssignForm,
  VarDeclareForm,
} from './forms/VariableDataForms';

interface NodeConfigDrawerProps {
  dsl: FlowDefinition;
  node: FlowNode;
  nodeDescriptors: NodeDescriptorDto[];
  globalVariables: GlobalVariableDto[];
  connections: ConnectionDto[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  onUpdateNode: (nodeId: string, updater: (draft: FlowNode) => void) => void;
  onDeleteTrigger?: () => void;
  onDeleteNode?: (nodeId: string) => void;
  onClose?: () => void;
  readOnly?: boolean;
  flowName?: string;
  onChangeFlowName?: (name: string) => void;
  autoFocusFlowName?: boolean;
}

export function NodeConfigDrawer({
  dsl,
  node,
  nodeDescriptors,
  globalVariables,
  connections,
  scriptModules,
  jsPackages,
  onUpdateNode,
  onDeleteTrigger,
  onDeleteNode,
  onClose,
  readOnly = false,
  flowName,
  onChangeFlowName,
  autoFocusFlowName = false,
}: NodeConfigDrawerProps) {
  const [cronPreview, setCronPreview] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState(false);
  const [editingId, setEditingId] = useState(false);

  const nodeTypeLabel = useMemo(
    () => nodeDescriptors.find((d) => d.type === node.type)?.label ?? node.type,
    [nodeDescriptors, node.type],
  );

  const variables = useMemo(
    () => collectAvailableVariables(dsl, node.id, globalVariables),
    [dsl, node.id, globalVariables],
  );

  const isAnchored = ANCHORED_TYPES.has(node.type);
  const { Icon, bg } = getNodeVisual(node.type);

  useEffect(() => {
    setCronPreview([]);
    setEditingId(false);
  }, [node.id, node.type]);

  const mutate = (fn: (draft: FlowNode) => void) => {
    if (readOnly) return;
    onUpdateNode(node.id, fn);
  };

  const previewCron = async (expr: string) => {
    const timeZone = node.type === 'cron_trigger' ? node.config.timeZone : 'Asia/Shanghai';
    try {
      const res = await apiRequest<{ nextRuns: string[] }>('/cron-jobs/preview-next-runs', {
        method: 'POST',
        body: { cronExpression: expr, timeZone, count: 5 },
      });
      setCronPreview(res.nextRuns);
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
          <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white ${bg}`}>
            <Icon className="h-4 w-4" />
          </div>

          <div className="min-w-0 flex-1">
            {readOnly ? (
              <div className="truncate py-0.5 text-sm font-semibold text-foreground">{node.name}</div>
            ) : (
              <Input
                value={node.name}
                onChange={(e) =>
                  mutate((d) => {
                    d.name = e.target.value;
                  })
                }
                placeholder="输入步骤名称"
                className="-mx-1.5 h-7 w-[calc(100%+0.75rem)] border-transparent bg-transparent px-1.5 text-sm font-semibold text-foreground shadow-none hover:border-border focus-visible:border-ring focus-visible:bg-card"
              />
            )}

            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
              <span className="font-medium">{nodeTypeLabel}</span>
              <span aria-hidden="true">·</span>
              {!readOnly && !isAnchored && editingId ? (
                <Input
                  size="sm"
                  value={node.id}
                  autoFocus
                  onBlur={() => setEditingId(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'Escape') setEditingId(false);
                  }}
                  onChange={(e) =>
                    mutate((d) => {
                      d.id = e.target.value;
                    })
                  }
                  className="h-5 w-40 px-1.5 font-mono text-[11px]"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!readOnly && !isAnchored) {
                      setEditingId(true);
                    } else {
                      navigator.clipboard.writeText(node.id);
                      setCopiedId(true);
                      setTimeout(() => setCopiedId(false), 1200);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded px-0.5 font-mono text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                  title={!readOnly && !isAnchored ? '点击修改节点标识' : '点击复制节点标识'}
                >
                  <span>{node.id}</span>
                  {copiedId && <Check className="h-3 w-3 text-emerald-600" />}
                </button>
              )}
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
                onClick={() => onDeleteNode(node.id)}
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
          <fieldset disabled={readOnly} className="min-w-0 space-y-5 disabled:opacity-95">
            {(node.type === 'api_trigger' || node.type === 'cron_trigger') && onChangeFlowName && (
              <section className="border-b border-border/70 pb-4">
                <div className="flex items-center gap-3">
                  <Label className="w-16 shrink-0 text-muted-foreground">
                    编排名称 <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    autoFocus={autoFocusFlowName && !(flowName ?? '').trim()}
                    value={flowName ?? ''}
                    onChange={(e) => onChangeFlowName(e.target.value)}
                    placeholder="输入编排名称（唯一标识）"
                    className="min-w-0 flex-1"
                  />
                </div>
              </section>
            )}

            {node.type === 'api_trigger' && <ApiTriggerForm {...commonProps} node={node} />}
            {node.type === 'cron_trigger' && (
              <CronTriggerForm {...commonProps} node={node} cronPreview={cronPreview} />
            )}
            {node.type === 'api_response' && <ApiResponseForm {...commonProps} node={node} />}
            {node.type === 'connector_invoke' && <ConnectorInvokeForm {...commonProps} node={node} />}
            {node.type === 'http_request' && <HttpRequestForm {...commonProps} node={node} />}
            {node.type === 'db_transaction' && <DbTransactionForm {...commonProps} node={node} />}
            {node.type === 'cache_op' && <CacheOpForm {...commonProps} node={node} />}
            {node.type === 'var_declare' && <VarDeclareForm {...commonProps} node={node} />}
            {node.type === 'var_assign' && <VarAssignForm {...commonProps} node={node} />}
            {node.type === 'list_op' && <ListOpForm {...commonProps} node={node} />}
            {node.type === 'json_transform' && <JsonTransformForm {...commonProps} node={node} />}
            {node.type === 'condition' && <ConditionForm {...commonProps} node={node} />}
            {node.type === 'foreach' && <ForeachForm {...commonProps} node={node} />}
            {node.type === 'while' && <WhileForm {...commonProps} node={node} />}
            {node.type === 'parallel' && <ParallelForm {...commonProps} node={node} />}
            {node.type === 'try_catch' && <TryCatchForm {...commonProps} node={node} />}
            {node.type === 'throw_error' && <ThrowErrorForm {...commonProps} node={node} />}
            {node.type === 'early_return' && <EarlyReturnForm {...commonProps} node={node} />}
          </fieldset>
        </div>
      </ScrollArea>
    </div>
  );
}
