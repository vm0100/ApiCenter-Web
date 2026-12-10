export interface ScriptExportMember {
  name: string;
  params: string[];
  detail: string;
  documentation?: string;
  kind: 'method' | 'property';
}

export interface ScriptCompletionModule {
  code: string;
  name?: string;
  description?: string;
  exports?: ScriptExportMember[];
}

export interface ScriptCompletionPackage {
  alias: string;
  packageName?: string;
  description?: string;
  exports?: ScriptExportMember[];
}

export interface ScriptCompletionContextData {
  jsModules?: ScriptCompletionModule[];
  jsPackages?: ScriptCompletionPackage[];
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
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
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
      if (depth === 0) {
        return code.slice(openBraceIndex + 1, i);
      }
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
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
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
      /export\s+(?:declare\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(([^)]*)\)\s*(?::\s*([^;]+))?/g;
    let m: RegExpExecArray | null;
    while ((m = dtsFnRe.exec(dtsContent)) !== null) {
      const name = m[1];
      const rawParams = m[2].trim();
      const returnType = m[3]?.trim() || 'unknown';
      const params = splitParams(rawParams);
      byName.set(name, {
        name,
        params,
        detail: `(${rawParams}) => ${returnType}`,
        kind: 'method',
      });
    }

    const dtsConstRe =
      /export\s+(?:declare\s+)?(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*:\s*([^;]+)/g;
    while ((m = dtsConstRe.exec(dtsContent)) !== null) {
      const name = m[1];
      if (!byName.has(name)) {
        byName.set(name, {
          name,
          params: [],
          detail: m[2].trim(),
          kind: 'property',
        });
      }
    }
  }

  if (code) {
    const fnSigs = indexLocalFunctionSignatures(code);

    const upsertCodeExport = (name: string, kind: 'method' | 'property', params: string[]) => {
      if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) return;
      if (byName.has(name)) return;
      byName.set(name, {
        name,
        params,
        detail: kind === 'method' ? `(${params.join(', ')}) => any` : 'export value',
        kind,
      });
    };

    const objExportMatch = /module\.exports\s*=\s*\{/.exec(code);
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

    const propAssignRe = /(?:module\.)?exports\.([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*([^\n;]+)/g;
    let m: RegExpExecArray | null;
    while ((m = propAssignRe.exec(code)) !== null) {
      const name = m[1];
      const rhs = m[2].trim();
      const inlineArrow = /^(?:async\s*)?(?:\(([^)]*)\)|([A-Za-z_$][A-Za-z0-9_$]*))\s*=>/.exec(rhs);
      const inlineFn = /^(?:async\s+)?function(?:\s+[A-Za-z_$][A-Za-z0-9_$]*)?\s*\(([^)]*)\)/.exec(rhs);
      if (inlineArrow) {
        upsertCodeExport(name, 'method', splitParams(inlineArrow[1] ?? inlineArrow[2] ?? ''));
      } else if (inlineFn) {
        upsertCodeExport(name, 'method', splitParams(inlineFn[1]));
      } else if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(rhs) && fnSigs.has(rhs)) {
        upsertCodeExport(name, 'method', fnSigs.get(rhs) ?? []);
      } else {
        upsertCodeExport(name, 'property', []);
      }
    }
  }

  return Array.from(byName.values());
}

export function collectRequireAliases(sourceText: string): Map<string, string> {
  const aliases = new Map<string, string>();
  const re = /(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*require\(\s*['"]([^'"]+)['"]\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sourceText)) !== null) {
    aliases.set(m[1], m[2]);
  }
  return aliases;
}

export function buildMemberMethodSnippet(member: ScriptExportMember): string {
  if (member.kind !== 'method') return member.name;
  if (member.params.length === 0) return `${member.name}()`;
  const args = member.params.map((p, idx) => `\${${idx + 1}:${p}}`).join(', ');
  return `${member.name}(${args})`;
}

export interface ResolvedMemberAccess {
  isMemberAccess: boolean;
  owner?: string;
  partial?: string;
  members: ScriptExportMember[];
  sourceLabel?: string;
}

export function resolveImportedMemberAccess(
  linePrefix: string,
  fullSourceText: string,
  ctx?: ScriptCompletionContextData,
  builtinMembers?: Record<string, ScriptExportMember[]>,
): ResolvedMemberAccess {
  const chainedMatch = /\.[A-Za-z_$][A-Za-z0-9_$]*\.([A-Za-z0-9_$]*)$/.exec(linePrefix);
  if (chainedMatch) {
    return {
      isMemberAccess: true,
      partial: chainedMatch[1],
      members: [],
    };
  }

  const match = /(?:^|[^\w$.])([A-Za-z_$][A-Za-z0-9_$]*)\.([A-Za-z0-9_$]*)$/.exec(linePrefix);
  if (!match) {
    return { isMemberAccess: false, members: [] };
  }

  const owner = match[1];
  const partial = match[2];

  if (builtinMembers && Object.prototype.hasOwnProperty.call(builtinMembers, owner)) {
    return {
      isMemberAccess: true,
      owner,
      partial,
      members: builtinMembers[owner],
      sourceLabel: owner,
    };
  }

  const findDepExports = (
    depId: string,
  ): { members: ScriptExportMember[]; sourceLabel: string } | null => {
    const mod = ctx?.jsModules?.find((m) => m.code === depId);
    if (mod) {
      return {
        members: mod.exports ?? [],
        sourceLabel: mod.name ? `${mod.code} (${mod.name})` : mod.code,
      };
    }
    const pkg = ctx?.jsPackages?.find((p) => p.alias === depId || p.packageName === depId);
    if (pkg) {
      return {
        members: pkg.exports ?? [],
        sourceLabel: pkg.packageName ? `${pkg.alias} (${pkg.packageName})` : pkg.alias,
      };
    }
    return null;
  };

  const direct = findDepExports(owner);
  if (direct) {
    return {
      isMemberAccess: true,
      owner,
      partial,
      members: direct.members,
      sourceLabel: direct.sourceLabel,
    };
  }

  const aliases = collectRequireAliases(fullSourceText);
  const requiredId = aliases.get(owner);
  if (requiredId) {
    const viaRequire = findDepExports(requiredId);
    if (viaRequire) {
      return {
        isMemberAccess: true,
        owner,
        partial,
        members: viaRequire.members,
        sourceLabel: viaRequire.sourceLabel,
      };
    }
  }

  return {
    isMemberAccess: true,
    owner,
    partial,
    members: [],
  };
}
