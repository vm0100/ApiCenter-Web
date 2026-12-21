import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApiCenterRouter } from './server/apiRouter.ts';
import { createInitialStore } from './server/store.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const apiMode = process.env.APICENTER_API_MODE === 'api' ? 'api' : 'mock';

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'apicenter',
      apiMode,
      timestamp: new Date().toISOString(),
    });
  });

  if (apiMode === 'mock') {
    const store = createInitialStore();
    app.use(express.json({ limit: '2mb' }));
    app.use('/api-center/api/v1', createApiCenterRouter(store));
  }

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`ApiCenter server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ApiCenter server:', err);
  process.exit(1);
});
