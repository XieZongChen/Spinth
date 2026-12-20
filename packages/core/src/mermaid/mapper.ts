import type { IWidgetData } from '../types';
import type { IMermaidImportOptions, IMermaidWarning } from '../types/mermaid';
import type { ITreeNodeSpec } from '../types/tree';
import { genId } from '../common/id';
import {
  type IFlowchartIr,
  type IMindmapIr,
  type IMindmapNodeIr,
  type ISequenceIr,
  type MermaidIr,
  escapeHtmlForWidget,
} from './ir';
import { mapClassDiagram, mapErDiagram } from './compartmentMapper';
import { type IRectBox, layoutFlowchart } from './layout/flowchartLayout';
import { layoutSequence } from './layout/sequenceLayout';
import { optimizeFlowchartStyles } from './styleOptimizer';

export interface IMappedMermaidWidgets {
  widgets: IWidgetData[];
  bounds: IRectBox;
  nodeCount: number;
  edgeCount: number;
  warnings: IMermaidWarning[];
}

type ZGen = () => string;

function toTreeSpec(node: IMindmapNodeIr, isRoot: boolean): ITreeNodeSpec {
  const children = node.children.map((child, idx) => {
    const spec = toTreeSpec(child, false);
    if (isRoot) {
      // 超过 4 个一级分支时左右均衡分布，<= 4 个统一向右
      const total = node.children.length;
      const direction: 'left' | 'right' =
        total > 4 && idx >= Math.ceil(total / 2) ? 'left' : 'right';
      return { ...spec, direction };
    }
    return spec;
  });
  return children.length > 0 ? { text: node.text, children } : { text: node.text };
}

function mapFlowchart(
  ir: IFlowchartIr,
  z: ZGen,
  offset: { x: number; y: number },
  options: IMermaidImportOptions,
): IMappedMermaidWidgets {
  const layout = layoutFlowchart(ir, options.directionOverride);
  const styled = optimizeFlowchartStyles(ir, {
    preset: options.stylePreset,
    respectExplicitStyles: options.respectExplicitStyles,
  });

  const widgets: IWidgetData[] = [];
  const frameIdMap = new Map<string, string>();
  const nodeIdMap = new Map<string, string>();

  // 1. 先创建 FRAME（zOrder 位于子节点之前）
  for (const sg of ir.subgraphs) {
    const rect = layout.frameRects.get(sg.id);
    if (!rect) continue;
    const style = styled.frameStyles.get(sg.id);
    const id = genId();
    frameIdMap.set(sg.id, id);
    widgets.push({
      id,
      type: 'FRAME',
      zOrder: z(),
      x: rect.x + offset.x,
      y: rect.y + offset.y,
      width: rect.width,
      height: rect.height,
      title: sg.title,
      headerSide: 'top',
      color: style?.color ?? '#f8fafc',
      fill: style?.fill ?? 'solid',
      borderColor: style?.borderColor ?? '#cbd5e1',
      borderWidth: style?.borderWidth ?? 1.5,
      borderStyle: style?.borderStyle ?? 'dashed',
    } as IWidgetData);
  }

  // 2. 创建 SHAPE 节点
  for (const node of ir.nodes) {
    const rect = layout.nodeRects.get(node.id);
    if (!rect) continue;
    const style = styled.nodeStyles.get(node.id);
    const id = genId();
    nodeIdMap.set(node.id, id);
    const parentId = node.subgraphId ? frameIdMap.get(node.subgraphId) : undefined;
    widgets.push({
      id,
      type: 'SHAPE',
      zOrder: z(),
      shapeType: node.shapeType,
      x: rect.x + offset.x,
      y: rect.y + offset.y,
      width: rect.width,
      height: rect.height,
      text: escapeHtmlForWidget(node.label),
      color: style?.color ?? '#e8f0fb',
      borderWidth: style?.borderWidth ?? 1.5,
      borderStyle: style?.borderStyle ?? 'solid',
      autoHeight: true,
      ...(style?.borderColor ? { borderColor: style.borderColor } : {}),
      ...(style?.textColor ? { textColor: style.textColor } : {}),
      ...(parentId ? { parentId } : {}),
    } as IWidgetData);
  }

  // 3. 创建 LINE 连线（由 LINE 锚定与路由引擎接管正交路径）
  for (const edge of ir.edges) {
    const startNodeId = nodeIdMap.get(edge.source);
    const endNodeId = nodeIdMap.get(edge.target);
    const srcRect = layout.nodeRects.get(edge.source);
    const dstRect = layout.nodeRects.get(edge.target);
    const anchors = layout.edgeAnchors.get(edge.id);
    if (!startNodeId || !endNodeId || !srcRect || !dstRect || !anchors) continue;

    const p1: [number, number] = [
      Math.round(srcRect.x + srcRect.width / 2 + offset.x),
      Math.round(srcRect.y + srcRect.height / 2 + offset.y),
    ];
    const p2: [number, number] = [
      Math.round(dstRect.x + dstRect.width / 2 + offset.x),
      Math.round(dstRect.y + dstRect.height / 2 + offset.y),
    ];

    widgets.push({
      id: genId(),
      type: 'LINE',
      zOrder: z(),
      points: [p1, p2],
      startNodeId,
      endNodeId,
      startJoin: anchors.startJoin,
      endJoin: anchors.endJoin,
      lineType: 'ELBOWED',
      color: '#64748b',
      strokeWidth: edge.strokeWidth,
      startArrow: edge.startArrow,
      endArrow: edge.endArrow,
      dashed: edge.dashed,
      text: edge.label ? escapeHtmlForWidget(edge.label) : '',
      textRatio: 0.5,
    } as IWidgetData);
  }

  return {
    widgets,
    bounds: {
      x: layout.bounds.x + offset.x,
      y: layout.bounds.y + offset.y,
      width: layout.bounds.width,
      height: layout.bounds.height,
    },
    nodeCount: ir.nodes.length,
    edgeCount: ir.edges.length,
    warnings: [...ir.warnings, ...styled.warnings],
  };
}

function mapSequence(
  ir: ISequenceIr,
  z: ZGen,
  offset: { x: number; y: number },
): IMappedMermaidWidgets {
  const layout = layoutSequence(ir);
  const widgets: IWidgetData[] = [];
  const lifeIdMap = new Map<string, string>();

  // 1. LIFELINE
  for (const p of ir.participants) {
    const l = layout.lifelines.get(p.id);
    if (!l) continue;
    const id = genId();
    lifeIdMap.set(p.id, id);
    widgets.push({
      id,
      type: 'LIFELINE',
      zOrder: z(),
      x: l.rect.x + offset.x,
      y: l.rect.y + offset.y,
      width: l.rect.width,
      height: l.rect.height,
      label: p.label.slice(0, 64),
      ...(p.head === 'actor' ? { head: 'actor' as const } : {}),
    } as IWidgetData);
  }

  // 2. ACTIVATION
  for (const act of layout.activations) {
    const lifelineId = lifeIdMap.get(act.participantId);
    if (!lifelineId) continue;
    widgets.push({
      id: genId(),
      type: 'ACTIVATION',
      zOrder: z(),
      lifelineId,
      x: act.rect.x + offset.x,
      y: act.rect.y + offset.y,
      width: act.rect.width,
      height: act.rect.height,
    } as IWidgetData);
  }

  // 3. 消息 LINE
  ir.messages.forEach((msg, idx) => {
    const ml = layout.messages[idx];
    const startNodeId = lifeIdMap.get(msg.from);
    const endNodeId = lifeIdMap.get(msg.to);
    if (!ml || !startNodeId || !endNodeId) return;

    const isSelf = msg.from === msg.to;
    const y = ml.y + offset.y;
    const x1 = ml.fromAxisX + offset.x;
    const x2 = ml.toAxisX + offset.x;

    if (isSelf) {
      widgets.push({
        id: genId(),
        type: 'LINE',
        zOrder: z(),
        points: [
          [x1, y],
          [x1 + 56, y],
          [x1 + 56, y + 28],
          [x1, y + 28],
        ],
        startNodeId,
        endNodeId,
        startJoin: 'right',
        endJoin: 'right',
        startPort: ml.startPort,
        endPort: Math.min(0.98, Number((ml.endPort + 0.05).toFixed(4))),
        lineType: 'ELBOWED',
        color: '#64748b',
        strokeWidth: 1.5,
        startArrow: 'none',
        endArrow: msg.endArrow,
        dashed: msg.dashed,
        text: msg.label ? escapeHtmlForWidget(msg.label) : '',
        textSide: 'above',
      } as IWidgetData);
      return;
    }

    const forward = x1 <= x2;
    widgets.push({
      id: genId(),
      type: 'LINE',
      zOrder: z(),
      points: [
        [x1, y],
        [x2, y],
      ],
      startNodeId,
      endNodeId,
      startJoin: forward ? 'right' : 'left',
      endJoin: forward ? 'left' : 'right',
      startPort: ml.startPort,
      endPort: ml.endPort,
      lineType: 'STRAIGHT',
      color: '#64748b',
      strokeWidth: 1.5,
      startArrow: 'none',
      endArrow: msg.endArrow,
      dashed: msg.dashed,
      text: msg.label ? escapeHtmlForWidget(msg.label) : '',
      textSide: 'above',
    } as IWidgetData);
  });

  return {
    widgets,
    bounds: {
      x: layout.bounds.x + offset.x,
      y: layout.bounds.y + offset.y,
      width: layout.bounds.width,
      height: layout.bounds.height,
    },
    nodeCount: ir.participants.length,
    edgeCount: ir.messages.length,
    warnings: [...ir.warnings],
  };
}

function mapMindmap(
  ir: IMindmapIr,
  z: ZGen,
  offset: { x: number; y: number },
): IMappedMermaidWidgets {
  const width = 720;
  const height = 460;
  const root = toTreeSpec(ir.root, true);
  const widget = {
    id: genId(),
    type: 'MIND_MAP',
    zOrder: z(),
    x: offset.x,
    y: offset.y,
    width,
    height,
    root,
    orientation: 'horizontal',
  } as IWidgetData;

  return {
    widgets: [widget],
    bounds: { x: offset.x, y: offset.y, width, height },
    nodeCount: ir.nodeCount,
    edgeCount: Math.max(0, ir.nodeCount - 1),
    warnings: [...ir.warnings],
  };
}

export function mapIrToWidgets(
  ir: MermaidIr,
  z: ZGen,
  offset: { x: number; y: number } = { x: 0, y: 0 },
  options: IMermaidImportOptions = {},
): IMappedMermaidWidgets {
  if (ir.kind === 'flowchart') return mapFlowchart(ir, z, offset, options);
  if (ir.kind === 'sequence') return mapSequence(ir, z, offset);
  if (ir.kind === 'class') return mapClassDiagram(ir, z, offset, options);
  if (ir.kind === 'er') return mapErDiagram(ir, z, offset, options);
  return mapMindmap(ir, z, offset);
}
