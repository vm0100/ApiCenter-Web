import {
  AlertTriangle,
  ArrowRightCircle,
  Clock,
  CornerUpLeft,
  Database,
  GitBranch,
  GitFork,
  Globe,
  ListFilter,
  Lock,
  LogOut,
  PlugZap,
  Radio,
  Repeat,
  RotateCw,
  ShieldAlert,
  Tag,
} from 'lucide-react';
import type { FlowNode, FlowNodeType } from '@/app/shared/types/apicenter';
import { summarizeNodeSubtitle } from '@/app/shared/lib/flowUtils';

export type NodeVisualFamily = 'trigger' | 'scope' | 'control' | 'action' | 'terminal';

export interface NodeTerminalStyle {
  capsule: string;
  iconBg: string;
  barColor: string;
}

export interface NodeVisual {
  Icon: typeof PlugZap;
  bg: string;
  softBg: string;
  family: NodeVisualFamily;
  typeLabel: string;
  accentBorder: string;
  headerBg?: string;
  containerShell?: string;
  footerTone?: string;
  footerHint?: string;
  terminalStyle?: NodeTerminalStyle;
}

const OK_TERMINAL_STYLE: NodeTerminalStyle = {
  capsule: 'border-emerald-300 bg-emerald-50/90 text-emerald-900',
  iconBg: 'bg-emerald-600',
  barColor: 'bg-emerald-500/75',
};

const ERR_TERMINAL_STYLE: NodeTerminalStyle = {
  capsule: 'border-rose-300 bg-rose-50/90 text-rose-900',
  iconBg: 'bg-rose-600',
  barColor: 'bg-rose-500/75',
};

export function isTerminalNodeType(type: FlowNodeType): boolean {
  return (
    type === 'api_response' ||
    type === 'early_return' ||
    type === 'throw_error' ||
    type === 'loop_break'
  );
}

export function getNodeVisual(type: FlowNodeType): NodeVisual {
  switch (type) {
    case 'api_trigger':
      return {
        Icon: Globe,
        bg: 'bg-[#3b82f6]',
        softBg: 'bg-blue-50 text-blue-600',
        family: 'trigger',
        typeLabel: 'HTTP 入口',
        accentBorder: 'border-l-blue-600',
        headerBg: 'bg-blue-600',
      };
    case 'cron_trigger':
      return {
        Icon: Clock,
        bg: 'bg-amber-500',
        softBg: 'bg-amber-50 text-amber-600',
        family: 'trigger',
        typeLabel: '定时触发',
        accentBorder: 'border-l-amber-500',
        headerBg: 'bg-blue-600',
      };
    case 'api_response':
      return {
        Icon: ArrowRightCircle,
        bg: 'bg-[#3b82f6]',
        softBg: 'bg-blue-50 text-blue-600',
        family: 'terminal',
        typeLabel: '响应返回',
        accentBorder: 'border-l-emerald-600',
        terminalStyle: OK_TERMINAL_STYLE,
      };
    case 'var_declare':
      return {
        Icon: Tag,
        bg: 'bg-sky-500',
        softBg: 'bg-sky-50 text-sky-600',
        family: 'action',
        typeLabel: '变量声明',
        accentBorder: 'border-l-sky-500',
      };
    case 'var_assign':
      return {
        Icon: Tag,
        bg: 'bg-sky-500',
        softBg: 'bg-sky-50 text-sky-600',
        family: 'action',
        typeLabel: '变量赋值',
        accentBorder: 'border-l-sky-500',
      };
    case 'list_op':
      return {
        Icon: ListFilter,
        bg: 'bg-cyan-500',
        softBg: 'bg-cyan-50 text-cyan-600',
        family: 'action',
        typeLabel: '列表操作',
        accentBorder: 'border-l-cyan-500',
      };
    case 'condition':
      return {
        Icon: GitBranch,
        bg: 'bg-violet-500',
        softBg: 'bg-violet-50 text-violet-600',
        family: 'control',
        typeLabel: '条件控制',
        accentBorder: 'border-l-violet-600',
        headerBg: 'bg-violet-600',
        containerShell: 'border-violet-200 bg-violet-50/40',
      };
    case 'foreach':
      return {
        Icon: Repeat,
        bg: 'bg-teal-500',
        softBg: 'bg-teal-50 text-teal-600',
        family: 'control',
        typeLabel: '遍历循环',
        accentBorder: 'border-l-teal-600',
        headerBg: 'bg-teal-600',
        containerShell: 'border-teal-200 bg-teal-50/40',
        footerTone: 'border-teal-200/80 bg-teal-500/10 text-teal-800',
        footerHint: '循环体结束',
      };
    case 'while':
      return {
        Icon: RotateCw,
        bg: 'bg-teal-600',
        softBg: 'bg-teal-50 text-teal-700',
        family: 'control',
        typeLabel: '条件循环',
        accentBorder: 'border-l-teal-600',
        headerBg: 'bg-teal-600',
        containerShell: 'border-teal-200 bg-teal-50/40',
        footerTone: 'border-teal-200/80 bg-teal-500/10 text-teal-800',
        footerHint: '循环体结束',
      };
    case 'loop_break':
      return {
        Icon: LogOut,
        bg: 'bg-slate-600',
        softBg: 'bg-slate-100 text-slate-700',
        family: 'terminal',
        typeLabel: '跳出循环',
        accentBorder: 'border-l-rose-600',
        terminalStyle: ERR_TERMINAL_STYLE,
      };
    case 'parallel':
      return {
        Icon: GitFork,
        bg: 'bg-purple-500',
        softBg: 'bg-purple-50 text-purple-600',
        family: 'control',
        typeLabel: '并行控制',
        accentBorder: 'border-l-purple-600',
        headerBg: 'bg-purple-600',
        containerShell: 'border-purple-200 bg-purple-50/40',
      };
    case 'try_catch':
      return {
        Icon: ShieldAlert,
        bg: 'bg-orange-500',
        softBg: 'bg-orange-50 text-orange-600',
        family: 'scope',
        typeLabel: '异常捕获',
        accentBorder: 'border-l-orange-500',
        headerBg: 'bg-orange-500',
        containerShell: 'border-orange-200 bg-orange-50/40',
        footerTone: 'border-orange-200/80 bg-orange-500/10 text-orange-800',
        footerHint: '异常隔离边界',
      };
    case 'throw_error':
      return {
        Icon: AlertTriangle,
        bg: 'bg-rose-500',
        softBg: 'bg-rose-50 text-rose-600',
        family: 'terminal',
        typeLabel: '抛出异常',
        accentBorder: 'border-l-rose-600',
        terminalStyle: ERR_TERMINAL_STYLE,
      };
    case 'early_return':
      return {
        Icon: CornerUpLeft,
        bg: 'bg-cyan-600',
        softBg: 'bg-cyan-50 text-cyan-700',
        family: 'terminal',
        typeLabel: '提前返回',
        accentBorder: 'border-l-emerald-600',
        terminalStyle: OK_TERMINAL_STYLE,
      };
    case 'connector_invoke':
      return {
        Icon: PlugZap,
        bg: 'bg-emerald-600',
        softBg: 'bg-emerald-50 text-emerald-700',
        family: 'action',
        typeLabel: '连接器',
        accentBorder: 'border-l-emerald-600',
      };
    case 'db_transaction':
      return {
        Icon: Database,
        bg: 'bg-amber-600',
        softBg: 'bg-amber-50 text-amber-700',
        family: 'scope',
        typeLabel: '事务作用域',
        accentBorder: 'border-l-amber-500',
        headerBg: 'bg-amber-500',
        containerShell: 'border-amber-200 bg-amber-50/50',
        footerTone: 'border-amber-200/80 bg-amber-500/10 text-amber-800',
        footerHint: '自动收口：正常提交 / 异常回滚',
      };
    case 'redis_lock':
      return {
        Icon: Lock,
        bg: 'bg-red-600',
        softBg: 'bg-red-50 text-red-700',
        family: 'scope',
        typeLabel: '锁作用域',
        accentBorder: 'border-l-red-600',
        headerBg: 'bg-red-600',
        containerShell: 'border-red-200 bg-red-50/45',
        footerTone: 'border-red-200/80 bg-red-500/10 text-red-800',
        footerHint: '自动收口：执行完毕自动释放锁',
      };
    case 'sse_emit':
      return {
        Icon: Radio,
        bg: 'bg-indigo-600',
        softBg: 'bg-indigo-50 text-indigo-700',
        family: 'action',
        typeLabel: 'SSE 推送',
        accentBorder: 'border-l-indigo-600',
      };
    default:
      return {
        Icon: PlugZap,
        bg: 'bg-slate-600',
        softBg: 'bg-slate-100 text-slate-700',
        family: 'action',
        typeLabel: '步骤',
        accentBorder: 'border-l-slate-500',
      };
  }
}

export function formatCanvasNodeMeta(node: FlowNode, connectionName?: string): string {
  switch (node.type) {
    case 'api_trigger':
    case 'cron_trigger':
    case 'api_response':
      return summarizeNodeSubtitle(node);
    case 'redis_lock':
      return [
        connectionName || node.config.connectionCode,
        node.config.lockTtlSeconds ? `${node.config.lockTtlSeconds}s` : '',
      ]
        .filter(Boolean)
        .join(' · ');
    case 'db_transaction':
      return [
        connectionName || node.config.connectionCode,
        node.config.isolationLevel ? node.config.isolationLevel.toUpperCase() : '',
      ]
        .filter(Boolean)
        .join(' · ');
    case 'throw_error':
      return node.config.errorCode
        ? `${node.config.httpStatusCode} · ${node.config.errorCode}`
        : String(node.config.httpStatusCode);
    case 'early_return':
      return node.config.statusCode?.sourceType === 'const'
        ? `HTTP ${String(node.config.statusCode.value)}`
        : '';
    case 'connector_invoke': {
      const target =
        node.config.mode === 'inline_sql' ? node.config.actionKind : node.config.actionCode;
      return [connectionName || node.config.connectionCode, target].filter(Boolean).join(' · ');
    }
    case 'list_op':
      return node.config.operation;
    case 'foreach':
      return node.config.itemAlias || 'item';
    case 'while':
      return node.config.maxIterations ? `上限 ${node.config.maxIterations} 轮` : '';
    default:
      return '';
  }
}

export function describeDropTarget(
  target: { parentNodeId: string | 'root'; slot: string; index: number },
  findNodeName: (id: string) => string | undefined,
): string {
  if (target.parentNodeId === 'root') {
    return `主干流程 · 第 ${target.index + 1} 步`;
  }
  const parentName = findNodeName(target.parentNodeId) || target.parentNodeId;
  if (target.slot.startsWith('branch:')) {
    return `${parentName} (${target.slot.slice('branch:'.length)}) · 第 ${target.index + 1} 步`;
  }
  if (target.slot === 'try' || target.slot === 'catch' || target.slot === 'finally') {
    return `${parentName} [${target.slot.toUpperCase()}] · 第 ${target.index + 1} 步`;
  }
  return `${parentName} 内部 · 第 ${target.index + 1} 步`;
}
