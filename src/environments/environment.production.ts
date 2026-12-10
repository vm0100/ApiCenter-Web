import type { AppEnvironment } from './environment.development';

export const productionEnvironment: AppEnvironment = {
  mode: 'production',
  production: true,
  appTitle: 'ApiCenter',
  apiBasePrefix: '/api-center/api/v1',
  defaultPageSize: 20,
  maxPageSize: 100,
};
