import { Link } from 'react-router';
import { ArrowLeft, Compass } from 'lucide-react';
import { appConfig } from '@/app/app.config';
import { Button } from '@/app/shared/components/ui/button';

export function NotFoundPage() {
  return (
    <div className="flex h-screen w-screen flex-col items-center justify-center bg-background px-4 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground shadow-xs">
        <Compass className="h-5 w-5" />
      </div>
      <h1 className="mt-4 text-base font-semibold text-foreground">页面不存在</h1>
      <p className="mt-1 text-xs text-muted-foreground">当前访问的路由未注册，请返回工作台首页继续操作。</p>
      <div className="mt-4">
        <Button render={<Link to={appConfig.defaultRoute} />}>
          <ArrowLeft className="h-3.5 w-3.5" />
          返回服务编排
        </Button>
      </div>
    </div>
  );
}
