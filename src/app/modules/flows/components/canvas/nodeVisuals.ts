import {
  AlertTriangle,
  ArrowRightCircle,
  Braces,
  Clock,
  CornerUpLeft,
  Database,
  GitBranch,
  GitFork,
  Globe,
  Layers,
  ListFilter,
  PlugZap,
  Repeat,
  RotateCw,
  ShieldAlert,
  Tag,
} from 'lucide-react';
import type { FlowNodeType } from '@/app/shared/types/apicenter';

export function getNodeVisual(type: FlowNodeType) {
  switch (type) {
    case 'api_trigger':
      return { Icon: Globe, bg: 'bg-[#3b82f6]', softBg: 'bg-blue-50 text-blue-600' };
    case 'cron_trigger':
      return { Icon: Clock, bg: 'bg-amber-500', softBg: 'bg-amber-50 text-amber-600' };
    case 'api_response':
      return { Icon: ArrowRightCircle, bg: 'bg-[#3b82f6]', softBg: 'bg-blue-50 text-blue-600' };
    case 'var_declare':
    case 'var_assign':
      return { Icon: Tag, bg: 'bg-sky-500', softBg: 'bg-sky-50 text-sky-600' };
    case 'list_op':
      return { Icon: ListFilter, bg: 'bg-cyan-500', softBg: 'bg-cyan-50 text-cyan-600' };
    case 'json_transform':
      return { Icon: Braces, bg: 'bg-indigo-500', softBg: 'bg-indigo-50 text-indigo-600' };
    case 'condition':
      return { Icon: GitBranch, bg: 'bg-violet-500', softBg: 'bg-violet-50 text-violet-600' };
    case 'foreach':
      return { Icon: Repeat, bg: 'bg-teal-500', softBg: 'bg-teal-50 text-teal-600' };
    case 'while':
      return { Icon: RotateCw, bg: 'bg-teal-600', softBg: 'bg-teal-50 text-teal-700' };
    case 'parallel':
      return { Icon: GitFork, bg: 'bg-purple-500', softBg: 'bg-purple-50 text-purple-600' };
    case 'try_catch':
      return { Icon: ShieldAlert, bg: 'bg-orange-500', softBg: 'bg-orange-50 text-orange-600' };
    case 'throw_error':
      return { Icon: AlertTriangle, bg: 'bg-rose-500', softBg: 'bg-rose-50 text-rose-600' };
    case 'early_return':
      return { Icon: CornerUpLeft, bg: 'bg-cyan-600', softBg: 'bg-cyan-50 text-cyan-700' };
    case 'http_request':
      return { Icon: Globe, bg: 'bg-emerald-500', softBg: 'bg-emerald-50 text-emerald-600' };
    case 'connector_invoke':
      return { Icon: PlugZap, bg: 'bg-emerald-600', softBg: 'bg-emerald-50 text-emerald-700' };
    case 'db_transaction':
      return { Icon: Database, bg: 'bg-amber-600', softBg: 'bg-amber-50 text-amber-700' };
    case 'cache_op':
      return { Icon: Layers, bg: 'bg-pink-500', softBg: 'bg-pink-50 text-pink-600' };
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
