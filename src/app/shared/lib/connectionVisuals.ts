import { Database, Globe, Plug, Server, type LucideIcon } from 'lucide-react';
import type { ConnectionDto } from '../types/apicenter';

export interface ProviderVisual {
  label: string;
  shortTag: string;
  bgClass: string;
  Icon: LucideIcon;
}

export function getConnectionProviderVisual(providerType: ConnectionDto['providerType']): ProviderVisual {
  switch (providerType) {
    case 'http':
      return {
        label: 'HTTP / REST',
        shortTag: 'HTTP',
        bgClass: 'bg-[#3b82f6] text-white',
        Icon: Globe,
      };
    case 'mysql':
      return {
        label: 'MySQL',
        shortTag: 'MySQL',
        bgClass: 'bg-[#5c7ea8] text-white',
        Icon: Database,
      };
    case 'postgresql':
      return {
        label: 'PostgreSQL',
        shortTag: 'PG',
        bgClass: 'bg-[#4f46e5] text-white',
        Icon: Database,
      };
    case 'sqlserver':
      return {
        label: 'SQL Server',
        shortTag: 'MSSQL',
        bgClass: 'bg-[#10b981] text-white',
        Icon: Database,
      };
    case 'redis':
      return {
        label: 'Redis',
        shortTag: 'Redis',
        bgClass: 'bg-[#e11d48] text-white',
        Icon: Server,
      };
    default: {
      const upper = String(providerType || 'EXT').toUpperCase();
      return {
        label: upper,
        shortTag: upper.slice(0, 6),
        bgClass: 'bg-slate-600 text-white',
        Icon: Plug,
      };
    }
  }
}

export function getConnectionEndpoint(conn: ConnectionDto): string {
  return (
    String(conn.config?.baseUrl ?? '') ||
    (conn.kind === 'http' ? '—' : (() => {
      const host = String(conn.config?.host ?? '127.0.0.1');
      const port = conn.config?.port ? `:${conn.config.port}` : '';
      const db =
        conn.config?.database !== undefined && conn.config?.database !== ''
          ? ` · ${conn.config.database}`
          : '';
      return `${host}${port}${db}`;
    })())
  );
}

export const CONFIG_FIELD_LABELS: Record<string, string> = {
  baseUrl: '服务地址 (URL)',
  timeoutMs: '超时时间 (ms)',
  authType: '身份认证模式',
  skipTlsVerify: '忽略 TLS 证书校验',
  circuitBreakerEnabled: '熔断保护',
  host: '主机地址',
  port: '端口',
  database: '数据库',
  username: '用户名',
  readOnly: '只读模式',
  maxRows: '最大返回行数',
  keyPrefix: 'Key 前缀',
};
