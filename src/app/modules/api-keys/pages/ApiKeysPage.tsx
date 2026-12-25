import { useEffect, useRef, useState } from 'react';
import { Check, Copy, KeyRound, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  createOAuthClient,
  deleteOAuthClient,
  listOAuthClients,
  rotateOAuthClientSecret,
  updateOAuthClient,
} from '@/app/modules/api-keys/api';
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
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/app/shared/components/ui/table';
import { toast } from '@/app/shared/lib/toast';
import type { ApiKeyDto } from '@/app/shared/types/apicenter';

function toLocalDateTimeInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatExpiresAt(iso: string): string {
  return new Date(iso).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function ApiKeysPage() {
  const [keys, setKeys] = useState<ApiKeyDto[]>([]);
  const [oneTimeSecret, setOneTimeSecret] = useState<{
    clientName: string;
    clientId: string;
    clientSecret: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [editingKey, setEditingKey] = useState<ApiKeyDto | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientNameError, setClientNameError] = useState<string | null>(null);
  const [scopes, setScopes] = useState('sso:read, order:read');
  const [expiresAtLocal, setExpiresAtLocal] = useState('');
  const [description, setDescription] = useState('');
  const [pendingRotate, setPendingRotate] = useState<ApiKeyDto | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ApiKeyDto | null>(null);
  const [confirming, setConfirming] = useState(false);

  const load = async (isActive: () => boolean = () => true) => {
    try {
      const list = await listOAuthClients();
      if (isActive()) setKeys(list);
    } catch (e) {
      if (isActive()) toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => {
      active = false;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const copyText = async (key: string, value: string, label?: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedField(key);
    if (label) toast.success(`已复制 ${label}`);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedField((cur) => (cur === key ? null : cur));
      copyTimerRef.current = null;
    }, 1600);
  };

  const resetForm = () => {
    setClientName('');
    setScopes('sso:read, order:read');
    setExpiresAtLocal('');
    setDescription('');
    setClientNameError(null);
  };

  const openEdit = (k: ApiKeyDto) => {
    setEditingKey(k);
    setShowCreate(false);
    setClientNameError(null);
    setClientName(k.clientName || k.keyName);
    setScopes(k.scopes.join(', '));
    setExpiresAtLocal(toLocalDateTimeInput(k.expiresAt));
    setDescription(k.description ?? '');
  };

  const handleSave = async () => {
    if (!clientName.trim()) {
      setClientNameError('请输入客户端名称');
      return;
    }
    setClientNameError(null);
    try {
      const parsedScopes = scopes
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const expiresAtIso = expiresAtLocal ? new Date(expiresAtLocal).toISOString() : null;
      if (editingKey) {
        await updateOAuthClient(
          editingKey.oauthClientId,
          {
            clientName: clientName.trim(),
            scopes: parsedScopes,
            allowAllFlows: editingKey.allowAllFlows,
            enabled: editingKey.enabled,
            expiresAt: expiresAtIso,
            description: description.trim(),
          },
          editingKey.rowVersion,
        );
        setEditingKey(null);
        resetForm();
        toast.success('OAuth2 客户端已更新');
      } else {
        const created = await createOAuthClient({
          clientName: clientName.trim(),
          scopes: parsedScopes,
          allowAllFlows: true,
          description: description.trim(),
          expiresAt: expiresAtIso,
        });
        setOneTimeSecret({
          clientName: created.clientName,
          clientId: created.clientId,
          clientSecret: created.clientSecret || created.plainKey,
        });
        setShowCreate(false);
        setClientName('');
        setDescription('');
        setExpiresAtLocal('');
        toast.success('OAuth2 客户端已创建');
      }
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const handleRotate = async (k: ApiKeyDto) => {
    setConfirming(true);
    try {
      const rotated = await rotateOAuthClientSecret(k.oauthClientId);
      setPendingRotate(null);
      setOneTimeSecret({
        clientName: rotated.clientName,
        clientId: rotated.clientId,
        clientSecret: rotated.clientSecret || rotated.plainKey,
      });
      toast.success('密钥已轮换');
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setConfirming(false);
    }
  };

  const handleToggle = async (k: ApiKeyDto) => {
    try {
      await updateOAuthClient(
        k.oauthClientId,
        {
          clientName: k.clientName,
          scopes: k.scopes,
          allowAllFlows: k.allowAllFlows,
          enabled: !k.enabled,
          expiresAt: k.expiresAt,
          description: k.description ?? '',
        },
        k.rowVersion,
      );
      toast.success(k.enabled ? '客户端已停用' : '客户端已启用');
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const handleDelete = async (k: ApiKeyDto) => {
    setConfirming(true);
    try {
      await deleteOAuthClient(k.oauthClientId);
      setPendingDelete(null);
      toast.success('客户端已删除');
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-card">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
        <h1 className="text-sm font-semibold text-foreground">OAuth2 客户端 / API 凭证</h1>
        <Button
          type="button"
          onClick={() => {
            setEditingKey(null);
            setClientNameError(null);
            setShowCreate(true);
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          新建客户端
        </Button>
      </header>

      <div className="min-h-0 flex-1 overflow-auto">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-muted/80 backdrop-blur-xs">
            <TableRow>
              <TableHead className="px-4 text-muted-foreground">客户端名称</TableHead>
              <TableHead className="px-4 text-muted-foreground">Client ID</TableHead>
              <TableHead className="px-4 text-muted-foreground">密钥前缀</TableHead>
              <TableHead className="px-4 text-muted-foreground">Scopes</TableHead>
              <TableHead className="px-4 text-muted-foreground">过期时间</TableHead>
              <TableHead className="px-4 text-muted-foreground">状态</TableHead>
              <TableHead className="px-4 text-right text-muted-foreground">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {keys.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                  暂无 OAuth2 客户端
                </TableCell>
              </TableRow>
            ) : (
              keys.map((k) => {
                const prefix = (k.secretPrefix || k.keyPrefix || '').replace(/\.+$/, '');
                return (
                  <TableRow key={k.oauthClientId}>
                    <TableCell className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5 font-semibold text-foreground">
                        <KeyRound className="h-3.5 w-3.5 shrink-0 text-primary" />
                        {k.clientName || k.keyName}
                      </div>
                      {k.description && <div className="text-[11px] text-muted-foreground">{k.description}</div>}
                    </TableCell>
                    <TableCell className="px-4 py-2.5">
                      <div className="inline-flex items-center gap-1.5">
                        <code className="rounded bg-muted px-2 py-0.5 font-mono text-[11.5px] text-foreground">
                          {k.clientId}
                        </code>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => copyText(`cid-${k.oauthClientId}`, k.clientId, 'Client ID')}
                          className="text-muted-foreground hover:text-primary"
                          title="复制 Client ID"
                        >
                          {copiedField === `cid-${k.oauthClientId}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    </TableCell>
                    <TableCell className="px-4 py-2.5">
                      <code className="rounded bg-muted px-2 py-0.5 font-mono text-[11.5px] text-muted-foreground">
                        {prefix ? `${prefix}••••••••` : '••••••••'}
                      </code>
                    </TableCell>
                    <TableCell className="px-4 py-2.5 font-mono text-[11px] text-primary">
                      {k.scopes.join(', ') || '-'}
                    </TableCell>
                    <TableCell className="px-4 py-2.5 text-[11.5px] text-muted-foreground tabular-nums">
                      {k.expiresAt ? formatExpiresAt(k.expiresAt) : '永不过期'}
                    </TableCell>
                    <TableCell className="px-4 py-2.5">
                      <button type="button" onClick={() => handleToggle(k)} className="cursor-pointer">
                        <Badge variant={k.enabled ? 'success' : 'secondary'}>
                          {k.enabled ? '已启用' : '已停用'}
                        </Badge>
                      </button>
                    </TableCell>
                    <TableCell className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => openEdit(k)}
                          title="编辑客户端"
                        >
                          <Pencil className="h-3 w-3" />
                          编辑
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => setPendingRotate(k)}
                          title="轮换密钥"
                        >
                          <RefreshCw className="h-3 w-3" />
                          轮换
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => setPendingDelete(k)}
                          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          title="删除客户端"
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

      <Dialog
        open={showCreate || editingKey !== null}
        onOpenChange={(open) => {
          setShowCreate(open);
          if (!open) {
            setClientNameError(null);
            if (editingKey) {
              setEditingKey(null);
              resetForm();
            }
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingKey ? '编辑客户端' : '新建客户端'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 p-5">
            <div className="space-y-1">
              <Label htmlFor="oauth-client-name">客户端名称 *</Label>
              <Input
                id="oauth-client-name"
                autoFocus
                value={clientName}
                aria-invalid={Boolean(clientNameError)}
                onChange={(e) => {
                  setClientName(e.target.value);
                  if (clientNameError) setClientNameError(null);
                }}
                placeholder="业务门户调用方"
              />
              {clientNameError && (
                <p className="text-[11px] text-destructive">{clientNameError}</p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="oauth-client-scopes">Scopes（逗号分隔）</Label>
              <Input
                id="oauth-client-scopes"
                value={scopes}
                onChange={(e) => setScopes(e.target.value)}
                className="font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="oauth-client-desc">备注</Label>
              <Input
                id="oauth-client-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="oauth-client-expires">过期时间（可选）</Label>
              <Input
                id="oauth-client-expires"
                type="datetime-local"
                value={expiresAtLocal}
                onChange={(e) => setExpiresAtLocal(e.target.value)}
                className="w-full"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (editingKey) {
                  setEditingKey(null);
                  resetForm();
                } else {
                  setShowCreate(false);
                }
              }}
            >
              取消
            </Button>
            <Button type="button" onClick={handleSave}>
              确定
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={oneTimeSecret !== null} onOpenChange={(open) => !open && setOneTimeSecret(null)}>
        <DialogContent className="sm:max-w-lg">
          {oneTimeSecret && (
            <>
              <DialogHeader>
                <DialogTitle>客户端密钥已生成</DialogTitle>
                <DialogDescription className="text-xs">
                  客户端「{oneTimeSecret.clientName}」的 Client Secret 仅展示一次，关闭后无法再次查看，请立即复制保存。
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 p-5">
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Client ID</Label>
                  <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2">
                    <code className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">
                      {oneTimeSecret.clientId}
                    </code>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => copyText('once-id', oneTimeSecret.clientId, 'Client ID')}
                      title="复制 clientId"
                    >
                      {copiedField === 'once-id' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">Client Secret</Label>
                  <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2">
                    <code className="min-w-0 flex-1 break-all font-mono text-xs text-foreground">
                      {oneTimeSecret.clientSecret}
                    </code>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => copyText('once-secret', oneTimeSecret.clientSecret, 'Client Secret')}
                      title="复制 clientSecret"
                    >
                      {copiedField === 'once-secret' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button type="button" onClick={() => setOneTimeSecret(null)}>
                  我已保存
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={pendingRotate !== null} onOpenChange={(o) => !o && !confirming && setPendingRotate(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>确认轮换密钥</DialogTitle>
            <DialogDescription>
              确定轮换客户端「{pendingRotate?.clientName}」的 Client Secret？轮换后旧密钥将立即失效，新密钥仅展示一次。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={confirming} onClick={() => setPendingRotate(null)}>
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={confirming}
              onClick={() => pendingRotate && void handleRotate(pendingRotate)}
            >
              {confirming ? '轮换中...' : '确认轮换'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={pendingDelete !== null} onOpenChange={(o) => !o && !confirming && setPendingDelete(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>确认删除客户端</DialogTitle>
            <DialogDescription>
              确定删除客户端「{pendingDelete?.clientName}」？此操作不可撤销，依赖该凭证的调用将立即失败。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={confirming} onClick={() => setPendingDelete(null)}>
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={confirming}
              onClick={() => pendingDelete && void handleDelete(pendingDelete)}
            >
              {confirming ? '删除中...' : '确认删除'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
