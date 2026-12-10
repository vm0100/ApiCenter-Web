import { developmentEnvironment, type AppEnvironment } from './environment.development';
import { productionEnvironment } from './environment.production';

export type { AppEnvironment };

export interface EnvironmentInput {
  mode?: string;
  prod?: boolean;
  apiBasePrefix?: string;
  appTitle?: string;
}

export function resolveEnvironment(input: EnvironmentInput): AppEnvironment {
  const isProd = input.prod === true || input.mode === 'production';
  const base = isProd ? productionEnvironment : developmentEnvironment;
  return {
    ...base,
    apiBasePrefix: input.apiBasePrefix || base.apiBasePrefix,
    appTitle: input.appTitle || base.appTitle,
  };
}

const metaEnv = (import.meta as ImportMeta & { env?: Record<string, string | boolean | undefined> }).env;

export const environment: AppEnvironment = resolveEnvironment({
  mode: typeof metaEnv?.MODE === 'string' ? metaEnv.MODE : undefined,
  prod: metaEnv?.PROD === true,
  apiBasePrefix:
    typeof metaEnv?.VITE_API_BASE_PREFIX === 'string' ? metaEnv.VITE_API_BASE_PREFIX : undefined,
  appTitle: typeof metaEnv?.VITE_APP_TITLE === 'string' ? metaEnv.VITE_APP_TITLE : undefined,
});
