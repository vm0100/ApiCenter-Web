import { useState } from 'react';
import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { verifyAdminSecret } from '../../api/client';
import { useAuthStore } from '../../stores/authStore';

export function AdminUnlockModal() {
  const unlockModalOpen = useAuthStore((s) => s.unlockModalOpen);
  const setSecret = useAuthStore((s) => s.setSecret);
  const cancelUnlock = useAuthStore((s) => s.cancelUnlock);

  const [secretInput, setSecretInput] = useState('');
  const [persistLocal, setPersistLocal] = useState(true);
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!unlockModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const candidate = secretInput.trim();
    if (!candidate) {
      setErrorMsg('请输入管理密钥');
      return;
    }
    setChecking(true);
    setErrorMsg(null);
    try {
      await verifyAdminSecret(candidate);
      setSecret(candidate, persistLocal);
      setSecretInput('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '管理密钥校验失败');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[2px]">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 text-xs shadow-2xl"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-[#2563eb]">
            <Lock className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">控制面访问解锁</h2>
            <p className="text-[11px] text-slate-500">请输入 X-Admin-Secret 管理密钥以继续操作</p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block font-medium text-slate-700">管理密钥 *</label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="password"
                autoFocus
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                placeholder="输入控制面管理密钥..."
                className="w-full rounded-md border border-slate-200 py-1.5 pl-8 pr-3 font-mono focus:border-[#3b82f6] focus:outline-none"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-slate-600">
            <input
              type="checkbox"
              checked={persistLocal}
              onChange={(e) => setPersistLocal(e.target.checked)}
            />
            <span>记住在本机浏览器 (localStorage)</span>
          </label>

          {errorMsg && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              cancelUnlock();
            }}
            className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-slate-600 hover:bg-slate-50"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={checking}
            className="inline-flex items-center gap-1 rounded-md bg-[#2563eb] px-3.5 py-1.5 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {checking ? '验证中...' : '验证并解锁'}
          </button>
        </div>
      </form>
    </div>
  );
}
