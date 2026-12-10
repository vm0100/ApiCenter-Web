import { Outlet } from 'react-router';
import { AdminUnlockModal } from './AdminUnlockModal';

export function RootLayout() {
  return (
    <>
      <AdminUnlockModal />
      <Outlet />
    </>
  );
}
