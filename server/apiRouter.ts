import { Router } from 'express';
import type { ApiCenterStore } from './store.ts';
import { requireAuthenticated } from './routes/common.ts';
import { createAuthRouter } from './routes/auth.ts';
import { createFlowsRouter } from './routes/flows.ts';
import { createConnectionsRouter } from './routes/connections.ts';
import { createScriptsRouter } from './routes/scripts.ts';
import { createVariablesRouter } from './routes/variables.ts';
import { createOAuthClientsRouter } from './routes/oauthClients.ts';
import { createExecutionsRouter } from './routes/executions.ts';
import { createSettingsRouter } from './routes/settings.ts';

export function createApiCenterRouter(store: ApiCenterStore): Router {
  const router = Router();
  router.use(createAuthRouter(store));
  router.use(requireAuthenticated(store));
  router.use(createFlowsRouter(store));
  router.use(createConnectionsRouter(store));
  router.use(createScriptsRouter(store));
  router.use(createVariablesRouter(store));
  router.use(createOAuthClientsRouter(store));
  router.use(createExecutionsRouter(store));
  router.use(createSettingsRouter(store));
  return router;
}
