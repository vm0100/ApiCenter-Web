import { createElement } from 'react';
import type { RouteObject } from 'react-router';
import { ApiKeysPage } from './pages/ApiKeysPage';

export const apiKeysShellRoutes: RouteObject[] = [
  {
    path: 'api-keys',
    element: createElement(ApiKeysPage),
  },
];
