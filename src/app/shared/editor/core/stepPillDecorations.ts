import type { VariableTreeNode } from '@/app/shared/types/apicenter';

export interface StepIdReferenceSpan {
  /** Inclusive start offset of the nodeId token (or quoted literal) inside the source string. */
  start: number;
  /** Exclusive end offset of the nodeId token (or quoted literal) inside the source string. */
  end: number;
  /** Full reference start offset (start of `steps`). */
  refStart: number;
  nodeId: string;
  displayName: string;
}

function isIdentStart(ch: string): boolean {
  return /[A-Za-z_$]/.test(ch);
}

function isIdentPart(ch: string): boolean {
  return /[A-Za-z0-9_$]/.test(ch);
}

function skipWhitespace(source: string, index: number): number {
  let i = index;
  while (i < source.length && /\s/.test(source[i])) i += 1;
  return i;
}

/**
 * Extracts `nodeId -> displayName` from the `steps` root group in VariableTreeNode[].
 */
export function buildStepDisplayMapFromVariables(
  variables?: VariableTreeNode[],
): Record<string, string> {
  const map: Record<string, string> = {};
  const stepsGroup = variables?.find((v) => v.key === 'steps');
  if (!stepsGroup?.children) return map;
  for (const child of stepsGroup.children) {
    if (child.key) {
      map[child.key] = child.label || child.description || child.key;
    }
  }
  return map;
}

/**
 * Lexically scans JS source (skipping comments and string/template literals) for
 * `steps.<nodeId>` and `steps['<nodeId>']` / `steps["<nodeId>"]` references whose
 * `nodeId` exists in `stepDisplayMap`.
 */
export function findStepIdReferences(
  source: string,
  stepDisplayMap: Record<string, string>,
): StepIdReferenceSpan[] {
  const spans: StepIdReferenceSpan[] = [];
  if (!source || Object.keys(stepDisplayMap).length === 0) return spans;

  const len = source.length;
  let i = 0;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    // Single-line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') i += 1;
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }

    // String or template literal (skip literal content)
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i += 1;
      while (i < len) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    if (isIdentStart(ch)) {
      const prev = i > 0 ? source[i - 1] : '';
      const refStart = i;
      let wordEnd = i + 1;
      while (wordEnd < len && isIdentPart(source[wordEnd])) wordEnd += 1;
      const word = source.slice(refStart, wordEnd);
      i = wordEnd;

      // Must be standalone `steps` identifier (not `foo.steps` or `mysteps`)
      if (word !== 'steps' || prev === '.' || prev === '$') continue;

      let cursor = skipWhitespace(source, wordEnd);
      // Optional chaining `?.` (supports both `steps?.nodeId` and `steps?.['nodeId']`)
      let hasDot = false;
      if (source[cursor] === '?' && source[cursor + 1] === '.') {
        cursor = skipWhitespace(source, cursor + 2);
        hasDot = true;
      } else if (source[cursor] === '.') {
        cursor = skipWhitespace(source, cursor + 1);
        hasDot = true;
      }

      if (hasDot && cursor < len && isIdentStart(source[cursor])) {
        const keyStart = cursor;
        let keyEnd = keyStart + 1;
        while (keyEnd < len && isIdentPart(source[keyEnd])) keyEnd += 1;
        const nodeId = source.slice(keyStart, keyEnd);
        const displayName = Object.prototype.hasOwnProperty.call(stepDisplayMap, nodeId)
          ? stepDisplayMap[nodeId]
          : undefined;
        if (displayName) {
          spans.push({ start: keyStart, end: keyEnd, refStart, nodeId, displayName });
        }
        i = keyEnd;
        continue;
      }

      if (source[cursor] === '[') {
        const innerStart = skipWhitespace(source, cursor + 1);
        const quote = source[innerStart];
        if (quote === "'" || quote === '"') {
          let qEnd = innerStart + 1;
          while (qEnd < len) {
            if (source[qEnd] === '\\') {
              qEnd += 2;
              continue;
            }
            if (source[qEnd] === quote) break;
            qEnd += 1;
          }
          if (qEnd < len && source[qEnd] === quote) {
            const closeBracket = skipWhitespace(source, qEnd + 1);
            if (source[closeBracket] === ']') {
              const nodeId = source.slice(innerStart + 1, qEnd);
              const displayName = Object.prototype.hasOwnProperty.call(stepDisplayMap, nodeId)
                ? stepDisplayMap[nodeId]
                : undefined;
              if (displayName) {
                spans.push({
                  start: innerStart,
                  end: qEnd + 1,
                  refStart,
                  nodeId,
                  displayName,
                });
              }
              i = closeBracket + 1;
            }
          }
        }
      }
      continue;
    }

    i += 1;
  }

  return spans;
}

/**
 * Returns true if any cursor/selection range (inclusive of token boundaries) overlaps `[startOffset, endOffset]`.
 */
export function isRangeTouchedByOffsets(
  startOffset: number,
  endOffset: number,
  selections: ReadonlyArray<{ startOffset: number; endOffset: number }>,
): boolean {
  for (const sel of selections) {
    if (sel.startOffset <= endOffset && sel.endOffset >= startOffset) {
      return true;
    }
  }
  return false;
}

/**
 * Formats an expression string for single-line read-only UI preview by substituting
 * known `steps.<nodeId>` tokens with their human-readable node display name.
 */
export function formatStepExpressionPreview(
  expression: string,
  stepDisplayMap: Record<string, string>,
): string {
  const spans = findStepIdReferences(expression, stepDisplayMap);
  if (spans.length === 0) return expression;
  let result = '';
  let last = 0;
  for (const span of spans) {
    result += expression.slice(last, span.start);
    result += `[${span.displayName}]`;
    last = span.end;
  }
  result += expression.slice(last);
  return result;
}

type MonacoLike = {
  Range: new (
    startLineNumber: number,
    startColumn: number,
    endLineNumber: number,
    endColumn: number,
  ) => unknown;
};

type MonacoEditorLike = {
  getModel: () => {
    getValue: () => string;
    getPositionAt: (offset: number) => { lineNumber: number; column: number };
    getOffsetAt: (pos: { lineNumber: number; column: number }) => number;
  } | null;
  getSelections: () => ReadonlyArray<{
    getStartPosition: () => { lineNumber: number; column: number };
    getEndPosition: () => { lineNumber: number; column: number };
  }> | null;
};

type DecorationsCollectionLike = {
  set: (decorations: Array<never>) => unknown;
};

export function applyStepPillDecorations(
  editor: MonacoEditorLike,
  monaco: MonacoLike,
  collection: DecorationsCollectionLike,
  stepDisplayMap?: Record<string, string>,
): void {
  const model = editor.getModel();
  if (!model || !stepDisplayMap || Object.keys(stepDisplayMap).length === 0) {
    collection.set([]);
    return;
  }

  const source = model.getValue();
  const spans = findStepIdReferences(source, stepDisplayMap);
  if (spans.length === 0) {
    collection.set([]);
    return;
  }

  const selectionOffsets = (editor.getSelections() ?? []).map((sel) => ({
    startOffset: model.getOffsetAt(sel.getStartPosition()),
    endOffset: model.getOffsetAt(sel.getEndPosition()),
  }));

  const decorations = spans.map((span) => {
    const startPos = model.getPositionAt(span.start);
    const endPos = model.getPositionAt(span.end);
    const range = new monaco.Range(
      startPos.lineNumber,
      startPos.column,
      endPos.lineNumber,
      endPos.column,
    );
    const editing = isRangeTouchedByOffsets(span.start, span.end, selectionOffsets);
    const hoverMessage = {
      value: `**${span.displayName}**\n\n节点 ID: \`${span.nodeId}\``,
    };

    if (editing) {
      return {
        range,
        options: {
          inlineClassName: 'apicenter-step-id-editing',
          hoverMessage,
        },
      };
    }

    return {
      range,
      options: {
        inlineClassName: 'apicenter-step-id-hidden',
        after: {
          content: span.displayName,
          inlineClassName: 'apicenter-step-pill',
        },
        hoverMessage,
      },
    };
  });

  collection.set(decorations as Array<never>);
}
