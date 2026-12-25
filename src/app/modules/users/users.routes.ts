import { createElement } from 'react';
import type { RouteObject } from 'react-router';
import { UsersPage } from './pages/UsersPage';

export const usersShellRoutes: RouteObject[] = [
  {
    path: 'users',
    element: createElement(UsersPage),
  },
];
