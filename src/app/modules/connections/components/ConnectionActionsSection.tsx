import { Database, KeyRound, Pencil, Trash2 } from 'lucide-react';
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
import type { ConnectionActionDto, ConnectionDto } from '@/app/shared/types/apicenter';

interface ConnectionActionsSectionProps {
  conn: ConnectionDto;
  actions: ConnectionActionDto[];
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

export function ConnectionActionsSection({
  conn,
  actions,
  onEditAction,
  onDeleteAction,
}: ConnectionActionsSectionProps) {
  if (conn.kind === 'database') {
    const isReadOnly = Boolean(conn.config?.readOnly);

    return (
      <div className="overflow-hidden rounded-lg border border-border">
        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead className="w-[180px]">动作名称</TableHead>
              <TableHead className="w-[150px]">动作编码</TableHead>
              <TableHead className="w-[120px]">类型</TableHead>
              <TableHead>能力说明</TableHead>
              <TableHead className="w-[110px] text-right">可用状态</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {actions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-xs text-muted-foreground">
                  暂无可用数据库动作
                </TableCell>
              </TableRow>
            ) : (
              actions.map((a) => {
                const disabled = isReadOnly && a.actionKind === 'db_execute';
                return (
                  <TableRow key={a.actionId}>
                    <TableCell className="font-medium text-foreground">
                      <div className="flex items-center gap-2">
                        <Database className="h-3.5 w-3.5 text-muted-foreground" />
                        <span>{a.name}</span>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{a.actionCode}</TableCell>
                    <TableCell>
                      <Badge variant={a.actionKind === 'db_query' ? 'info' : 'warning'}>
                        {a.actionKind === 'db_query' ? '读取' : '写入'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{a.description ?? '--'}</TableCell>
                    <TableCell className="text-right">
                      {disabled ? (
                        <Badge variant="secondary">只读禁用</Badge>
                      ) : (
                        <Badge variant="success">可用</Badge>
                      )}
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

  if (conn.kind === 'redis') {
    return (
      <div className="overflow-hidden rounded-lg border border-border">
        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead className="w-[180px]">动作名称</TableHead>
              <TableHead className="w-[130px]">动作编码</TableHead>
              <TableHead className="w-[110px]">指令</TableHead>
              <TableHead>能力说明</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {actions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-xs text-muted-foreground">
                  暂无可用缓存动作
                </TableCell>
              </TableRow>
            ) : (
              actions.map((op) => (
                <TableRow key={op.actionId}>
                  <TableCell className="font-medium text-foreground">
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>{op.name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{op.actionCode}</TableCell>
                  <TableCell>
                    <Badge variant="info" className="font-mono">
                      {String(op.spec.command ?? op.actionCode).toUpperCase()}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{op.description ?? '--'}</TableCell>
                </TableRow>
              ))
            )}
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
            <TableHead className="w-[220px]">API 名称</TableHead>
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
                暂无 API 动作，点击右上角「新增 API」定义接口格式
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
                        title="删除 API"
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
