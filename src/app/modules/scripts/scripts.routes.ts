import { createElement } from 'react';
import { Navigate, type RouteObject } from 'react-router';
import { ScriptDetailPage } from './pages/ScriptDetailPage';
import { ScriptsPage } from './pages/ScriptsPage';

export const scriptsShellRoutes: RouteObject[] = [
  {
    path: 'scripts',
    element: createElement(Navigate, { to: '/scripts/modules', replace: true }),
  },
  {
    path: 'scripts/modules',
    element: createElement(ScriptsPage),
  },
  {
    path: 'scripts/modules/:moduleId',
    element: createElement(ScriptDetailPage),
  },
  {
    path: 'scripts/packages',
    element: createElement(ScriptsPage),
  },
];
