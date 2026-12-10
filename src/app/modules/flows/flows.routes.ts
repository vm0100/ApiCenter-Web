import { createElement } from 'react';
import type { RouteObject } from 'react-router';
import { FlowEditorPage } from './pages/FlowEditorPage';
import { FlowListPage } from './pages/FlowListPage';
import { FlowRunsPage } from './pages/FlowRunsPage';
import { FlowVersionsPage } from './pages/FlowVersionsPage';

export const flowsShellRoutes: RouteObject[] = [
  {
    path: 'flows',
    element: createElement(FlowListPage),
  },
];

export const flowsStandaloneRoutes: RouteObject[] = [
  {
    path: 'flows/new',
    element: createElement(FlowEditorPage),
  },
  {
    path: 'flows/:id/editor',
    element: createElement(FlowEditorPage),
  },
  {
    path: 'flows/:id/runs',
    element: createElement(FlowRunsPage),
  },
  {
    path: 'flows/:id/versions',
    element: createElement(FlowVersionsPage),
  },
];
