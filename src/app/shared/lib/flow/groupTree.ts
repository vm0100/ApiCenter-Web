import type { FlowGroupDto } from '../../types/apicenter.ts';

export function flattenFlowGroups(groups: FlowGroupDto[]): FlowGroupDto[] {
  const flat: FlowGroupDto[] = [];
  const walk = (nodes: FlowGroupDto[]) => {
    for (const node of nodes) {
      flat.push(node);
      if (Array.isArray(node.children) && node.children.length > 0) {
        walk(node.children);
      }
    }
  };
  walk(groups);
  return flat;
}

export function collectFlowGroupSubtreeIds(tree: FlowGroupDto[], groupId: string): string[] {
  const collect = (node: FlowGroupDto, acc: string[]) => {
    acc.push(node.groupId);
    for (const child of node.children ?? []) {
      collect(child, acc);
    }
  };
  const find = (nodes: FlowGroupDto[]): string[] | null => {
    for (const node of nodes) {
      if (node.groupId === groupId) {
        const ids: string[] = [];
        collect(node, ids);
        return ids;
      }
      const found = find(node.children ?? []);
      if (found) return found;
    }
    return null;
  };
  return find(tree) ?? [];
}

export function getSubtreeFlowCount(node: FlowGroupDto): number {
  let total = node.flowCount;
  for (const child of node.children ?? []) {
    total += getSubtreeFlowCount(child);
  }
  return total;
}

export function buildFlowGroupPathOptions(
  tree: FlowGroupDto[],
  excludeSubtreeOfId?: string,
): Array<{ value: string; label: string }> {
  const options: Array<{ value: string; label: string }> = [];
  const walk = (nodes: FlowGroupDto[], parentPath: string) => {
    for (const node of nodes) {
      if (excludeSubtreeOfId && node.groupId === excludeSubtreeOfId) continue;
      const label = parentPath ? `${parentPath} / ${node.name}` : node.name;
      options.push({ value: node.groupId, label });
      walk(node.children ?? [], label);
    }
  };
  walk(tree, '');
  return options;
}

export function findFlowGroupPath(tree: FlowGroupDto[], groupId: string): string | null {
  const walk = (nodes: FlowGroupDto[], parentPath: string): string | null => {
    for (const node of nodes) {
      const path = parentPath ? `${parentPath} / ${node.name}` : node.name;
      if (node.groupId === groupId) return path;
      const found = walk(node.children ?? [], path);
      if (found) return found;
    }
    return null;
  };
  return walk(tree, '');
}
