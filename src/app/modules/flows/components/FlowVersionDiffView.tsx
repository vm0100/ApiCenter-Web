import { GitCompare, RotateCcw, Undo2 } from 'lucide-react';
import { LightCodeBlock } from '@/app/shared/components/editor/LightCodeEditor';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Card, CardContent, CardHeader } from '@/app/shared/components/ui/card';
import { ScrollArea } from '@/app/shared/components/ui/scroll-area';
import type { FlowVersionDiffDto } from '@/app/shared/types/apicenter';

export interface VersionEntry {
  key: string;
  label: string;
  comment: string;
  timestamp: string;
  isLive: boolean;
  isDraft: boolean;
  versionNum: number;
}

interface FlowVersionDiffViewProps {
  comparedPair: { from: VersionEntry; to: VersionEntry };
  diffResult: FlowVersionDiffDto | null;
  loadingDiff: boolean;
  rollingBack: number | null;
  onRollback: (versionNum: number) => void;
  canDiscardDraft?: boolean;
  discardingDraft?: boolean;
  onRequestDiscardDraft?: () => void;
}

export function FlowVersionDiffView({
  comparedPair,
  diffResult,
  loadingDiff,
  rollingBack,
  onRollback,
  canDiscardDraft,
  discardingDraft,
  onRequestDiscardDraft,
}: FlowVersionDiffViewProps) {
  const rollbackCandidates = [comparedPair.from, comparedPair.to].filter((e) => !e.isDraft && !e.isLive);
  const includesDraft = comparedPair.from.isDraft || comparedPair.to.isDraft;
  const showDiscardDraft = Boolean(includesDraft && canDiscardDraft && onRequestDiscardDraft);

  return (
    <>
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-border bg-muted/30 px-4 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <GitCompare className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="font-semibold text-foreground">版本差异对比</span>
          <span className="text-border">·</span>
          <span className="font-mono text-muted-foreground">
            {comparedPair.from.label} → {comparedPair.to.label}
          </span>
          {diffResult && (
            <>
              <span className="text-border">·</span>
              <div className="flex shrink-0 items-center gap-1.5 font-mono tabular-nums">
                <Badge variant="success">+{diffResult.addedCount} 新增</Badge>
                <Badge variant="warning">~{diffResult.modifiedCount} 修改</Badge>
                <Badge variant="destructive">-{diffResult.removedCount} 删除</Badge>
              </div>
            </>
          )}
        </div>

        {(showDiscardDraft || rollbackCandidates.length > 0) && (
          <div className="flex shrink-0 items-center gap-2">
            {showDiscardDraft && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={discardingDraft}
                onClick={onRequestDiscardDraft}
                className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <Undo2 className="h-3.5 w-3.5" />
                {discardingDraft ? '撤销中...' : '撤销'}
              </Button>
            )}
            {rollbackCandidates.map((cand) => (
              <Button
                key={cand.key}
                type="button"
                variant="outline"
                size="sm"
                disabled={rollingBack === cand.versionNum}
                onClick={() => onRollback(cand.versionNum)}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {rollingBack === cand.versionNum ? '还原中...' : `还原到 ${cand.label}`}
              </Button>
            ))}
          </div>
        )}
      </div>

      {loadingDiff ? (
        <div className="flex min-h-0 flex-1 items-center justify-center text-xs text-muted-foreground">
          正在比对 {comparedPair.from.label} → {comparedPair.to.label}...
        </div>
      ) : !diffResult || diffResult.nodes.length === 0 ? (
        <div className="flex min-h-0 flex-1 items-center justify-center text-xs text-muted-foreground">
          {comparedPair.from.label} 与 {comparedPair.to.label} 节点结构完全一致
        </div>
      ) : diffResult.nodes.length === 1 ? (
        <div className="flex min-h-0 flex-1 flex-col p-4">
          {(() => {
            const d = diffResult.nodes[0];
            const bothSides = Boolean(d.beforeNode && d.afterNode);
            return (
              <Card size="sm" className="flex min-h-0 flex-1 flex-col gap-2.5">
                <CardHeader className="flex shrink-0 flex-row items-center justify-between">
                  <div className="font-semibold text-foreground">
                    {d.nodeName}{' '}
                    <span className="font-mono font-normal text-muted-foreground">
                      ({d.nodeId} · {d.nodeType})
                    </span>
                  </div>
                  <Badge
                    variant={
                      d.changeKind === 'added'
                        ? 'success'
                        : d.changeKind === 'removed'
                          ? 'destructive'
                          : 'warning'
                    }
                    className="font-mono uppercase"
                  >
                    {d.changeKind}
                  </Badge>
                </CardHeader>
                <CardContent
                  className={`grid min-h-0 flex-1 gap-3 ${bothSides ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}
                >
                  {d.beforeNode && (
                    <LightCodeBlock
                      title={`${comparedPair.from.label} (Before)`}
                      tone="error"
                      code={JSON.stringify(d.beforeNode, null, 2)}
                      fillHeight
                    />
                  )}
                  {d.afterNode && (
                    <LightCodeBlock
                      title={`${comparedPair.to.label} (After)`}
                      tone="success"
                      code={JSON.stringify(d.afterNode, null, 2)}
                      fillHeight
                    />
                  )}
                </CardContent>
              </Card>
            );
          })()}
        </div>
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-3 p-4">
            {diffResult.nodes.map((d) => {
              const bothSides = Boolean(d.beforeNode && d.afterNode);
              return (
                <Card key={d.nodeId} size="sm" className="gap-2.5">
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div className="font-semibold text-foreground">
                      {d.nodeName}{' '}
                      <span className="font-mono font-normal text-muted-foreground">
                        ({d.nodeId} · {d.nodeType})
                      </span>
                    </div>
                    <Badge
                      variant={
                        d.changeKind === 'added'
                          ? 'success'
                          : d.changeKind === 'removed'
                            ? 'destructive'
                            : 'warning'
                      }
                      className="font-mono uppercase"
                    >
                      {d.changeKind}
                    </Badge>
                  </CardHeader>
                  <CardContent className={`grid gap-3 ${bothSides ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                    {d.beforeNode && (
                      <LightCodeBlock
                        title={`${comparedPair.from.label} (Before)`}
                        tone="error"
                        code={JSON.stringify(d.beforeNode, null, 2)}
                      />
                    )}
                    {d.afterNode && (
                      <LightCodeBlock
                        title={`${comparedPair.to.label} (After)`}
                        tone="success"
                        code={JSON.stringify(d.afterNode, null, 2)}
                      />
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </ScrollArea>
      )}
    </>
  );
}
