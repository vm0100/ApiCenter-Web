import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { Code2, Loader2, RotateCcw, Undo2, Workflow, X } from 'lucide-react';
import {
  discardFlowDraft,
  getFlowVersionDiff,
  getFlowVersionSnapshot,
  listFlowVersions,
  rollbackFlowVersion,
  type FlowVersionSnapshotDto,
} from '../api';
import { LightCodeBlock } from '@/app/shared/components/editor/LightCodeEditor';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/shared/components/ui/dialog';
import { LeftResizeHandle, useResizablePanelWidth } from '@/app/shared/components/ui/resize-handle';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import { Tabs, TabsList, TabsTrigger } from '@/app/shared/components/ui/tabs';
import { findAnyNodeInDsl } from '@/app/shared/lib/flowUtils';
import { toast } from '@/app/shared/lib/toast';
import type { FlowVersionDiffDto, FlowVersionDto } from '@/app/shared/types/apicenter';
import { FlowCanvas } from '../components/canvas/FlowCanvas';
import { FlowVersionDiffView, type VersionEntry } from '../components/FlowVersionDiffView';
import { useFlowWorkspaceContext } from '../components/layout/FlowWorkspaceLayout';

export function FlowVersionsPage() {
  const { id } = useParams<{ id: string }>();
  const workspace = useFlowWorkspaceContext()!;
  const { flow, loadingFlow, refreshFlow } = workspace;

  const [versions, setVersions] = useState<FlowVersionDto[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(true);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const initializedFlowIdRef = useRef<string | null>(null);

  const [versionSnapshot, setVersionSnapshot] = useState<FlowVersionSnapshotDto | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [previewMode, setPreviewMode] = useState<'canvas' | 'json'>('canvas');
  const [previewNodeId, setPreviewNodeId] = useState<string | null>(null);

  const [diffResult, setDiffResult] = useState<FlowVersionDiffDto | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);

  const [rollingBack, setRollingBack] = useState<number | null>(null);
  const [discardingDraft, setDiscardingDraft] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const {
    width: inspectorWidth,
    dragging: inspectorDragging,
    handleResizeStart: startResizeInspector,
    stepWidth: stepInspectorWidth,
  } = useResizablePanelWidth({
    initialWidth: 380,
    minWidth: 360,
    maxWidth: 900,
    viewportMargin: 380,
  });

  const reloadAfterMutation = async () => {
    if (!id) return;
    setLoadingVersions(true);
    try {
      const [nextFlow, vRes] = await Promise.all([refreshFlow(), listFlowVersions(id, 100)]);
      setVersions(vRes.items);
      const allKeys: string[] = [
        ...(nextFlow?.hasDraftVersion ? ['draft'] : []),
        ...vRes.items.map((v) => String(v.version)),
      ];
      setSelectedKeys(allKeys.length > 0 ? [allKeys[0]] : []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingVersions(false);
    }
  };

  useEffect(() => {
    if (!id) return;
    let active = true;
    initializedFlowIdRef.current = null;
    setVersions([]);
    setSelectedKeys([]);
    setVersionSnapshot(null);
    setDiffResult(null);
    setPreviewNodeId(null);
    setLoadingVersions(true);

    listFlowVersions(id, 100)
      .then((vRes) => {
        if (active) setVersions(vRes.items);
      })
      .catch((e) => {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setLoadingVersions(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  const entries = useMemo<VersionEntry[]>(() => {
    if (!flow) return [];
    const list: VersionEntry[] = [];
    if (flow.hasDraftVersion) {
      list.push({
        key: 'draft',
        label: '当前草稿',
        comment: '编辑中的未发布版本',
        timestamp: flow.updatedAt,
        isLive: false,
        isDraft: true,
        versionNum: Number.MAX_SAFE_INTEGER,
      });
    }
    for (const v of versions) {
      list.push({
        key: String(v.version),
        label: `v${v.version}`,
        comment: v.changeComment || '版本发布',
        timestamp: v.publishedAt,
        isLive: flow.isPublished && flow.publishedVersion === v.version,
        isDraft: false,
        versionNum: v.version,
      });
    }
    return list;
  }, [flow, versions]);

  useEffect(() => {
    if (!id || loadingFlow || loadingVersions || !flow) return;
    if (initializedFlowIdRef.current === id) return;
    initializedFlowIdRef.current = id;
    setSelectedKeys(entries.length > 0 ? [entries[0].key] : []);
  }, [id, loadingFlow, loadingVersions, flow, entries]);

  const singleEntry = useMemo<VersionEntry | null>(() => {
    if (selectedKeys.length !== 1) return null;
    return entries.find((e) => e.key === selectedKeys[0]) ?? null;
  }, [selectedKeys, entries]);

  const comparedPair = useMemo<{ from: VersionEntry; to: VersionEntry } | null>(() => {
    if (selectedKeys.length !== 2) return null;
    const a = entries.find((e) => e.key === selectedKeys[0]);
    const b = entries.find((e) => e.key === selectedKeys[1]);
    if (!a || !b) return null;
    return a.versionNum <= b.versionNum ? { from: a, to: b } : { from: b, to: a };
  }, [selectedKeys, entries]);

  useEffect(() => {
    if (!id || !singleEntry) {
      setVersionSnapshot(null);
      setPreviewNodeId(null);
      return;
    }
    let active = true;
    setLoadingSnapshot(true);
    setPreviewNodeId(null);
    getFlowVersionSnapshot(id, singleEntry.key)
      .then((res) => {
        if (active) setVersionSnapshot(res);
      })
      .catch((e) => {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setLoadingSnapshot(false);
      });
    return () => {
      active = false;
    };
  }, [id, singleEntry]);

  useEffect(() => {
    if (!id || !comparedPair) {
      setDiffResult(null);
      return;
    }
    let active = true;
    setLoadingDiff(true);
    getFlowVersionDiff(id, comparedPair.from.key, comparedPair.to.key)
      .then((res) => {
        if (active) setDiffResult(res);
      })
      .catch((e) => {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setLoadingDiff(false);
      });
    return () => {
      active = false;
    };
  }, [id, comparedPair]);

  const handleClickVersion = (key: string) => {
    setSelectedKeys((prev) => {
      if (prev.includes(key)) {
        return prev.filter((k) => k !== key);
      }
      if (prev.length < 2) {
        return [...prev, key];
      }
      return [prev[1], key];
    });
  };

  const handleRollback = async (versionNum: number) => {
    if (!id) return;
    setRollingBack(versionNum);
    try {
      await rollbackFlowVersion(id, versionNum, 'both');
      toast.success(`已还原到 v${versionNum} 并生效`);
      await reloadAfterMutation();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setRollingBack(null);
    }
  };

  const canDiscardDraft = Boolean(flow?.hasDraftVersion && versions.length > 0);
  const restoreTargetVersion = flow?.publishedVersion ?? versions[0]?.version ?? null;

  const handleDiscardDraft = async () => {
    if (!id) return;
    setDiscardingDraft(true);
    try {
      await discardFlowDraft(id);
      setConfirmDiscardOpen(false);
      toast.success(
        restoreTargetVersion != null
          ? `已撤销当前草稿，已恢复至 v${restoreTargetVersion}`
          : '已撤销当前草稿',
      );
      await reloadAfterMutation();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setDiscardingDraft(false);
    }
  };

  const inspectedNode = useMemo(
    () =>
      versionSnapshot && previewNodeId
        ? findAnyNodeInDsl(versionSnapshot.dsl, previewNodeId)
        : null,
    [versionSnapshot, previewNodeId],
  );

  const isLoadingList = loadingFlow || loadingVersions;

  const leftHint =
    selectedKeys.length === 0
      ? '点选查看'
      : selectedKeys.length === 1
        ? '再选 1 项对比'
        : '点击已选项取消';

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden bg-card text-foreground">
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <section className="flex w-[272px] shrink-0 flex-col border-r border-border bg-muted/20">
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-border px-3.5 text-xs">
            <span className="font-semibold text-foreground">
              {isLoadingList ? '全部版本' : `全部版本 (${entries.length})`}
            </span>
            <span className="text-[11px] text-muted-foreground">{leftHint}</span>
          </div>

          <ScrollArea className="min-h-0 flex-1">
            <div className="divide-y divide-border/60">
              {isLoadingList ? (
                <div className="flex items-center justify-center gap-1.5 py-12 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>正在加载版本记录...</span>
                </div>
              ) : entries.length === 0 ? (
                <div className="py-12 text-center text-xs text-muted-foreground">暂无版本记录</div>
              ) : (
                entries.map((entry) => {
                  const isSelected = selectedKeys.includes(entry.key);
                  const roleLabel =
                    selectedKeys.length === 1 && isSelected
                      ? '查看中'
                      : comparedPair?.from.key === entry.key
                        ? '基准'
                        : comparedPair?.to.key === entry.key
                          ? '目标'
                          : null;

                  return (
                    <button
                      key={entry.key}
                      type="button"
                      onClick={() => handleClickVersion(entry.key)}
                      className={`w-full px-3.5 py-3 text-left text-xs transition-colors ${
                        isSelected
                          ? 'bg-primary/8 ring-1 ring-inset ring-primary/30'
                          : 'bg-card hover:bg-muted/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="font-mono font-semibold text-foreground">{entry.label}</span>
                          {entry.isLive && (
                            <Badge variant="success" className="h-4 px-1 text-[10px]">
                              生效中
                            </Badge>
                          )}
                        </div>
                        {roleLabel && (
                          <span className="shrink-0 text-[10.5px] font-semibold text-primary">
                            {roleLabel}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 truncate text-[11.5px] text-muted-foreground">{entry.comment}</div>
                      <div className="mt-1 font-mono text-[10.5px] text-muted-foreground/80 tabular-nums">
                        {new Date(entry.timestamp).toLocaleString('zh-CN', { hour12: false })}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </ScrollArea>
        </section>

        <section className="flex min-w-0 flex-1 flex-col overflow-hidden bg-card">
          {isLoadingList ? (
            <div className="flex flex-1 items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>正在加载发布记录...</span>
            </div>
          ) : selectedKeys.length === 0 ? (
            <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
              {entries.length === 0
                ? '尚未发布任何版本'
                : '点击左侧任意版本查看内容，再点选第二个版本即可直接对比差异'}
            </div>
          ) : null}

          {singleEntry && (
            <>
              <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-border bg-muted/30 px-4 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="font-mono font-semibold text-foreground">{singleEntry.label}</span>
                  <span className="text-border">·</span>
                  <span className="truncate text-muted-foreground">{singleEntry.comment}</span>
                  <span className="hidden shrink-0 font-mono text-[11px] text-muted-foreground/80 tabular-nums md:inline">
                    · {new Date(singleEntry.timestamp).toLocaleString('zh-CN', { hour12: false })}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Tabs value={previewMode} onValueChange={(v) => setPreviewMode(v as 'canvas' | 'json')}>
                    <TabsList>
                      <TabsTrigger value="canvas">
                        <Workflow className="h-3 w-3" />
                        流程视图
                      </TabsTrigger>
                      <TabsTrigger value="json">
                        <Code2 className="h-3 w-3" />
                        JSON 定义
                      </TabsTrigger>
                    </TabsList>
                  </Tabs>

                  {singleEntry.isDraft && canDiscardDraft && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={discardingDraft}
                      onClick={() => setConfirmDiscardOpen(true)}
                      className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                      {discardingDraft ? '撤销中...' : '撤销'}
                    </Button>
                  )}

                  {!singleEntry.isDraft && !singleEntry.isLive && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={rollingBack === singleEntry.versionNum}
                      onClick={() => handleRollback(singleEntry.versionNum)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {rollingBack === singleEntry.versionNum ? '还原中...' : '还原到此版本'}
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex min-h-0 flex-1 overflow-hidden">
                {loadingSnapshot || !versionSnapshot ? (
                  <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
                    正在加载 {singleEntry.label} 版本内容...
                  </div>
                ) : previewMode === 'canvas' ? (
                  <>
                    <div className="min-w-0 flex-1 overflow-hidden">
                      <FlowCanvas
                        dsl={versionSnapshot.dsl}
                        selectedNodeId={previewNodeId}
                        zoom={1}
                        readOnly
                        onSelectNode={(nodeId) => setPreviewNodeId(nodeId)}
                      />
                    </div>
                    {inspectedNode && (
                      <aside
                        style={{ width: `${inspectorWidth}px`, minWidth: '360px' }}
                        className="relative flex shrink-0 flex-col border-l border-border bg-card"
                      >
                        <LeftResizeHandle
                          onResizeStart={startResizeInspector}
                          onStep={stepInspectorWidth}
                          dragging={inspectorDragging}
                          currentWidth={inspectorWidth}
                          minWidth={360}
                          maxWidth={900}
                        />
                        <div className="flex h-10 shrink-0 items-center justify-between border-b border-border bg-muted/30 px-3.5 text-xs">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate font-semibold text-foreground">{inspectedNode.name}</span>
                            <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground">
                              {inspectedNode.id}
                            </span>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => setPreviewNodeId(null)}
                            title="关闭"
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        <div className="flex min-h-0 flex-1 flex-col p-3">
                          <LightCodeBlock
                            title={`${singleEntry.label} · 节点配置`}
                            language="JSON"
                            code={JSON.stringify(inspectedNode, null, 2)}
                            fillHeight
                          />
                        </div>
                      </aside>
                    )}
                  </>
                ) : (
                  <div className="flex min-h-0 flex-1 flex-col p-4">
                    <LightCodeBlock
                      title={`${singleEntry.label} 完整编排定义`}
                      language="JSON"
                      code={JSON.stringify(versionSnapshot.dsl, null, 2)}
                      fillHeight
                    />
                  </div>
                )}
              </div>
            </>
          )}

          {comparedPair && (
            <FlowVersionDiffView
              comparedPair={comparedPair}
              diffResult={diffResult}
              loadingDiff={loadingDiff}
              rollingBack={rollingBack}
              onRollback={handleRollback}
              canDiscardDraft={canDiscardDraft}
              discardingDraft={discardingDraft}
              onRequestDiscardDraft={() => setConfirmDiscardOpen(true)}
            />
          )}
        </section>
      </div>

      <Dialog open={confirmDiscardOpen} onOpenChange={setConfirmDiscardOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>撤销当前草稿版本</DialogTitle>
            <DialogDescription>
              {restoreTargetVersion != null
                ? `撤销后将丢弃「当前草稿」中所有未发布的修改，并恢复至 v${restoreTargetVersion}。此操作不可恢复。`
                : '撤销后将丢弃「当前草稿」中所有未发布的修改。此操作不可恢复。'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={discardingDraft}
              onClick={() => setConfirmDiscardOpen(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={discardingDraft}
              onClick={handleDiscardDraft}
            >
              {discardingDraft ? '撤销中...' : '确认撤销'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
