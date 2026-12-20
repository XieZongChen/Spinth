import type { LineArrow, ShapeType } from '../types';
import type { IMermaidWarning, MermaidDirection } from '../types/mermaid';

/** 节点语义角色（用于 Spinth 样式优化器按柔和语义色板着色） */
export type SemanticRole =
  'terminal-start' | 'terminal-end' | 'decision' | 'storage' | 'io' | 'subprocess' | 'process';

/** 从 Mermaid `style` / `classDef` 解析出的显式样式 */
export interface IRawNodeStyle {
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  dashed?: boolean;
  textColor?: string;
}

export interface IFlowchartNodeIr {
  id: string;
  label: string;
  shapeType: ShapeType;
  /** 是否在源码中显式写了形状括弧（用于决定是否按入/出度推断起止色） */
  explicitShape: boolean;
  subgraphId?: string;
  rawStyle?: IRawNodeStyle;
}

export interface IFlowchartEdgeIr {
  id: string;
  source: string;
  target: string;
  label?: string;
  dashed: boolean;
  strokeWidth: number;
  startArrow: LineArrow;
  endArrow: LineArrow;
}

export interface IFlowchartSubgraphIr {
  id: string;
  title: string;
  nodeIds: string[];
}

export interface IFlowchartIr {
  kind: 'flowchart';
  direction: MermaidDirection;
  nodes: IFlowchartNodeIr[];
  edges: IFlowchartEdgeIr[];
  subgraphs: IFlowchartSubgraphIr[];
  warnings: IMermaidWarning[];
}

export interface ISequenceParticipantIr {
  id: string;
  label: string;
  head: 'box' | 'actor';
}

export interface ISequenceMessageIr {
  id: string;
  from: string;
  to: string;
  label: string;
  dashed: boolean;
  endArrow: LineArrow;
  line: number;
}

export interface ISequenceActivationIr {
  participantId: string;
  /** 对应的起始与结束消息索引（inclusive，0-based） */
  startIndex: number;
  endIndex: number;
}

export interface ISequenceIr {
  kind: 'sequence';
  participants: ISequenceParticipantIr[];
  messages: ISequenceMessageIr[];
  activations: ISequenceActivationIr[];
  warnings: IMermaidWarning[];
}

export interface IMindmapNodeIr {
  text: string;
  children: IMindmapNodeIr[];
}

export interface IMindmapIr {
  kind: 'mindmap';
  root: IMindmapNodeIr;
  nodeCount: number;
  warnings: IMermaidWarning[];
}

export interface IClassNodeIr {
  id: string;
  label: string;
  stereotype?: string;
  fields: string[];
  methods: string[];
}

export interface IClassRelationIr {
  id: string;
  source: string;
  target: string;
  startArrow: LineArrow;
  endArrow: LineArrow;
  dashed: boolean;
  label?: string;
  startLabel?: string;
  endLabel?: string;
}

export interface IClassDiagramIr {
  kind: 'class';
  direction: MermaidDirection;
  classes: IClassNodeIr[];
  relations: IClassRelationIr[];
  warnings: IMermaidWarning[];
}

export interface IErEntityIr {
  id: string;
  label: string;
  attributes: string[];
}

export interface IErRelationIr {
  id: string;
  source: string;
  target: string;
  startArrow: LineArrow;
  endArrow: LineArrow;
  dashed: boolean;
  label?: string;
}

export interface IErDiagramIr {
  kind: 'er';
  direction: MermaidDirection;
  entities: IErEntityIr[];
  relations: IErRelationIr[];
  warnings: IMermaidWarning[];
}

export type MermaidIr = IFlowchartIr | ISequenceIr | IMindmapIr | IClassDiagramIr | IErDiagramIr;

/** 规范化 Mermaid 节点标签中的 <br/> 与转义换行 */
export function normalizeMermaidLabel(raw: string): string {
  let text = raw.trim();
  if (
    (text.startsWith('"') && text.endsWith('"') && text.length >= 2) ||
    (text.startsWith("'") && text.endsWith("'") && text.length >= 2)
  ) {
    text = text.slice(1, -1);
  }
  return text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/\\n/g, '\n')
    .trim();
}

/** 严格 HTML 实体转义，防止 Mermaid 文本携带任意 HTML/XSS 注入 SHAPE/LINE 富文本字段 */
export function escapeHtmlForWidget(plain: string): string {
  const escaped = plain
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  if (!escaped) return '';
  if (!escaped.includes('\n')) return escaped;
  return escaped
    .split('\n')
    .map((line) => `<p>${line || '<br>'}</p>`)
    .join('');
}

/** 将 HTML 文本还原为纯文本（导出 Mermaid 时使用） */
export function htmlToPlainText(html: string): string {
  if (!html) return '';
  return html
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}
