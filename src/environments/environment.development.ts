export interface AppEnvironment {
  readonly mode: 'development' | 'production';
  readonly production: boolean;
  readonly appTitle: string;
  readonly apiBasePrefix: string;
  readonly defaultPageSize: number;
  readonly maxPageSize: number;
}

export const developmentEnvironment: AppEnvironment = {
  mode: 'development',
  production: false,
  appTitle: 'ApiCenter',
  apiBasePrefix: '/api-center/api/v1',
  defaultPageSize: 20,
  maxPageSize: 100,
};
