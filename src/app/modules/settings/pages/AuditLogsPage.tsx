import { useEffect, useState } from 'react';
import { Eye, Search } from 'lucide-react';
import { apiRequest } from '@/app/core/http/client';
import { LightCodeBlock } from '@/app/shared/components/editor/LightCodeEditor';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/app/shared/components/ui/dialog';
import { Input } from '@/app/shared/components/ui/input';
import { SelectField } from '@/app/shared/components/ui/select-field';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/app/shared/components/ui/table';
import { toast } from '@/app/shared/lib/toast';
import type { AuditLogDto } from '@/app/shared/types/apicenter';

const ENTITY_OPTIONS = [
  { value: '', label: '全部资产类型' },
  { value: 'flow', label: '服务编排' },
  { value: 'connection', label: '连接中心' },
  { value: 'connection_action', label: '连接动作' },
  { value: 'script_module', label: '脚本模块' },
  { value: 'variable', label: '全局变量' },
  { value: 'oauth_client', label: 'OAuth2 客户端' },
  { value: 'system', label: '系统参数' },
] as const;

const ENTITY_LABEL_MAP: Record<string, string> = Object.fromEntries(
  ENTITY_OPTIONS.filter((o) => o.value).map((o) => [o.value, o.label]),
);

export function AuditLogsPage() {
  const [audits, setAudits] = useState<AuditLogDto[]>([]);
  const [entityType, setEntityType] = useState('');
  const [keyword, setKeyword] = useState('');
  const [snapshotModal, setSnapshotModal] = useState<AuditLogDto | null>(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const qs = new URLSearchParams();
        qs.set('pageSize', '100');
        if (entityType) qs.set('entityType', entityType);
        if (keyword.trim()) qs.set('entityCode', keyword.trim());
        const res = await apiRequest<{ items: AuditLogDto[] }>(`/audit-logs?${qs.toString()}`);
        if (active) setAudits(res.items);
      } catch (e) {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      }
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [entityType, keyword]);

  return (
    <div className="flex h-full w-full flex-col bg-card">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-4">
        <h1 className="text-sm font-semibold whitespace-nowrap text-foreground">操作日志</h1>

        <div className="flex shrink-0 items-center gap-2 text-xs">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索资产编码..."
              className="w-56 pl-8"
            />
          </div>
          <SelectField
            value={entityType}
            onValueChange={setEntityType}
            options={ENTITY_OPTIONS}
            ariaLabel="按资产类型筛选"
            className="w-36"
          />
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-auto">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-muted/80 backdrop-blur-xs">
            <TableRow>
              <TableHead className="px-4 text-muted-foreground">时间</TableHead>
              <TableHead className="px-4 text-muted-foreground">资产类型</TableHead>
              <TableHead className="px-4 text-muted-foreground">编码</TableHead>
              <TableHead className="px-4 text-muted-foreground">动作</TableHead>
              <TableHead className="px-4 text-muted-foreground">摘要</TableHead>
              <TableHead className="px-4 text-right text-muted-foreground">快照</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {audits.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="px-4 py-12 text-center text-muted-foreground">
                  暂无操作记录
                </TableCell>
              </TableRow>
            ) : (
              audits.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                    {new Date(a.operatedAt).toLocaleString('zh-CN', { hour12: false })}
                  </TableCell>
                  <TableCell className="px-4 py-2.5">
                    <Badge variant="secondary">
                      {ENTITY_LABEL_MAP[a.entityType] ?? a.entityType}
                    </Badge>
                  </TableCell>
                  <TableCell className="px-4 py-2.5 font-mono font-medium text-foreground">
                    {a.entityCode ?? '-'}
                  </TableCell>
                  <TableCell className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                    {a.action}
                  </TableCell>
                  <TableCell className="px-4 py-2.5 text-foreground">
                    {a.detail ? (typeof a.detail === 'string' ? a.detail : JSON.stringify(a.detail)) : '-'}
                  </TableCell>
                  <TableCell className="px-4 py-2.5 text-right">
                    {a.beforeSnapshot !== null && a.beforeSnapshot !== undefined && (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => setSnapshotModal(a)}
                        className="text-primary hover:bg-primary/10 hover:text-primary"
                      >
                        <Eye className="h-3 w-3" />
                        改前快照
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={snapshotModal !== null} onOpenChange={(open) => !open && setSnapshotModal(null)}>
        <DialogContent className="h-[75vh] sm:max-w-3xl">
          {snapshotModal && (
            <>
              <DialogHeader>
                <DialogTitle>
                  改前快照：{ENTITY_LABEL_MAP[snapshotModal.entityType] ?? snapshotModal.entityType} ·{' '}
                  {snapshotModal.entityCode}
                </DialogTitle>
              </DialogHeader>
              <div className="flex min-h-0 flex-1 flex-col p-5">
                <LightCodeBlock
                  title="Before Snapshot"
                  language="JSON"
                  code={JSON.stringify(snapshotModal.beforeSnapshot, null, 2)}
                  fillHeight
                />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
