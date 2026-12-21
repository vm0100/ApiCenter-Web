import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Activity, ChevronLeft, Pencil, Plus, Save } from 'lucide-react';
import {
  createConnectionAction,
  deleteConnectionAction,
  getConnection,
  invalidateConnectorExtensionCaches,
  listAvailableConnectionActions,
  listConnectorDescriptors,
  testConnection,
  updateConnection,
  updateConnectionAction,
} from '../api';
import { ConnectionActionsSection } from '@/app/modules/connections/components/ConnectionActionsSection';
import { ConnectionServiceSection } from '@/app/modules/connections/components/ConnectionServiceSection';
import {
  HttpApiActionSheet,
  type HttpApiActionPayload,
} from '@/app/modules/connections/components/HttpApiActionSheet';
import { ConnectorIconBadge } from '@/app/shared/components/ConnectorIconBadge';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Card, CardContent } from '@/app/shared/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/shared/components/ui/dialog';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/app/shared/components/ui/tabs';
import { Textarea } from '@/app/shared/components/ui/textarea';
import { getConnectionProviderVisual } from '@/app/shared/lib/connectionVisuals';
import { toast } from '@/app/shared/lib/toast';
import type {
  ConnectionActionDto,
  ConnectionDto,
  ConnectorActionSummary,
  ConnectorDescriptor,
  SecretFieldPatch,
} from '@/app/shared/types/apicenter';

export function ConnectionDetailPage() {
  const { connectionId } = useParams<{ connectionId: string }>();
  const navigate = useNavigate();

  const [conn, setConn] = useState<ConnectionDto | null>(null);
  const [descriptors, setDescriptors] = useState<ConnectorDescriptor[]>([]);
  const [draftConfig, setDraftConfig] = useState<Record<string, unknown>>({});
  const [secretPatchMode, setSecretPatchMode] = useState<Record<string, SecretFieldPatch>>({});
  const [actions, setActions] = useState<ConnectionActionDto[]>([]);
  const [availableActions, setAvailableActions] = useState<ConnectorActionSummary[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);

  const [activeTab, setActiveTab] = useState<'service' | 'actions'>('service');
  const [editingService, setEditingService] = useState(false);

  const [showBasicModal, setShowBasicModal] = useState(false);
  const [basicForm, setBasicForm] = useState({ name: '', groupName: '', description: '' });
  const [basicErrors, setBasicErrors] = useState<{ name?: string }>({});

  const [apiSheetOpen, setApiSheetOpen] = useState(false);
  const [editingAction, setEditingAction] = useState<ConnectionActionDto | null>(null);

  const loadDetail = useCallback(
    async (isActive: () => boolean = () => true) => {
      if (!connectionId) return;
      setLoadFailed(false);
      try {
        const [detail, descList] = await Promise.all([
          getConnection(connectionId),
          listConnectorDescriptors().catch(() => [] as ConnectorDescriptor[]),
        ]);
        if (!isActive()) return;
        setConn(detail);
        setDescriptors(descList);
        setDraftConfig({ ...(detail.config ?? {}) });
        setBasicForm({
          name: detail.name,
          groupName: detail.groupName,
          description: detail.description ?? '',
        });
        setActions(detail.actions ?? []);
        try {
          const avail = await listAvailableConnectionActions(detail.code, true);
          if (isActive()) setAvailableActions(avail);
        } catch {
          if (isActive()) setAvailableActions([]);
        }
      } catch (e) {
        if (!isActive()) return;
        setLoadFailed(true);
        toast.error(e instanceof Error ? e.message : String(e));
      }
    },
    [connectionId],
  );

  useEffect(() => {
    let active = true;
    void loadDetail(() => active);
    return () => {
      active = false;
    };
  }, [loadDetail]);

  const handleProbe = async () => {
    if (!conn) return;
    try {
      const res = await testConnection(conn.connectionId);
      if (res.succeeded) {
        toast.success(`探活成功 (${res.latencyMs}ms)`);
      } else {
        toast.error(`探活失败：${res.message || '未知错误'}`);
      }
      loadDetail();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSaveBasic = async () => {
    if (!conn) return;
    if (!basicForm.name.trim()) {
      setBasicErrors({ name: '请输入连接名称' });
      return;
    }
    setBasicErrors({});
    try {
      await updateConnection(
        conn.connectionId,
        {
          name: basicForm.name.trim(),
          groupName: basicForm.groupName.trim(),
          tags: conn.tags,
          config: conn.config ?? {},
          description: basicForm.description.trim(),
          enabled: conn.enabled,
        },
        conn.rowVersion,
      );
      setShowBasicModal(false);
      toast.success('基础信息已更新');
      loadDetail();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSaveServiceConfig = async () => {
    if (!conn) return;
    try {
      await updateConnection(
        conn.connectionId,
        {
          name: conn.name,
          groupName: conn.groupName,
          tags: conn.tags,
          config: draftConfig,
          secrets: secretPatchMode,
          description: conn.description ?? '',
          enabled: conn.enabled,
        },
        conn.rowVersion,
      );
      setEditingService(false);
      setSecretPatchMode({});
      invalidateConnectorExtensionCaches(conn.code);
      toast.success('服务配置已保存');
      loadDetail();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSaveHttpApiAction = async (
    payload: HttpApiActionPayload,
    editingActionId: string | null,
  ) => {
    if (!conn) return;
    try {
      if (editingActionId) {
        await updateConnectionAction(conn.connectionId, editingActionId, {
          name: payload.name,
          description: payload.description,
          spec: payload.spec,
        });
        toast.success('API 动作已更新');
      } else {
        await createConnectionAction(conn.connectionId, {
          actionCode: payload.actionCode,
          name: payload.name,
          description: payload.description,
          actionKind: 'http_api',
          spec: payload.spec,
          inputSchema: { type: 'object', properties: {} },
          outputSchema: { type: 'object', properties: {} },
        });
        toast.success('API 动作已创建');
      }
      await loadDetail();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      throw e;
    }
  };

  const handleDeleteAction = async (act: ConnectionActionDto) => {
    if (!conn) return;
    try {
      await deleteConnectionAction(conn.connectionId, act.actionId);
      toast.success(`已删除动作「${act.name}」`);
      loadDetail();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const descriptor = useMemo(
    () => (conn ? descriptors.find((d) => d.providerCode === conn.providerType) ?? null : null),
    [conn, descriptors],
  );

  if (!conn) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-background text-xs text-muted-foreground">
        {loadFailed ? '加载连接详情失败' : '正在加载连接详情...'}
      </div>
    );
  }

  const visual = getConnectionProviderVisual(conn.providerType);
  const healthy = Boolean(conn.health?.healthy);
  const latencyMs = conn.health?.lastLatencyMs;
  const secretKeys = descriptor
    ? descriptor.secretFields.map((f) => f.key)
    : conn.kind === 'http'
      ? ['bearerToken']
      : ['password'];
  const actionCount = Math.max(availableActions.length, actions.length);
  const canCreateHttpApi = conn.kind === 'http' && descriptor?.actionDiscoveryMode !== 'Static';

  return (
    <div className="flex h-full w-full flex-col bg-background">
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-border bg-card px-4 text-xs">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon-xs"
            onClick={() => navigate('/connections')}
            className="rounded-full"
            title="返回连接中心"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <Link to="/connections" className="text-muted-foreground hover:text-foreground">
            连接中心
          </Link>
          <span className="text-border">/</span>
          <span className="font-semibold text-foreground">连接详情</span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
        <Card className="shrink-0">
          <CardContent className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3.5">
                <ConnectorIconBadge providerCode={conn.providerType} icon={descriptor?.icon} />
                <div className="min-w-0">
                  <div className="text-[11px] text-muted-foreground">连接名称</div>
                  <div className="truncate text-base font-semibold text-foreground">{conn.name}</div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Button type="button" variant="outline" onClick={handleProbe}>
                  <Activity className="h-3.5 w-3.5 text-emerald-600" />
                  实时探活
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setBasicErrors({});
                    setShowBasicModal(true);
                  }}
                >
                  <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                  修改基础信息
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 border-t border-border pt-3 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">连接器类型：</span>
                <span className="text-foreground">{descriptor?.displayName ?? visual.label}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">连接编码：</span>
                <span className="font-mono text-foreground">{conn.code}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">状态：</span>
                <Badge variant={healthy ? 'success' : 'secondary'}>
                  {healthy ? `已连接${latencyMs ? ` (${latencyMs}ms)` : ''}` : '未探活'}
                </Badge>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">更新时间：</span>
                <span className="font-mono text-foreground tabular-nums">
                  {new Date(conn.updatedAt).toLocaleString('zh-CN', { hour12: false })}
                </span>
              </div>
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="shrink-0 text-muted-foreground">备注：</span>
                <span className="truncate text-foreground">{conn.description || '--'}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="flex min-h-0 flex-1 flex-col gap-0 py-0">
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as 'service' | 'actions')}
            className="flex min-h-0 flex-1 flex-col gap-0"
          >
            <div className="flex h-11 shrink-0 items-center justify-between border-b border-border px-5">
              <TabsList variant="line" className="h-full gap-5">
                <TabsTrigger value="service">服务信息</TabsTrigger>
                <TabsTrigger value="actions">动作目录 ({actionCount})</TabsTrigger>
              </TabsList>

              <div className="flex items-center gap-2">
                {activeTab === 'service' &&
                  (!editingService ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setDraftConfig({ ...(conn.config ?? {}) });
                        setSecretPatchMode({});
                        setEditingService(true);
                      }}
                      className="border-primary text-primary hover:bg-primary/5 hover:text-primary"
                    >
                      编辑
                    </Button>
                  ) : (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setDraftConfig({ ...(conn.config ?? {}) });
                          setSecretPatchMode({});
                          setEditingService(false);
                        }}
                      >
                        取消
                      </Button>
                      <Button type="button" size="sm" onClick={handleSaveServiceConfig}>
                        <Save className="h-3.5 w-3.5" />
                        保存
                      </Button>
                    </>
                  ))}

                {activeTab === 'actions' && canCreateHttpApi && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setEditingAction(null);
                      setApiSheetOpen(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    新增 API
                  </Button>
                )}
              </div>
            </div>

            <TabsContent value="service" className="flex-1 p-5">
              <ConnectionServiceSection
                conn={conn}
                descriptor={descriptor}
                editing={editingService}
                draftConfig={draftConfig}
                onDraftConfigChange={setDraftConfig}
                secretKeys={secretKeys}
                secretPatchMode={secretPatchMode}
                onSecretPatchModeChange={setSecretPatchMode}
              />
            </TabsContent>

            <TabsContent value="actions" className="flex-1 p-5">
              <ConnectionActionsSection
                conn={conn}
                actions={actions}
                availableActions={availableActions}
                onEditAction={(act) => {
                  setEditingAction(act);
                  setApiSheetOpen(true);
                }}
                onDeleteAction={handleDeleteAction}
              />
            </TabsContent>
          </Tabs>
        </Card>
      </div>

      <HttpApiActionSheet
        open={apiSheetOpen}
        onOpenChange={setApiSheetOpen}
        editingAction={editingAction}
        onSave={handleSaveHttpApiAction}
      />

      <Dialog open={showBasicModal} onOpenChange={setShowBasicModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>修改基础信息</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 px-5 py-4">
            <div className="space-y-1.5">
              <Label>
                连接名称 <span className="text-destructive">*</span>
              </Label>
              <Input
                value={basicForm.name}
                aria-invalid={Boolean(basicErrors.name)}
                onChange={(e) => {
                  setBasicForm((p) => ({ ...p, name: e.target.value }));
                  if (basicErrors.name) setBasicErrors({});
                }}
              />
              {basicErrors.name && <p className="text-[11px] text-destructive">{basicErrors.name}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>分组</Label>
              <Input
                value={basicForm.groupName}
                onChange={(e) => setBasicForm((p) => ({ ...p, groupName: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>备注</Label>
              <Textarea
                value={basicForm.description}
                onChange={(e) => setBasicForm((p) => ({ ...p, description: e.target.value }))}
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setShowBasicModal(false)}>
              取消
            </Button>
            <Button type="button" onClick={handleSaveBasic}>
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
