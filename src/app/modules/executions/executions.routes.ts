import { createElement } from 'react';
import type { RouteObject } from 'react-router';
import { ExecutionReplayPage } from './pages/ExecutionReplayPage';
import { ExecutionsPage } from './pages/ExecutionsPage';

export const executionsShellRoutes: RouteObject[] = [
  {
    path: 'executions',
    element: createElement(ExecutionsPage),
  },
];

export const executionsStandaloneRoutes: RouteObject[] = [
  {
    path: 'executions/:executionId',
    element: createElement(ExecutionReplayPage),
  },
];
