import { createElement } from 'react';
import type { RouteObject } from 'react-router';
import { VariablesPage } from './pages/VariablesPage';

export const variablesShellRoutes: RouteObject[] = [
  {
    path: 'variables',
    element: createElement(VariablesPage),
  },
];
