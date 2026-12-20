import type { IMermaidWarning, MermaidStylePreset } from '../types/mermaid';
import type { IFlowchartIr, IFlowchartNodeIr, SemanticRole } from './ir';

export interface IOptimizedShapeStyle {
  color: string;
  borderColor?: string;
  borderWidth: number;
  borderStyle: 'solid' | 'dashed' | 'none';
  textColor?: string;
}

export interface IOptimizedFrameStyle {
  color: string;
  fill: 'solid' | 'none';
  borderColor: string;
  borderWidth: number;
  borderStyle: 'solid' | 'dashed' | 'none';
}

export interface IStyleOptimizerResult {
  nodeStyles: Map<string, IOptimizedShapeStyle>;
  frameStyles: Map<string, IOptimizedFrameStyle>;
  warnings: IMermaidWarning[];
}

/** 可选的外部角色推断扩展口（未来如需外部语义打标，仍走本引擎确定性着色） */
export type SemanticRoleResolver = (ir: IFlowchartIr) => Record<string, SemanticRole>;

/** 语义柔和色板（全部命中 shapeStyle.ts LIGHT_SEMANTIC_BORDERS 与 darkSurfaceOf 双主题映射） */
const SEMANTIC_FILL_BY_ROLE: Readonly<Record<SemanticRole, string>> = {
  'terminal-start': '#d1fae5', // 薄荷绿
  'terminal-end': '#ffedd5', // 柔杏橙
  decision: '#fef3c7', // 奶油黄
  storage: '#ede9fe', // 薰衣草紫
  io: '#cffafe', // 晴青蓝
  subprocess: '#eef2ff', // 柔和靛蓝
  process: '#e8f0fb', // 云蓝
};

/** 子图容器低饱和底色轮换 */
const SUBGRAPH_FILL_PALETTE = ['#f8fafc', '#eff6ff', '#ecfdf5', '#f5f3ff'] as const;

function inferRole(
  node: IFlowchartNodeIr,
  inDegree: number,
  outDegree: number,
  totalNodes: number,
): SemanticRole {
  if (node.shapeType === 'diamond' || node.shapeType === 'hexagon') {
    return 'decision';
  }
  if (
    node.shapeType === 'eng-database' ||
    node.shapeType === 'document' ||
    node.shapeType === 'eng-file'
  ) {
    return 'storage';
  }
  if (node.shapeType === 'parallelogram-right' || node.shapeType === 'parallelogram-left') {
    return 'io';
  }
  if (node.shapeType === 'predefined-process') {
    return 'subprocess';
  }
  if (node.shapeType === 'stadium' || node.shapeType === 'ellipse') {
    if (outDegree === 0 && inDegree > 0) return 'terminal-end';
    return 'terminal-start';
  }
  if (totalNodes >= 3 && !node.explicitShape) {
    if (inDegree === 0 && outDegree > 0) return 'terminal-start';
    if (outDegree === 0 && inDegree > 0) return 'terminal-end';
  }
  return 'process';
}

export function optimizeFlowchartStyles(
  ir: IFlowchartIr,
  options: {
    preset?: MermaidStylePreset;
    respectExplicitStyles?: boolean;
    roleResolver?: SemanticRoleResolver;
  } = {},
): IStyleOptimizerResult {
  const preset = options.preset ?? 'semantic';
  const respectExplicit = options.respectExplicitStyles ?? true;
  const warnings: IMermaidWarning[] = [];

  const inDeg = new Map<string, number>();
  const outDeg = new Map<string, number>();
  for (const edge of ir.edges) {
    outDeg.set(edge.source, (outDeg.get(edge.source) ?? 0) + 1);
    inDeg.set(edge.target, (inDeg.get(edge.target) ?? 0) + 1);
  }

  const externalRoles = options.roleResolver ? options.roleResolver(ir) : undefined;
  const nodeStyles = new Map<string, IOptimizedShapeStyle>();
  let ignoredExplicitStyle = false;

  for (const node of ir.nodes) {
    const role =
      externalRoles?.[node.id] ??
      inferRole(node, inDeg.get(node.id) ?? 0, outDeg.get(node.id) ?? 0, ir.nodes.length);

    let style: IOptimizedShapeStyle;

    if (preset === 'minimal') {
      const fill =
        role === 'decision'
          ? '#fffbeb'
          : role === 'terminal-start' || role === 'terminal-end'
            ? '#f1f5f9'
            : '#ffffff';
      style = {
        color: fill,
        borderWidth: 1.5,
        borderStyle: 'solid',
      };
    } else if (preset === 'preserve') {
      style = {
        color: '#e8f0fb',
        borderWidth: 1.5,
        borderStyle: 'solid',
      };
    } else {
      // semantic（默认）：子图内常规步骤采用纯白卡片，衬于浅色容器之上层次更清晰
      const fill = role === 'process' && node.subgraphId ? '#ffffff' : SEMANTIC_FILL_BY_ROLE[role];
      style = {
        color: fill,
        borderWidth: 1.5,
        borderStyle: 'solid',
      };
    }

    if (node.rawStyle) {
      if (preset === 'preserve' || respectExplicit) {
        if (node.rawStyle.fill) style.color = node.rawStyle.fill;
        if (node.rawStyle.stroke) style.borderColor = node.rawStyle.stroke;
        if (node.rawStyle.strokeWidth) style.borderWidth = node.rawStyle.strokeWidth;
        if (node.rawStyle.dashed) style.borderStyle = 'dashed';
        if (node.rawStyle.textColor) style.textColor = node.rawStyle.textColor;
      } else {
        ignoredExplicitStyle = true;
      }
    }

    nodeStyles.set(node.id, style);
  }

  if (ignoredExplicitStyle) {
    warnings.push({ code: 'EXPLICIT_STYLE_IGNORED' });
  }

  const frameStyles = new Map<string, IOptimizedFrameStyle>();
  ir.subgraphs.forEach((sg, idx) => {
    if (preset === 'minimal') {
      frameStyles.set(sg.id, {
        color: '#ffffff',
        fill: 'none',
        borderColor: '#94a3b8',
        borderWidth: 1.5,
        borderStyle: 'dashed',
      });
    } else {
      const color = SUBGRAPH_FILL_PALETTE[idx % SUBGRAPH_FILL_PALETTE.length]!;
      frameStyles.set(sg.id, {
        color,
        fill: 'solid',
        borderColor: '#cbd5e1',
        borderWidth: 1.5,
        borderStyle: 'dashed',
      });
    }
  });

  return { nodeStyles, frameStyles, warnings };
}
