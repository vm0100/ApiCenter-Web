import type {
  ExecutionDetailDto,
  ExecutionNodeRecordDto,
  FlowNode,
  ProjectedNodeState,
} from '../../types/apicenter.ts';
import {
  combineNodePath,
  getBranchPathSegment,
  NODE_PATH_SEPARATOR,
} from './nodeTree.ts';

export function indexRecordsByScope(
  nodes: ExecutionNodeRecordDto[],
): Map<string, ExecutionNodeRecordDto[]> {
  const map = new Map<string, ExecutionNodeRecordDto[]>();
  for (const rec of nodes) {
    const key = `${rec.scopePath}::${rec.nodeId}`;
    const list = map.get(key);
    if (list) list.push(rec);
    else map.set(key, [rec]);
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.attempt - b.attempt || a.seqNo - b.seqNo);
  }
  return map;
}

export function projectReplayNodes(
  detail: ExecutionDetailDto,
  recordIndex: Map<string, ExecutionNodeRecordDto[]>,
  activeIterations: Record<string, number>,
): Map<string, ProjectedNodeState> {
  const result = new Map<string, ProjectedNodeState>();
  if (!detail.flowDsl) return result;

  const recordOne = (nodePath: string, scopePath: string) => {
    const attempts = recordIndex.get(`${scopePath}::${nodePath}`) ?? [];
    const latest = attempts[attempts.length - 1] ?? null;
    result.set(nodePath, {
      scopePath: `${scopePath}/${nodePath}`,
      status: latest ? latest.status : 'skipped',
      durationMs: latest ? latest.durationMs : null,
      attempt: latest ? latest.attempt : 0,
      totalAttempts: attempts.length,
      latestRecord: latest,
      allAttempts: attempts,
    });
  };

  const walk = (nodes: FlowNode[], parentPath: string | null, parentScope: string) => {
    for (const node of nodes) {
      const nodePath = combineNodePath(parentPath, node.name);
      recordOne(nodePath, parentScope);
      const containerScopePrefix = `${parentScope}/${node.name}`;
      switch (node.type) {
        case 'condition':
          for (const b of node.config.branches) {
            const seg = getBranchPathSegment(node, b);
            walk(b.steps, combineNodePath(nodePath, seg), `${containerScopePrefix}[${seg}]`);
          }
          break;
        case 'foreach':
        case 'while': {
          const iter = activeIterations[nodePath] ?? activeIterations[node.name] ?? 0;
          walk(node.config.steps, nodePath, `${containerScopePrefix}[${iter}]`);
          break;
        }
        case 'parallel':
          for (const b of node.config.branches) {
            const seg = getBranchPathSegment(node, b);
            walk(b.steps, combineNodePath(nodePath, seg), `${containerScopePrefix}[${seg}]`);
          }
          break;
        case 'try_catch':
          walk(node.config.trySteps, combineNodePath(nodePath, 'try'), `${containerScopePrefix}[try]`);
          walk(node.config.catchSteps, combineNodePath(nodePath, 'catch'), `${containerScopePrefix}[catch]`);
          break;
        case 'db_transaction':
          walk(node.config.steps, nodePath, `${containerScopePrefix}[tx]`);
          break;
        default:
          break;
      }
    }
  };

  if (detail.flowDsl.trigger) {
    recordOne(detail.flowDsl.trigger.name, 'root');
  }
  walk(detail.flowDsl.steps, null, 'root');
  if (detail.flowDsl.response) {
    recordOne(detail.flowDsl.response.name, 'root');
  }
  return result;
}

export function extractScopeIterations(scopePath: string): Record<string, number> {
  const iterations: Record<string, number> = {};
  const iterRe = /\/([^/[]+)\[(\d+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = iterRe.exec(scopePath)) !== null) {
    iterations[match[1]] = Number(match[2]);
  }
  return iterations;
}

export function findFirstFailureFocus(nodes: ExecutionNodeRecordDto[]): {
  scopePath: string;
  nodeId: string;
  iterations: Record<string, number>;
} | null {
  const failed = nodes.find((r) => r.status === 'failed');
  if (!failed) return null;
  return {
    scopePath: failed.scopePath,
    nodeId: failed.nodeId,
    iterations: extractScopeIterations(failed.scopePath),
  };
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractLoopIterationCounts(
  nodes: ExecutionNodeRecordDto[],
  loopNodeId: string,
): number[] {
  const indices = new Set<number>();
  const loopName = loopNodeId.split(NODE_PATH_SEPARATOR).pop() ?? loopNodeId;
  const re = new RegExp(`/${escapeRegExp(loopName)}\\[(\\d+)\\]`);
  for (const r of nodes) {
    const m = re.exec(r.scopePath);
    if (m) indices.add(Number(m[1]));
  }
  return Array.from(indices).sort((a, b) => a - b);
}
