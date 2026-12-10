import { Outlet } from 'react-router';
import { AppShell } from './AppShell';

export function AppShellLayout() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
