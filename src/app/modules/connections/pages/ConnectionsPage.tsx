import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Plus, Search, Trash2 } from 'lucide-react';
import { deleteConnection, listConnections, listConnectorDescriptors } from '../api';
import { ConnectorIconBadge } from '@/app/shared/components/ConnectorIconBadge';
import { Badge } from '@/app/shared/components/ui/badge';
import { Button } from '@/app/shared/components/ui/button';
import { Card, CardContent, CardFooter } from '@/app/shared/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/shared/components/ui/dialog';
import { Input } from '@/app/shared/components/ui/input';
import { getConnectionEndpoint } from '@/app/shared/lib/connectionVisuals';
import { toast } from '@/app/shared/lib/toast';
import type { ConnectionDto, ConnectorDescriptor } from '@/app/shared/types/apicenter';
import { CreateConnectionWizard } from '../components/CreateConnectionWizard';

export function ConnectionsPage() {
  const navigate = useNavigate();
  const [connections, setConnections] = useState<ConnectionDto[]>([]);
  const [descriptors, setDescriptors] = useState<ConnectorDescriptor[]>([]);
  const [keyword, setKeyword] = useState('');
  const [showCreateWizard, setShowCreateWizard] = useState(false);
  const [deletingConn, setDeletingConn] = useState<ConnectionDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    listConnectorDescriptors()
      .then((list) => {
        if (active) setDescriptors(list);
      })
      .catch(() => {
        // Fallback to built-in icon visuals when descriptor endpoint is unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const descriptorMap = useMemo(() => {
    const map = new Map<string, ConnectorDescriptor>();
    for (const d of descriptors) {
      map.set(d.providerCode, d);
    }
    return map;
  }, [descriptors]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const res = await listConnections({
          pageSize: 100,
          keyword: keyword.trim() || undefined,
        });
        if (active) setConnections(res.items);
      } catch (e) {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      }
    }, keyword ? 150 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [keyword]);

  const confirmDeleteConnection = async () => {
    if (!deletingConn) return;
    setDeleting(true);
    try {
      await deleteConnection(deletingConn.connectionId);
      setConnections((prev) => prev.filter((c) => c.connectionId !== deletingConn.connectionId));
      toast.success(`已删除连接「${deletingConn.name}」`);
      setDeletingConn(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-background">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4">
        <h1 className="text-sm font-semibold whitespace-nowrap text-foreground">连接中心</h1>

        <div className="flex shrink-0 items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索连接名称、编码或地址"
              className="w-60 pl-8"
            />
          </div>

          <Button type="button" onClick={() => setShowCreateWizard(true)}>
            <Plus className="h-3.5 w-3.5" />
            新建连接
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-auto p-4">
        {connections.length === 0 ? (
          <Card className="flex h-full min-h-64 flex-col items-center justify-center border-dashed text-xs text-muted-foreground">
            <p>暂无匹配的连接</p>
            <Button type="button" onClick={() => setShowCreateWizard(true)} className="mt-3">
              新建连接
            </Button>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {connections.map((conn) => {
              const descriptor = descriptorMap.get(conn.providerType);
              const endpoint = getConnectionEndpoint(conn);
              const healthy = Boolean(conn.health?.healthy);

              return (
                <Card
                  key={conn.connectionId}
                  size="sm"
                  onClick={() => navigate(`/connections/${conn.connectionId}`)}
                  className="group cursor-pointer gap-0 py-0 transition-all hover:border-primary/40 hover:shadow-sm"
                >
                  <CardContent className="flex items-start gap-3 p-4">
                    <ConnectorIconBadge
                      providerCode={conn.providerType}
                      icon={descriptor?.icon}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-foreground group-hover:text-primary">
                        {conn.name}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                        {conn.code}
                      </div>
                      <div
                        className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground"
                        title={endpoint}
                      >
                        {endpoint}
                      </div>
                    </div>
                  </CardContent>

                  <CardFooter className="mt-auto justify-between bg-card px-4 py-2 text-[11px]">
                    <Badge variant={healthy ? 'success' : 'secondary'}>
                      {healthy ? '已连接' : '未探活'}
                    </Badge>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`删除连接 ${conn.name}`}
                      title="删除连接"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeletingConn(conn);
                      }}
                      className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </CardFooter>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <CreateConnectionWizard
        open={showCreateWizard}
        onClose={() => setShowCreateWizard(false)}
        onCreated={(created) => {
          setShowCreateWizard(false);
          navigate(`/connections/${created.connectionId}`);
        }}
      />

      <Dialog open={deletingConn !== null} onOpenChange={(open) => !open && !deleting && setDeletingConn(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>确认删除连接</DialogTitle>
            <DialogDescription>
              确定删除连接「{deletingConn?.name}」吗？此操作不可撤销。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={deleting}
              onClick={() => setDeletingConn(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={deleting}
              onClick={confirmDeleteConnection}
            >
              {deleting ? '删除中...' : '确认删除'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
