import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Search } from 'lucide-react';
import { apiRequest } from '@/app/core/http/client';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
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
import type { ExecutionSummaryDto } from '@/app/shared/types/apicenter';

const SOURCE_LABELS: Record<string, string> = {
  gateway: '网关调用',
  debug: '在线调试',
  manual: '手动触发',
  cron: '定时调度',
};

const STATUS_LABELS: Record<string, string> = {
  succeeded: '成功',
  failed: '失败',
  running: '运行中',
  cancelled: '已取消',
  timed_out: '超时',
  skipped: '已跳过',
};

const STATUS_FILTER_OPTIONS = [
  { value: '', label: '全部状态' },
  { value: 'succeeded', label: '成功' },
  { value: 'failed', label: '失败' },
];

const TIME_RANGE_OPTIONS = [
  { value: 'all', label: '全部时间' },
  { value: '1h', label: '近 1 小时' },
  { value: 'today', label: '今天' },
  { value: '7d', label: '近 7 天' },
];

type TimeRange = 'all' | '1h' | 'today' | '7d';

function computeSinceIso(range: TimeRange): string | null {
  const now = new Date();
  if (range === '1h') return new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  if (range === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    return start.toISOString();
  }
  if (range === '7d') return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  return null;
}

export function ExecutionsPage() {
  const navigate = useNavigate();
  const [executions, setExecutions] = useState<ExecutionSummaryDto[]>([]);
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [timeRange, setTimeRange] = useState<TimeRange>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams();
        qs.set('pageSize', '100');
        if (keyword.trim()) qs.set('keyword', keyword.trim());
        if (statusFilter) qs.set('status', statusFilter);
        const since = computeSinceIso(timeRange);
        if (since) qs.set('since', since);
        const res = await apiRequest<{ items: ExecutionSummaryDto[] }>(`/executions?${qs.toString()}`);
        if (active) setExecutions(res.items);
      } catch (e) {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      } finally {
        if (active) setLoading(false);
      }
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [keyword, statusFilter, timeRange]);

  return (
    <div className="flex h-full w-full flex-col bg-card">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-4">
        <div className="flex items-center gap-2.5">
          <h1 className="text-sm font-semibold whitespace-nowrap text-foreground">运行回放</h1>
          <Badge variant="secondary" className="font-mono tabular-nums">
            {executions.length} 条
          </Badge>
        </div>

        <div className="flex shrink-0 items-center gap-2 text-xs">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索编排名称、编码或 Trace ID"
              className="w-60 pl-8"
            />
          </div>

          <SelectField
            value={statusFilter}
            onValueChange={setStatusFilter}
            options={STATUS_FILTER_OPTIONS}
            ariaLabel="按状态筛选"
            className="w-28"
          />

          <SelectField
            value={timeRange}
            onValueChange={(v) => setTimeRange(v as TimeRange)}
            options={TIME_RANGE_OPTIONS}
            ariaLabel="按时间筛选"
            className="w-28"
          />
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-auto">
        {loading ? (
          <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
            正在加载运行记录...
          </div>
        ) : executions.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
            暂无匹配的运行记录
          </div>
        ) : (
          <Table>
            <TableHeader className="sticky top-0 z-10 bg-muted/80 backdrop-blur-xs">
              <TableRow>
                <TableHead className="px-4 text-muted-foreground">编排</TableHead>
                <TableHead className="px-4 text-muted-foreground">状态</TableHead>
                <TableHead className="px-4 text-muted-foreground">触发方式</TableHead>
                <TableHead className="px-4 text-muted-foreground">耗时</TableHead>
                <TableHead className="px-4 text-muted-foreground">Trace ID</TableHead>
                <TableHead className="px-4 text-muted-foreground">开始时间</TableHead>
                <TableHead className="px-4 text-right text-muted-foreground">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {executions.map((e) => (
                <TableRow
                  key={e.executionId}
                  onClick={() => navigate(`/executions/${e.executionId}`)}
                  className="cursor-pointer"
                >
                  <TableCell className="px-4 py-2.5">
                    <div className="font-semibold text-foreground">{e.flowName}</div>
                    <div className="font-mono text-[11px] text-muted-foreground">{e.flowCode}</div>
                  </TableCell>
                  <TableCell className="px-4 py-2.5">
                    <Badge variant={e.status === 'succeeded' ? 'success' : 'destructive'}>
                      {STATUS_LABELS[e.status] ?? e.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="px-4 py-2.5 text-muted-foreground">
                    {SOURCE_LABELS[e.triggerSource] ?? e.triggerSource}
                  </TableCell>
                  <TableCell className="px-4 py-2.5 font-mono text-foreground tabular-nums">
                    {e.durationMs} ms
                  </TableCell>
                  <TableCell className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                    {e.traceId}
                  </TableCell>
                  <TableCell className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                    {new Date(e.startedAt).toLocaleString('zh-CN', { hour12: false })}
                  </TableCell>
                  <TableCell className="px-4 py-2.5 text-right" onClick={(ev) => ev.stopPropagation()}>
                    <Button
                      variant="secondary"
                      size="xs"
                      nativeButton={false}
                      render={<Link to={`/executions/${e.executionId}`} />}
                      className="text-primary"
                    >
                      回放
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
