import type { LineArrow, ShapeType } from '../../types';
import { DEFAULT_MERMAID_LIMITS } from '../../types/mermaid';
import type { IMermaidLimits, IMermaidWarning, MermaidDirection } from '../../types/mermaid';
import {
  type IFlowchartEdgeIr,
  type IFlowchartIr,
  type IFlowchartNodeIr,
  type IFlowchartSubgraphIr,
  type IRawNodeStyle,
  normalizeMermaidLabel,
} from '../ir';
import { MermaidError } from '../mermaidError';

interface IParsedNodeToken {
  id: string;
  label?: string;
  shapeType?: ShapeType;
  explicitShape: boolean;
  className?: string;
}

interface IParsedEdgeToken {
  dashed: boolean;
  strokeWidth: number;
  startArrow: LineArrow;
  endArrow: LineArrow;
  label?: string;
}

/** 按闭合符优先级从长到短匹配 12 种 Mermaid 节点形状 */
const SHAPE_PATTERNS: ReadonlyArray<{ open: string; close: string; shapeType: ShapeType }> = [
  { open: '(((', close: ')))', shapeType: 'ellipse' },
  { open: '([', close: '])', shapeType: 'stadium' },
  { open: '[(', close: ')]', shapeType: 'eng-database' },
  { open: '[[', close: ']]', shapeType: 'predefined-process' },
  { open: '((', close: '))', shapeType: 'ellipse' },
  { open: '{{', close: '}}', shapeType: 'hexagon' },
  { open: '[/', close: '/]', shapeType: 'parallelogram-right' },
  { open: '[\\', close: '\\]', shapeType: 'parallelogram-left' },
  { open: '[/', close: '\\]', shapeType: 'trapezoid-up' },
  { open: '[\\', close: '/]', shapeType: 'trapezoid-down' },
  { open: '[', close: ']', shapeType: 'rect' },
  { open: '(', close: ')', shapeType: 'round-rect' },
  { open: '{', close: '}', shapeType: 'diamond' },
];

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function normalizeHex(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const v = raw.trim();
  if (!HEX_COLOR_RE.test(v)) return undefined;
  if (v.length === 4) {
    return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`.toLowerCase();
  }
  return v.toLowerCase();
}

function parseCssStyleList(raw: string): IRawNodeStyle {
  const out: IRawNodeStyle = {};
  for (const part of raw.split(',')) {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) continue;
    const key = part.slice(0, colonIdx).trim().toLowerCase();
    const val = part.slice(colonIdx + 1).trim();
    if (key === 'fill') {
      const hex = normalizeHex(val);
      if (hex) out.fill = hex;
    } else if (key === 'stroke') {
      const hex = normalizeHex(val);
      if (hex) out.stroke = hex;
    } else if (key === 'color') {
      const hex = normalizeHex(val);
      if (hex) out.textColor = hex;
    } else if (key === 'stroke-width') {
      const n = Number.parseFloat(val);
      if (Number.isFinite(n) && n > 0 && n <= 8) out.strokeWidth = n;
    } else if (key === 'stroke-dasharray') {
      if (val && val !== '0' && val !== 'none') out.dashed = true;
    }
  }
  return out;
}

/** 解析单个节点 token（如 `A[开始]`、`B{是否通过}:::warn` 或裸 `C`） */
function parseNodeToken(rawToken: string): IParsedNodeToken | null {
  let token = rawToken.trim();
  if (!token) return null;

  let className: string | undefined;
  const clsIdx = token.lastIndexOf(':::');
  if (clsIdx > 0) {
    className = token.slice(clsIdx + 3).trim();
    token = token.slice(0, clsIdx).trim();
  }

  const idMatch = /^([A-Za-z0-9_\-\u4e00-\u9fff]+)/.exec(token);
  if (!idMatch) return null;
  const id = idMatch[1]!;
  const rest = token.slice(id.length).trim();

  if (!rest) {
    return { id, explicitShape: false, className };
  }

  for (const p of SHAPE_PATTERNS) {
    if (
      rest.startsWith(p.open) &&
      rest.endsWith(p.close) &&
      rest.length >= p.open.length + p.close.length
    ) {
      const inner = rest.slice(p.open.length, rest.length - p.close.length);
      return {
        id,
        label: normalizeMermaidLabel(inner),
        shapeType: p.shapeType,
        explicitShape: true,
        className,
      };
    }
  }

  return null;
}

/** 识别边操作符并映射线型与箭头 */
function classifyEdgeOp(rawOp: string, label?: string): IParsedEdgeToken {
  const op = rawOp.replace(/\s*\|[^|\r\n]*\|$/, '').trim();
  const dashed = op.includes('.');
  const thick = op.includes('=');
  const strokeWidth = thick ? 2.5 : 1.5;

  let startArrow: LineArrow = 'none';
  if (op.startsWith('<')) startArrow = 'arrow';
  else if (op.startsWith('o')) startArrow = 'hollow-circle';

  let endArrow: LineArrow = 'none';
  if (op.endsWith('>')) endArrow = thick ? 'solid' : 'arrow';
  else if (op.endsWith('o')) endArrow = 'hollow-circle';
  else if (op.endsWith('x')) endArrow = 'arrow';

  return {
    dashed,
    strokeWidth,
    startArrow,
    endArrow,
    label: label ? normalizeMermaidLabel(label) : undefined,
  };
}

/**
 * 扫描一行语句，切分为交替的 [nodeToken, edgeToken, nodeToken, ...]。
 * 跳过括弧与引号内部的连接符，避免节点文本中含 `-->` 或 `-` 时误切。
 */
function tokenizeStatement(stmt: string): { nodes: string[]; edges: IParsedEdgeToken[] } {
  const nodes: string[] = [];
  const edges: IParsedEdgeToken[] = [];
  let i = 0;
  let start = 0;
  let inQuote: '"' | "'" | null = null;
  let bracketDepth = 0;

  const EDGE_RE =
    /^(?:<-->|o--o|<==>|-.->|-\.-|==>|===|-->|---|--o|--x|-\.\s+([^.\r\n]+?)\s+\.->|--\s+([^-\r\n]+?)\s+-->|--\s+([^-\r\n]+?)\s+---|==\s+([^=\r\n]+?)\s+==>)(?:\s*\|([^|\r\n]*)\|)?/;

  while (i < stmt.length) {
    const ch = stmt[i]!;
    if (inQuote) {
      if (ch === inQuote && stmt[i - 1] !== '\\') inQuote = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
      i++;
      continue;
    }
    if (ch === '[' || ch === '(' || ch === '{') {
      bracketDepth++;
      i++;
      continue;
    }
    if (ch === ']' || ch === ')' || ch === '}') {
      if (bracketDepth > 0) bracketDepth--;
      i++;
      continue;
    }
    if (bracketDepth === 0) {
      const slice = stmt.slice(i);
      const m = EDGE_RE.exec(slice);
      if (m) {
        const left = stmt.slice(start, i).trim();
        if (left) {
          nodes.push(left);
          const inlineLabel = m[1] ?? m[2] ?? m[3] ?? m[4];
          const pipeLabel = m[5];
          edges.push(classifyEdgeOp(m[0], pipeLabel ?? inlineLabel));
          i += m[0].length;
          start = i;
          continue;
        }
      }
    }
    i++;
  }

  const tail = stmt.slice(start).trim();
  if (tail) nodes.push(tail);
  return { nodes, edges };
}

/** 拆分同一行中用 `;` 分隔的多条语句（忽略引号内分号） */
function splitSemicolons(line: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let inQuote: '"' | "'" | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (inQuote) {
      if (ch === inQuote && line[i - 1] !== '\\') inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
      continue;
    }
    if (ch === ';') {
      const part = line.slice(start, i).trim();
      if (part) parts.push(part);
      start = i + 1;
    }
  }
  const rest = line.slice(start).trim();
  if (rest) parts.push(rest);
  return parts;
}

export function parseFlowchart(
  direction: MermaidDirection,
  bodyLines: Array<{ line: number; raw: string; trimmed: string }>,
  limits: IMermaidLimits = DEFAULT_MERMAID_LIMITS,
): IFlowchartIr {
  const nodeMap = new Map<string, IFlowchartNodeIr>();
  const edges: IFlowchartEdgeIr[] = [];
  const subgraphs: IFlowchartSubgraphIr[] = [];
  const subgraphStack: IFlowchartSubgraphIr[] = [];
  const classDefs = new Map<string, IRawNodeStyle>();
  const nodeClassBindings = new Map<string, string>();
  const inlineStyles = new Map<string, IRawNodeStyle>();
  const warnings: IMermaidWarning[] = [];

  const ensureNode = (tok: IParsedNodeToken): IFlowchartNodeIr => {
    const activeSubgraph = subgraphStack[0]; // 单层 FRAME 归属：嵌套时展平归属到顶层容器
    const existing = nodeMap.get(tok.id);
    if (existing) {
      if (tok.explicitShape) {
        existing.shapeType = tok.shapeType ?? existing.shapeType;
        existing.explicitShape = true;
        if (tok.label !== undefined) existing.label = tok.label;
      }
      if (!existing.subgraphId && activeSubgraph) {
        existing.subgraphId = activeSubgraph.id;
        if (!activeSubgraph.nodeIds.includes(existing.id)) {
          activeSubgraph.nodeIds.push(existing.id);
        }
      }
      if (tok.className) nodeClassBindings.set(tok.id, tok.className);
      return existing;
    }

    if (nodeMap.size >= limits.maxNodes) {
      throw new MermaidError('MERMAID_LIMIT_EXCEEDED', '节点数量超过上限', {
        limit: limits.maxNodes,
        actual: nodeMap.size + 1,
      });
    }

    const node: IFlowchartNodeIr = {
      id: tok.id,
      label: tok.label ?? tok.id,
      shapeType: tok.shapeType ?? 'round-rect',
      explicitShape: tok.explicitShape,
      subgraphId: activeSubgraph?.id,
    };
    nodeMap.set(tok.id, node);
    if (activeSubgraph) {
      activeSubgraph.nodeIds.push(node.id);
    }
    if (tok.className) nodeClassBindings.set(tok.id, tok.className);
    return node;
  };

  let sgSeq = 0;
  let edgeSeq = 0;

  for (const { line, trimmed } of bodyLines) {
    for (const stmt of splitSemicolons(trimmed)) {
      if (/^direction\s+(TD|TB|LR|RL|BT)$/i.test(stmt)) {
        warnings.push({ code: 'UNSUPPORTED_SYNTAX_SKIPPED', line, detail: 'direction' });
        continue;
      }

      if (/^subgraph\b/i.test(stmt)) {
        const rest = stmt.slice('subgraph'.length).trim();
        let sgId = `sg_${++sgSeq}`;
        let sgTitle = rest || `分组 ${sgSeq}`;
        const idTitleMatch = /^([A-Za-z0-9_-]+)\s*\[(.+)\]$/.exec(rest);
        if (idTitleMatch) {
          sgId = idTitleMatch[1]!;
          sgTitle = normalizeMermaidLabel(idTitleMatch[2]!);
        } else {
          sgTitle = normalizeMermaidLabel(sgTitle);
        }
        if (subgraphStack.length > 0) {
          warnings.push({ code: 'NESTED_SUBGRAPH_FLATTENED', line, detail: sgTitle });
          subgraphStack.push(subgraphStack[0]!);
        } else {
          const sg: IFlowchartSubgraphIr = { id: sgId, title: sgTitle, nodeIds: [] };
          subgraphs.push(sg);
          subgraphStack.push(sg);
        }
        continue;
      }

      if (stmt === 'end') {
        if (subgraphStack.length > 0) {
          subgraphStack.pop();
        }
        continue;
      }

      const classDefMatch = /^classDef\s+([A-Za-z0-9_-]+)\s+(.+)$/i.exec(stmt);
      if (classDefMatch) {
        classDefs.set(classDefMatch[1]!, parseCssStyleList(classDefMatch[2]!));
        continue;
      }

      const classBindMatch = /^class\s+([A-Za-z0-9_,\s-]+)\s+([A-Za-z0-9_-]+)$/i.exec(stmt);
      if (classBindMatch) {
        const cls = classBindMatch[2]!;
        for (const id of classBindMatch[1]!.split(',')) {
          const t = id.trim();
          if (t) nodeClassBindings.set(t, cls);
        }
        continue;
      }

      const styleMatch = /^style\s+([A-Za-z0-9_\-\u4e00-\u9fff]+)\s+(.+)$/i.exec(stmt);
      if (styleMatch) {
        inlineStyles.set(styleMatch[1]!, parseCssStyleList(styleMatch[2]!));
        continue;
      }

      if (/^(?:click|linkStyle)\b/i.test(stmt)) {
        warnings.push({ code: 'UNSUPPORTED_SYNTAX_SKIPPED', line, detail: stmt.split(/\s+/)[0] });
        continue;
      }

      const { nodes: rawNodes, edges: parsedEdges } = tokenizeStatement(stmt);
      if (rawNodes.length === 0) continue;

      if (parsedEdges.length === 0) {
        const tok = parseNodeToken(rawNodes[0]!);
        if (!tok) {
          throw new MermaidError('MERMAID_SYNTAX_ERROR', `第 ${line} 行无法解析节点语句`, { line });
        }
        ensureNode(tok);
        continue;
      }

      if (rawNodes.length !== parsedEdges.length + 1) {
        throw new MermaidError('MERMAID_SYNTAX_ERROR', `第 ${line} 行连线语句缺少起止节点`, {
          line,
        });
      }

      const groupNodes: IFlowchartNodeIr[][] = [];
      for (const groupStr of rawNodes) {
        const items: IFlowchartNodeIr[] = [];
        for (const part of groupStr.split('&')) {
          const tok = parseNodeToken(part);
          if (!tok) {
            throw new MermaidError('MERMAID_SYNTAX_ERROR', `第 ${line} 行节点语法无效`, { line });
          }
          items.push(ensureNode(tok));
        }
        groupNodes.push(items);
      }

      for (let e = 0; e < parsedEdges.length; e++) {
        const edgeMeta = parsedEdges[e]!;
        const sources = groupNodes[e]!;
        const targets = groupNodes[e + 1]!;
        for (const src of sources) {
          for (const dst of targets) {
            if (edges.length >= limits.maxEdges) {
              throw new MermaidError('MERMAID_LIMIT_EXCEEDED', '连线数量超过上限', {
                limit: limits.maxEdges,
                actual: edges.length + 1,
              });
            }
            edges.push({
              id: `e_${++edgeSeq}`,
              source: src.id,
              target: dst.id,
              label: edgeMeta.label,
              dashed: edgeMeta.dashed,
              strokeWidth: edgeMeta.strokeWidth,
              startArrow: edgeMeta.startArrow,
              endArrow: edgeMeta.endArrow,
            });
          }
        }
      }
    }
  }

  if (nodeMap.size === 0) {
    throw new MermaidError('MERMAID_SYNTAX_ERROR', '流程图中未解析到任何节点', { line: 1 });
  }

  // 合并 classDef 与行内 style（行内 style 优先级更高）
  for (const node of nodeMap.values()) {
    const clsName = nodeClassBindings.get(node.id);
    const clsStyle = clsName ? classDefs.get(clsName) : undefined;
    const ownStyle = inlineStyles.get(node.id);
    if (clsStyle || ownStyle) {
      node.rawStyle = { ...clsStyle, ...ownStyle };
    }
  }

  const nonEmptySubgraphs = subgraphs.filter((sg) => sg.nodeIds.length > 0);

  return {
    kind: 'flowchart',
    direction,
    nodes: Array.from(nodeMap.values()),
    edges,
    subgraphs: nonEmptySubgraphs,
    warnings,
  };
}
