import { createElement } from 'react';
import type { RouteObject } from 'react-router';
import { FlowWorkspaceLayout } from './components/workspace/FlowWorkspaceLayout';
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
    path: 'flows/:id',
    element: createElement(FlowWorkspaceLayout),
    children: [
      {
        path: 'editor',
        element: createElement(FlowEditorPage),
      },
      {
        path: 'runs',
        element: createElement(FlowRunsPage),
      },
      {
        path: 'versions',
        element: createElement(FlowVersionsPage),
      },
    ],
  },
];
