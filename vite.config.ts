import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  const apiMode = process.env.APICENTER_API_MODE === 'api' ? 'api' : 'mock';
  const apiTarget = process.env.APICENTER_API_TARGET || 'http://127.0.0.1:5080';

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true as const,
      hmr: false,
      ...(apiMode === 'api'
        ? {
            proxy: {
              '/api-center': {
                target: apiTarget,
                changeOrigin: true,
              },
            },
          }
        : {}),
    },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
  },
  };
});
