export interface ScriptExportMember {
  name: string;
  params: string[];
  detail: string;
  kind: 'method' | 'property';
}

function splitParams(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  return trimmed
    .split(',')
    .map((part) => part.split('=')[0].split(':')[0].trim().replace(/^\.\.\./, '').replace(/\?$/, ''))
    .filter((name) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name));
}

function indexLocalFunctionSignatures(code: string): Map<string, string[]> {
  const sigs = new Map<string, string[]>();

  const fnDeclRe = /(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(([^)]*)\)/g;
  let m: RegExpExecArray | null;
  while ((m = fnDeclRe.exec(code)) !== null) {
    sigs.set(m[1], splitParams(m[2]));
  }

  const varArrowRe =
    /(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(?:async\s*)?(?:\(([^)]*)\)|([A-Za-z_$][A-Za-z0-9_$]*))\s*=>/g;
  while ((m = varArrowRe.exec(code)) !== null) {
    sigs.set(m[1], splitParams(m[2] ?? m[3] ?? ''));
  }

  const varFnRe =
    /(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(?:async\s+)?function(?:\s+[A-Za-z_$][A-Za-z0-9_$]*)?\s*\(([^)]*)\)/g;
  while ((m = varFnRe.exec(code)) !== null) {
    sigs.set(m[1], splitParams(m[2]));
  }

  return sigs;
}

function extractBalancedObjectBody(code: string, openBraceIndex: number): string | null {
  let depth = 0;
  let quote: '"' | "'" | '`' | null = null;
  let escaped = false;

  for (let i = openBraceIndex; i < code.length; i += 1) {
    const ch = code[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return code.slice(openBraceIndex + 1, i);
    }
  }
  return null;
}

function splitTopLevelProperties(body: string): string[] {
  const items: string[] = [];
  let braceDepth = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: '"' | "'" | '`' | null = null;
  let escaped = false;
  let start = 0;

  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '{') braceDepth += 1;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === '(') parenDepth += 1;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === '[') bracketDepth += 1;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === ',' && braceDepth === 0 && parenDepth === 0 && bracketDepth === 0) {
      items.push(body.slice(start, i));
      start = i + 1;
    }
  }
  items.push(body.slice(start));
  return items.map((s) => s.trim()).filter(Boolean);
}

export function extractScriptExports(
  code?: string | null,
  dtsContent?: string | null,
): ScriptExportMember[] {
  const byName = new Map<string, ScriptExportMember>();

  if (dtsContent) {
    const dtsFnRe =
      /(?:export\s+(?:declare\s+)?)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(([^)]*)\)\s*(?::\s*([^;]+))?/g;
    let m: RegExpExecArray | null;
    while ((m = dtsFnRe.exec(dtsContent)) !== null) {
      const name = m[1];
      const rawParams = m[2].trim();
      const returnType = m[3]?.trim() || 'unknown';
      byName.set(name, {
        name,
        params: splitParams(rawParams),
        detail: `(${rawParams}) => ${returnType}`,
        kind: 'method',
      });
    }

    const dtsMethodRe = /^\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\(([^)]*)\)\s*(?::\s*([^;]+))?;/gm;
    while ((m = dtsMethodRe.exec(dtsContent)) !== null) {
      const name = m[1];
      if (byName.has(name)) continue;
      const rawParams = m[2].trim();
      const returnType = m[3]?.trim() || 'unknown';
      byName.set(name, {
        name,
        params: splitParams(rawParams),
        detail: `(${rawParams}) => ${returnType}`,
        kind: 'method',
      });
    }
  }

  if (code) {
    const fnSigs = indexLocalFunctionSignatures(code);
    const upsertCodeExport = (name: string, kind: 'method' | 'property', params: string[]) => {
      if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) || byName.has(name)) return;
      byName.set(name, {
        name,
        params,
        detail: kind === 'method' ? `(${params.join(', ')}) => any` : 'export value',
        kind,
      });
    };

    const objExportMatch = /(?:export\s+default|module\.exports\s*=)\s*\{/.exec(code);
    if (objExportMatch) {
      const openIdx = objExportMatch.index + objExportMatch[0].length - 1;
      const objBody = extractBalancedObjectBody(code, openIdx);
      if (objBody) {
        for (const entry of splitTopLevelProperties(objBody)) {
          const methodShorthand = /^(?:async\s+)?([A-Za-z_$][A-Za-z0-9_$]*)\s*\(([^)]*)\)/.exec(entry);
          if (methodShorthand) {
            upsertCodeExport(methodShorthand[1], 'method', splitParams(methodShorthand[2]));
            continue;
          }
          const colonMatch = /^([A-Za-z_$][A-Za-z0-9_$]*)\s*:\s*([\s\S]+)$/.exec(entry);
          if (colonMatch) {
            const key = colonMatch[1];
            const rhs = colonMatch[2].trim();
            const inlineArrow = /^(?:async\s*)?(?:\(([^)]*)\)|([A-Za-z_$][A-Za-z0-9_$]*))\s*=>/.exec(rhs);
            const inlineFn = /^(?:async\s+)?function(?:\s+[A-Za-z_$][A-Za-z0-9_$]*)?\s*\(([^)]*)\)/.exec(rhs);
            if (inlineArrow) {
              upsertCodeExport(key, 'method', splitParams(inlineArrow[1] ?? inlineArrow[2] ?? ''));
            } else if (inlineFn) {
              upsertCodeExport(key, 'method', splitParams(inlineFn[1]));
            } else if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(rhs) && fnSigs.has(rhs)) {
              upsertCodeExport(key, 'method', fnSigs.get(rhs) ?? []);
            } else {
              upsertCodeExport(key, 'property', []);
            }
            continue;
          }
          const identMatch = /^([A-Za-z_$][A-Za-z0-9_$]*)$/.exec(entry);
          if (identMatch) {
            const name = identMatch[1];
            const sig = fnSigs.get(name);
            upsertCodeExport(name, sig ? 'method' : 'property', sig ?? []);
          }
        }
      }
    }

    const defaultFnMatch =
      /export\s+default\s+(?:async\s+)?function(?:\s+[A-Za-z_$][A-Za-z0-9_$]*)?\s*\(([^)]*)\)/.exec(code);
    if (defaultFnMatch && byName.size === 0) {
      upsertCodeExport('default', 'method', splitParams(defaultFnMatch[1]));
    }
  }

  return Array.from(byName.values());
}
