import { useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { getCurrentUser } from '@/app/core/auth/api';
import { SessionReauthModal } from '@/app/core/layout/SessionReauthModal';
import { useAuthStore } from '@/app/stores/authStore';

export function RequireAuth() {
  const status = useAuthStore((s) => s.status);
  const setUser = useAuthStore((s) => s.setUser);
  const clearUser = useAuthStore((s) => s.clearUser);
  const location = useLocation();

  useEffect(() => {
    if (status !== 'unknown') {
      return;
    }

    let cancelled = false;
    getCurrentUser()
      .then((user) => {
        if (!cancelled) {
          setUser(user);
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearUser();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [status, setUser, clearUser]);

  if (status === 'unknown') {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background text-xs text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        正在验证登录状态...
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}${location.hash}` }}
      />
    );
  }

  return (
    <>
      <SessionReauthModal />
      <Outlet />
    </>
  );
}
