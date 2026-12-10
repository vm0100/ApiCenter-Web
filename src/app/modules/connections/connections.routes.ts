import { createElement } from 'react';
import type { RouteObject } from 'react-router';
import { ConnectionDetailPage } from './pages/ConnectionDetailPage';
import { ConnectionsPage } from './pages/ConnectionsPage';

export const connectionsShellRoutes: RouteObject[] = [
  {
    path: 'connections',
    element: createElement(ConnectionsPage),
  },
  {
    path: 'connections/:connectionId',
    element: createElement(ConnectionDetailPage),
  },
];
