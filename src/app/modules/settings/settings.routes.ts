import { createElement } from 'react';
import { Navigate, type RouteObject } from 'react-router';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { SettingsPage } from './pages/SettingsPage';

export const settingsShellRoutes: RouteObject[] = [
  {
    path: 'settings',
    element: createElement(Navigate, { to: '/settings/runtime', replace: true }),
  },
  {
    path: 'settings/runtime',
    element: createElement(SettingsPage),
  },
  {
    path: 'settings/audit-logs',
    element: createElement(AuditLogsPage),
  },
];
