import { environment } from '@/environments/environment';

export interface AppConfig {
  readonly appName: string;
  readonly appSubtitle: string;
  readonly defaultRoute: string;
  readonly apiBasePrefix: string;
  readonly defaultPageSize: number;
  readonly maxPageSize: number;
  readonly editor: {
    readonly themeName: 'apicenter-light';
    readonly fontSize: number;
    readonly lineHeight: number;
    readonly tabSize: number;
  };
}

export const appConfig: AppConfig = {
  appName: environment.appTitle,
  appSubtitle: '低代码接口与任务编排平台',
  defaultRoute: '/flows',
  apiBasePrefix: environment.apiBasePrefix,
  defaultPageSize: environment.defaultPageSize,
  maxPageSize: environment.maxPageSize,
  editor: {
    themeName: 'apicenter-light',
    fontSize: 12,
    lineHeight: 20,
    tabSize: 2,
  },
};
