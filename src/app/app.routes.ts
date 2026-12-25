import { createElement } from 'react';
import { createBrowserRouter, Navigate, Outlet, type RouteObject } from 'react-router';
import { appConfig } from './app.config';
import { RequireAuth } from './core/auth/RequireAuth';
import { AppShell } from './core/layout/AppShell';
import { LoginPage } from './core/pages/LoginPage';
import { RouteErrorPage } from './core/pages/RouteErrorPage';
import { apiKeysShellRoutes } from './modules/api-keys/apiKeys.routes';
import { connectionsShellRoutes } from './modules/connections/connections.routes';
import {
  executionsShellRoutes,
  executionsStandaloneRoutes,
} from './modules/executions/executions.routes';
import { flowsShellRoutes, flowsStandaloneRoutes } from './modules/flows/flows.routes';
import { scriptsShellRoutes } from './modules/scripts/scripts.routes';
import { settingsShellRoutes } from './modules/settings/settings.routes';
import { usersShellRoutes } from './modules/users/users.routes';
import { variablesShellRoutes } from './modules/variables/variables.routes';

function RootLayout() {
  return createElement(Outlet);
}

const appRoutes: RouteObject[] = [
  {
    path: '/',
    element: createElement(RootLayout),
    errorElement: createElement(RouteErrorPage),
    children: [
      {
        path: 'login',
        element: createElement(LoginPage),
      },
      {
        element: createElement(RequireAuth),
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
              ...usersShellRoutes,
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
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(appRoutes);
}
