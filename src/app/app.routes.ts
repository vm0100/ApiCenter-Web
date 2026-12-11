import { createElement, Fragment } from 'react';
import { createBrowserRouter, Navigate, Outlet, type RouteObject } from 'react-router';
import { appConfig } from './app.config';
import { AdminUnlockModal } from './core/layout/AdminUnlockModal';
import { AppShell } from './core/layout/AppShell';
import { NotFoundPage } from './core/pages/NotFoundPage';
import { apiKeysShellRoutes } from './modules/api-keys/apiKeys.routes';
import { connectionsShellRoutes } from './modules/connections/connections.routes';
import {
  executionsShellRoutes,
  executionsStandaloneRoutes,
} from './modules/executions/executions.routes';
import { flowsShellRoutes, flowsStandaloneRoutes } from './modules/flows/flows.routes';
import { scriptsShellRoutes } from './modules/scripts/scripts.routes';
import { settingsShellRoutes } from './modules/settings/settings.routes';
import { variablesShellRoutes } from './modules/variables/variables.routes';

function RootLayout() {
  return createElement(Fragment, null, createElement(AdminUnlockModal), createElement(Outlet));
}

const appRoutes: RouteObject[] = [
  {
    path: '/',
    element: createElement(RootLayout),
    errorElement: createElement(NotFoundPage),
    children: [
      {
        index: true,
        element: createElement(Navigate, { to: appConfig.defaultRoute, replace: true }),
      },
      {
        element: createElement(AppShell),
        children: [
          ...flowsShellRoutes,
          ...connectionsShellRoutes,
          ...scriptsShellRoutes,
          ...variablesShellRoutes,
          ...executionsShellRoutes,
          ...apiKeysShellRoutes,
          ...settingsShellRoutes,
        ],
      },
      ...flowsStandaloneRoutes,
      ...executionsStandaloneRoutes,
      {
        path: '*',
        element: createElement(Navigate, { to: appConfig.defaultRoute, replace: true }),
      },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(appRoutes);
}
