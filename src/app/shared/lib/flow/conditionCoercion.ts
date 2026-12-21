import type {
  DataSchemaType,
  FlowDefinition,
  FlowNode,
  GlobalVariableDto,
  ParamMappingSpec,
  VariableTreeNode,
} from '../../types/apicenter.ts';
import { combineNodePath, getBranchPathSegment } from './nodeTree.ts';
import {
  collectAvailableVariables,
  resolveVariableNodeByPath,
} from './variableCatalog.ts';

export function summarizeNodeSubtitle(node: FlowNode): string {
  switch (node.type) {
    case 'api_trigger':
      return `${node.config.method} ${node.config.path}`;
    case 'cron_trigger':
      return `${node.config.cronExpression} (${node.config.timeZone})`;
    case 'api_response': {
      const sc = node.config.statusCode.sourceType === 'const' ? node.config.statusCode.value : '动态';
      return `HTTP ${String(sc)} · ${node.config.bodyMode.toUpperCase()}`;
    }
    default:
      return '';
  }
}

export function formatConstValueForInput(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export function parseConstValueByExpectedType(raw: string, expectedType?: string): unknown {
  const normalized = expectedType?.trim().toLowerCase();
  if (!normalized || normalized === 'any' || normalized === 'string') {
    return raw;
  }

  const trimmed = raw.trim();
  switch (normalized) {
    case 'integer': {
      if (raw === '' || !/^-?\d+$/.test(trimmed)) return raw;
      const num = Number(trimmed);
      return Number.isSafeInteger(num) ? num : raw;
    }
    case 'number': {
      if (raw === '' || !/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) return raw;
      const num = Number(trimmed);
      return Number.isFinite(num) ? num : raw;
    }
    case 'boolean': {
      const lower = trimmed.toLowerCase();
      if (lower === 'true') return true;
      if (lower === 'false') return false;
      return raw;
    }
    case 'array': {
      if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) return raw;
      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed) ? parsed : raw;
      } catch {
        return raw;
      }
    }
    case 'object': {
      if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return raw;
      try {
        const parsed = JSON.parse(trimmed);
        return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
          ? parsed
          : raw;
      } catch {
        return raw;
      }
    }
    default:
      return raw;
  }
}

export function resolveConditionRightExpectedType(
  operator: string,
  leftDataType?: DataSchemaType,
): DataSchemaType | undefined {
  if (operator === 'in') return 'array';
  if (operator === 'gt' || operator === 'gte' || operator === 'lt' || operator === 'lte') {
    return leftDataType === 'integer' || leftDataType === 'number' ? leftDataType : 'number';
  }
  return leftDataType;
}

export function recoerceConstSpec(spec: ParamMappingSpec, expectedType?: string): ParamMappingSpec {
  if (spec.sourceType !== 'const') return spec;
  return {
    sourceType: 'const',
    value: parseConstValueByExpectedType(formatConstValueForInput(spec.value), expectedType),
  };
}

export function normalizeConditionRuleConstValues(
  dsl: FlowDefinition,
  globalVariables: GlobalVariableDto[],
): FlowDefinition {
  const cloned = structuredClone(dsl);

  const normalizeRules = (
    rules: Array<{
      left: ParamMappingSpec;
      operator: string;
      right?: ParamMappingSpec;
    }>,
    variables: VariableTreeNode[],
  ) => {
    for (const rule of rules) {
      if (
        rule.operator === 'is_empty' ||
        rule.operator === 'is_not_empty' ||
        rule.right?.sourceType !== 'const'
      ) {
        continue;
      }
      const leftDataType =
        rule.left.sourceType === 'select' && rule.left.path
          ? resolveVariableNodeByPath(variables, rule.left.path)?.dataType
          : undefined;
      rule.right = recoerceConstSpec(
        rule.right,
        resolveConditionRightExpectedType(rule.operator, leftDataType),
      );
    }
  };

  const walk = (nodes: FlowNode[], parentPath: string | null) => {
    for (const node of nodes) {
      const nodePath = combineNodePath(parentPath, node.name);
      switch (node.type) {
        case 'condition': {
          const variables = collectAvailableVariables(cloned, nodePath, globalVariables);
          for (const branch of node.config.branches) {
            if (!branch.isDefault && branch.rules) {
              normalizeRules(branch.rules, variables);
            }
            walk(branch.steps, combineNodePath(nodePath, getBranchPathSegment(node, branch)));
          }
          break;
        }
        case 'while': {
          const variables = collectAvailableVariables(cloned, nodePath, globalVariables);
          normalizeRules(node.config.rules, variables);
          walk(node.config.steps, nodePath);
          break;
        }
        case 'foreach':
          walk(node.config.steps, nodePath);
          break;
        case 'parallel':
          for (const branch of node.config.branches) {
            walk(branch.steps, combineNodePath(nodePath, getBranchPathSegment(node, branch)));
          }
          break;
        case 'try_catch':
          walk(node.config.trySteps, combineNodePath(nodePath, 'try'));
          walk(node.config.catchSteps, combineNodePath(nodePath, 'catch'));
          break;
        case 'db_transaction':
          walk(node.config.steps, nodePath);
          break;
        default:
          break;
      }
    }
  };

  walk(cloned.steps, null);
  return cloned;
}
