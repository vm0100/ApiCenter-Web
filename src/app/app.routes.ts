import { createElement } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { appConfig } from './app.config';
import { AppShellLayout } from './core/layout/AppShellLayout';
import { RootLayout } from './core/layout/RootLayout';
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

export const appRoutes: RouteObject[] = [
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
        element: createElement(AppShellLayout),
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
