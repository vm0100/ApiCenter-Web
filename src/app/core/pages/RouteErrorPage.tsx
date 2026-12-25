import { isRouteErrorResponse, useNavigate, useRouteError } from 'react-router';
import { AlertTriangle, ArrowLeft, RotateCw } from 'lucide-react';
import { appConfig } from '@/app/app.config';
import { Button } from '@/app/shared/components/ui/button';
import { NotFoundPage } from './NotFoundPage';

export function RouteErrorPage() {
  const error = useRouteError();
  const navigate = useNavigate();

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(appConfig.defaultRoute, { replace: true });
    }
  };

  if (isRouteErrorResponse(error) && error.status === 404) {
    return <NotFoundPage />;
  }

  const errorMessage = error instanceof Error
    ? error.message
    : isRouteErrorResponse(error)
      ? `${error.status} ${error.statusText}`
      : String(error ?? '发生了未预期的渲染错误');

  const errorStack = error instanceof Error ? error.stack : undefined;

  return (
    <div className="flex h-screen w-screen flex-col items-center justify-center bg-background px-4 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-destructive/30 bg-destructive/10 text-destructive shadow-xs">
        <AlertTriangle className="h-5 w-5" />
      </div>
      <h1 className="mt-4 text-base font-semibold text-foreground">页面出现异常</h1>
      <p className="mt-1 max-w-xl break-words text-xs text-muted-foreground">
        {errorMessage || '发生了未预期的渲染错误'}
      </p>
      {errorStack && (
        <details className="mt-3 w-full max-w-2xl rounded-lg border border-border bg-card text-left">
          <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">
            查看错误堆栈
          </summary>
          <pre className="max-h-60 overflow-auto border-t border-border p-3 font-mono text-[11px] leading-relaxed text-foreground">
            {errorStack}
          </pre>
        </details>
      )}
      <div className="mt-4 flex items-center gap-2">
        <Button variant="outline" onClick={() => window.location.reload()}>
          <RotateCw className="h-3.5 w-3.5" />
          刷新页面
        </Button>
        <Button onClick={handleBack}>
          <ArrowLeft className="h-3.5 w-3.5" />
          返回
        </Button>
      </div>
    </div>
  );
}
