import { RouterProvider } from 'react-router/dom';
import { Toaster } from '@/app/shared/components/ui/toaster';
import { TooltipProvider } from '@/app/shared/components/ui/tooltip';
import { createAppRouter } from './app.routes';

const router = createAppRouter();

export function App() {
  return (
    <TooltipProvider>
      <RouterProvider router={router} />
      <Toaster />
    </TooltipProvider>
  );
}
