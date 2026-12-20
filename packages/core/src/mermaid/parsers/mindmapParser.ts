import { DEFAULT_MERMAID_LIMITS } from '../../types/mermaid';
import type { IMermaidLimits, IMermaidWarning } from '../../types/mermaid';
import { type IMindmapIr, type IMindmapNodeIr, normalizeMermaidLabel } from '../ir';
import { MermaidError } from '../mermaidError';

const DECORATORS: ReadonlyArray<[string, string]> = [
  ['((', '))'],
  ['([', '])'],
  ['{{', '}}'],
  ['[', ']'],
  ['(', ')'],
];

/** 去除 mindmap 节点外层括弧装饰（如 `root((中心主题))` → `中心主题`） */
function cleanMindmapNodeText(trimmed: string): string {
  // 去掉可选前缀 ID（如 `root((主题))` / `id[主题]`）
  const withPrefix =
    /^[A-Za-z0-9_-]+\s*(\(\([\s\S]+\)\)|\(\[[\s\S]+\]\)|\{\{[\s\S]+\}\}|\[[\s\S]+\]|\([\s\S]+\))$/.exec(
      trimmed,
    );
  let body = withPrefix ? withPrefix[1]! : trimmed;

  for (const [open, close] of DECORATORS) {
    if (body.startsWith(open) && body.endsWith(close) && body.length > open.length + close.length) {
      body = body.slice(open.length, body.length - close.length);
      break;
    }
  }
  return normalizeMermaidLabel(body);
}

function measureIndent(raw: string): number {
  let indent = 0;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === ' ') indent += 1;
    else if (ch === '\t') indent += 2;
    else break;
  }
  return indent;
}

export function parseMindmap(
  bodyLines: Array<{ line: number; raw: string; trimmed: string }>,
  limits: IMermaidLimits = DEFAULT_MERMAID_LIMITS,
): IMindmapIr {
  const warnings: IMermaidWarning[] = [];
  const stack: Array<{ indent: number; node: IMindmapNodeIr }> = [];
  let root: IMindmapNodeIr | null = null;
  let nodeCount = 0;

  for (const { line, raw, trimmed } of bodyLines) {
    if (trimmed.startsWith('::icon(') || trimmed.startsWith(':::')) {
      warnings.push({ code: 'UNSUPPORTED_SYNTAX_SKIPPED', line, detail: 'mindmap-decorator' });
      continue;
    }

    const indent = measureIndent(raw);
    const text = cleanMindmapNodeText(trimmed);
    if (!text) continue;

    nodeCount++;
    if (nodeCount > limits.maxNodes) {
      throw new MermaidError('MERMAID_LIMIT_EXCEEDED', '思维导图节点数超过上限', {
        limit: limits.maxNodes,
        actual: nodeCount,
      });
    }

    const node: IMindmapNodeIr = { text, children: [] };

    if (!root) {
      root = node;
      stack.push({ indent, node });
      continue;
    }

    while (stack.length > 1 && stack[stack.length - 1]!.indent >= indent) {
      stack.pop();
    }

    const parent = stack[stack.length - 1]!;
    if (indent <= parent.indent && stack.length === 1) {
      // 多个同级根节点时挂到根下，保持单根树不变量
      root.children.push(node);
      stack.push({ indent: parent.indent + 1, node });
    } else {
      parent.node.children.push(node);
      stack.push({ indent, node });
    }
  }

  if (!root) {
    throw new MermaidError('MERMAID_SYNTAX_ERROR', '思维导图中未解析到根节点', { line: 1 });
  }

  return {
    kind: 'mindmap',
    root,
    nodeCount,
    warnings,
  };
}
