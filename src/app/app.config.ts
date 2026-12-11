const metaEnv = (import.meta as ImportMeta & { env?: Record<string, string | boolean | undefined> }).env;

export const appConfig = {
  appName: typeof metaEnv?.VITE_APP_TITLE === 'string' && metaEnv.VITE_APP_TITLE
    ? metaEnv.VITE_APP_TITLE
    : 'ApiCenter',
  defaultRoute: '/flows',
  apiBasePrefix:
    typeof metaEnv?.VITE_API_BASE_PREFIX === 'string' && metaEnv.VITE_API_BASE_PREFIX
      ? metaEnv.VITE_API_BASE_PREFIX
      : '/api-center/api/v1',
} as const;
