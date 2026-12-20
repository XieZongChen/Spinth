import dagre from '@dagrejs/dagre';
import type { MermaidDirection } from '../../types/mermaid';
import type { IFlowchartEdgeIr, IFlowchartIr } from '../ir';
import { measureFlowchartNode } from './measureNode';

export type LineJoinSide = 'top' | 'right' | 'bottom' | 'left';

export interface IRectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface IEdgeAnchors {
  startJoin: LineJoinSide;
  endJoin: LineJoinSide;
}

export interface IFlowchartLayoutResult {
  nodeRects: Map<string, IRectBox>;
  frameRects: Map<string, IRectBox>;
  edgeAnchors: Map<string, IEdgeAnchors>;
  bounds: IRectBox;
}

const FRAME_PADDING = { top: 48, right: 28, bottom: 28, left: 28 };

function toDagreRankdir(dir: MermaidDirection): 'TB' | 'BT' | 'LR' | 'RL' {
  if (dir === 'TD') return 'TB';
  return dir;
}

function chooseEdgeAnchors(
  edge: IFlowchartEdgeIr,
  src: IRectBox,
  dst: IRectBox,
  dir: MermaidDirection,
): IEdgeAnchors {
  const srcCx = src.x + src.width / 2;
  const srcCy = src.y + src.height / 2;
  const dstCx = dst.x + dst.width / 2;
  const dstCy = dst.y + dst.height / 2;

  if (edge.source === edge.target) {
    return { startJoin: 'right', endJoin: 'bottom' };
  }

  const horizontal = dir === 'LR' || dir === 'RL';
  if (horizontal) {
    if (dir === 'LR') {
      if (dstCx >= srcCx) return { startJoin: 'right', endJoin: 'left' };
      return { startJoin: 'bottom', endJoin: 'bottom' };
    }
    if (dstCx <= srcCx) return { startJoin: 'left', endJoin: 'right' };
    return { startJoin: 'bottom', endJoin: 'bottom' };
  }

  if (dir === 'BT') {
    if (dstCy <= srcCy) return { startJoin: 'top', endJoin: 'bottom' };
    return { startJoin: 'right', endJoin: 'right' };
  }

  // TD / TB
  if (dstCy >= srcCy) return { startJoin: 'bottom', endJoin: 'top' };
  return { startJoin: 'right', endJoin: 'right' };
}

export function layoutFlowchart(
  ir: IFlowchartIr,
  directionOverride?: MermaidDirection,
): IFlowchartLayoutResult {
  const direction = directionOverride ?? ir.direction;
  const g = new dagre.graphlib.Graph({ compound: ir.subgraphs.length > 0 });
  g.setGraph({
    rankdir: toDagreRankdir(direction),
    nodesep: 48,
    ranksep: 72,
    edgesep: 24,
    marginx: 24,
    marginy: 24,
  });
  g.setDefaultEdgeLabel(() => ({}));

  const measuredSizes = new Map<string, { width: number; height: number }>();
  for (const node of ir.nodes) {
    const size = measureFlowchartNode(node.label, node.shapeType);
    measuredSizes.set(node.id, size);
    g.setNode(node.id, { width: size.width, height: size.height });
  }

  const sgPrefix = '__sg__';
  for (const sg of ir.subgraphs) {
    const sgKey = `${sgPrefix}${sg.id}`;
    g.setNode(sgKey, { label: sg.title });
    for (const nodeId of sg.nodeIds) {
      if (measuredSizes.has(nodeId)) {
        g.setParent(nodeId, sgKey);
      }
    }
  }

  for (const edge of ir.edges) {
    if (measuredSizes.has(edge.source) && measuredSizes.has(edge.target)) {
      g.setEdge(edge.source, edge.target);
    }
  }

  dagre.layout(g);

  const nodeRects = new Map<string, IRectBox>();
  for (const node of ir.nodes) {
    const pos = g.node(node.id);
    const size = measuredSizes.get(node.id)!;
    const cx = pos?.x ?? 0;
    const cy = pos?.y ?? 0;
    nodeRects.set(node.id, {
      x: Math.round(cx - size.width / 2),
      y: Math.round(cy - size.height / 2),
      width: size.width,
      height: size.height,
    });
  }

  // 反算每个 subgraph 的 FRAME 包围盒，确保完全包住所有子节点并留出顶部标题带
  const frameRects = new Map<string, IRectBox>();
  for (const sg of ir.subgraphs) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const nodeId of sg.nodeIds) {
      const r = nodeRects.get(nodeId);
      if (!r) continue;
      minX = Math.min(minX, r.x);
      minY = Math.min(minY, r.y);
      maxX = Math.max(maxX, r.x + r.width);
      maxY = Math.max(maxY, r.y + r.height);
    }
    if (Number.isFinite(minX)) {
      frameRects.set(sg.id, {
        x: Math.round(minX - FRAME_PADDING.left),
        y: Math.round(minY - FRAME_PADDING.top),
        width: Math.round(maxX - minX + FRAME_PADDING.left + FRAME_PADDING.right),
        height: Math.round(maxY - minY + FRAME_PADDING.top + FRAME_PADDING.bottom),
      });
    }
  }

  const edgeAnchors = new Map<string, IEdgeAnchors>();
  for (const edge of ir.edges) {
    const src = nodeRects.get(edge.source);
    const dst = nodeRects.get(edge.target);
    if (src && dst) {
      edgeAnchors.set(edge.id, chooseEdgeAnchors(edge, src, dst, direction));
    }
  }

  // 归一化到 (0, 0) 原点，便于上层按画布空/非空策略平移
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const visit = (r: IRectBox): void => {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  };
  for (const r of nodeRects.values()) visit(r);
  for (const r of frameRects.values()) visit(r);

  if (!Number.isFinite(minX)) {
    return { nodeRects, frameRects, edgeAnchors, bounds: { x: 0, y: 0, width: 0, height: 0 } };
  }

  for (const r of nodeRects.values()) {
    r.x -= minX;
    r.y -= minY;
  }
  for (const r of frameRects.values()) {
    r.x -= minX;
    r.y -= minY;
  }

  return {
    nodeRects,
    frameRects,
    edgeAnchors,
    bounds: { x: 0, y: 0, width: maxX - minX, height: maxY - minY },
  };
}
