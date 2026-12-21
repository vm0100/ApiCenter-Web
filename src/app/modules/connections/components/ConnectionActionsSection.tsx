import { Pencil, Plug, Trash2 } from 'lucide-react';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/app/shared/components/ui/table';
import type {
  ConnectionActionDto,
  ConnectionDto,
  ConnectorActionSummary,
} from '@/app/shared/types/apicenter';

interface ConnectionActionsSectionProps {
  conn: ConnectionDto;
  actions: ConnectionActionDto[];
  availableActions?: ConnectorActionSummary[];
  onEditAction: (action: ConnectionActionDto) => void;
  onDeleteAction: (action: ConnectionActionDto) => void;
}

const METHOD_BADGE_VARIANT: Record<string, 'info' | 'success' | 'warning' | 'destructive' | 'secondary'> = {
  GET: 'info',
  POST: 'success',
  PUT: 'warning',
  PATCH: 'warning',
  DELETE: 'destructive',
};

const DB_WRITE_ACTIONS = new Set(['db_insert', 'db_update', 'db_delete']);

export function ConnectionActionsSection({
  conn,
  actions,
  availableActions = [],
  onEditAction,
  onDeleteAction,
}: ConnectionActionsSectionProps) {
  const storedByCode = new Map(actions.map((a) => [a.actionCode, a]));
  const isReadOnlyDb = conn.kind === 'database' && Boolean(conn.config?.readOnly);

  if (availableActions.length > 0) {
    return (
      <div className="overflow-hidden rounded-lg border border-border">
        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead className="w-[220px]">动作名称</TableHead>
              <TableHead className="w-[160px]">动作编码</TableHead>
              <TableHead className="w-[100px]">来源</TableHead>
              <TableHead className="w-[240px]">接口 / 状态</TableHead>
              <TableHead>描述</TableHead>
              <TableHead className="w-[110px] text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {availableActions.map((item) => {
              const stored = storedByCode.get(item.actionCode);
              const isStatic = item.sourceKind === 'static';
              const disabledWrite = isStatic && isReadOnlyDb && DB_WRITE_ACTIONS.has(item.actionCode);
              const method = stored ? String(stored.spec?.method ?? '').toUpperCase() : '';
              const path = stored ? String(stored.spec?.path ?? '') : '';

              return (
                <TableRow key={`${item.sourceKind}:${item.actionCode}`}>
                  <TableCell className="font-medium text-foreground">
                    <div className="flex items-center gap-2">
                      <Plug className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate">{item.displayName}</span>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{item.actionCode}</TableCell>
                  <TableCell>
                    <Badge variant={isStatic ? 'secondary' : 'info'}>
                      {isStatic ? '内置动作' : '自定义'}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {method ? (
                      <div className="flex items-center gap-1.5">
                        <Badge variant={METHOD_BADGE_VARIANT[method] ?? 'secondary'} className="font-mono">
                          {method}
                        </Badge>
                        <span className="max-w-[170px] truncate text-foreground">{path || '/'}</span>
                      </div>
                    ) : disabledWrite ? (
                      <Badge variant="secondary">只读禁用</Badge>
                    ) : (
                      <Badge variant="success">可用</Badge>
                    )}
                  </TableCell>
                  <TableCell className="max-w-[280px] truncate text-xs text-muted-foreground">
                    {item.description || stored?.description || '--'}
                  </TableCell>
                  <TableCell className="text-right">
                    {stored && !isStatic ? (
                      <div className="inline-flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => onEditAction(stored)}
                          className="text-primary hover:bg-primary/10 hover:text-primary"
                        >
                          <Pencil className="h-3 w-3" />
                          编辑
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => onDeleteAction(stored)}
                          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          title="删除动作"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-muted-foreground">--</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead className="w-[220px]">动作名称</TableHead>
            <TableHead className="w-[160px]">动作编码</TableHead>
            <TableHead className="w-[90px]">Method</TableHead>
            <TableHead className="w-[240px]">请求路径</TableHead>
            <TableHead>描述</TableHead>
            <TableHead className="w-[110px] text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {actions.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="py-10 text-center text-xs text-muted-foreground">
                {conn.kind === 'http'
                  ? '暂无 API 动作，点击右上角「新增 API」定义接口格式'
                  : '暂无可用动作'}
              </TableCell>
            </TableRow>
          ) : (
            actions.map((a) => {
              const method = String(a.spec?.method ?? 'GET').toUpperCase();
              const path = String(a.spec?.path ?? '/');
              return (
                <TableRow key={a.actionId}>
                  <TableCell className="font-medium text-foreground">{a.name}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{a.actionCode}</TableCell>
                  <TableCell>
                    <Badge variant={METHOD_BADGE_VARIANT[method] ?? 'secondary'} className="font-mono">
                      {method}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-foreground">{path}</TableCell>
                  <TableCell className="max-w-[280px] truncate text-xs text-muted-foreground">
                    {a.description || '--'}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => onEditAction(a)}
                        className="text-primary hover:bg-primary/10 hover:text-primary"
                      >
                        <Pencil className="h-3 w-3" />
                        编辑
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => onDeleteAction(a)}
                        className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        title="删除动作"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
}
