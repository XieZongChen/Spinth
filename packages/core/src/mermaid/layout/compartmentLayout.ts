import dagre from '@dagrejs/dagre';
import type { MermaidDirection } from '../../types/mermaid';
import type { IEdgeAnchors, IRectBox } from './flowchartLayout';
import { estimateTextLineWidth } from './measureNode';

export interface ICompartmentBoxInput {
  id: string;
  header: string;
  stereotype?: string;
  sections: string[];
}

export interface ICompartmentEdgeInput {
  id: string;
  source: string;
  target: string;
  label?: string;
}

export interface ICompartmentLayoutResult {
  rects: Map<string, IRectBox>;
  edgeAnchors: Map<string, IEdgeAnchors>;
  bounds: IRectBox;
}

export function measureCompartmentBox(input: ICompartmentBoxInput): {
  width: number;
  height: number;
} {
  let maxTextW = estimateTextLineWidth(input.header, 14) + 16;
  if (input.stereotype) {
    maxTextW = Math.max(maxTextW, estimateTextLineWidth(`«${input.stereotype}»`, 12) + 16);
  }
  let totalSectionLines = 0;
  for (const sec of input.sections) {
    const lines = sec ? sec.split('\n') : [''];
    totalSectionLines += Math.max(1, lines.length);
    for (const line of lines) {
      maxTextW = Math.max(maxTextW, estimateTextLineWidth(line, 13));
    }
  }

  const width = Math.max(200, Math.min(320, Math.ceil(maxTextW + 32)));
  const headerH = input.stereotype ? 54 : 38;
  const bodyH = totalSectionLines * 20 + input.sections.length * 16;
  const height = Math.max(108, headerH + bodyH);
  return { width, height };
}

function chooseJoin(src: IRectBox, dst: IRectBox, dir: MermaidDirection): IEdgeAnchors {
  const dx = dst.x + dst.width / 2 - (src.x + src.width / 2);
  const dy = dst.y + dst.height / 2 - (src.y + src.height / 2);
  const horizontal = dir === 'LR' || dir === 'RL';

  if (horizontal || Math.abs(dx) > Math.abs(dy) * 1.2) {
    return dx >= 0
      ? { startJoin: 'right', endJoin: 'left' }
      : { startJoin: 'left', endJoin: 'right' };
  }
  return dy >= 0
    ? { startJoin: 'bottom', endJoin: 'top' }
    : { startJoin: 'top', endJoin: 'bottom' };
}

export function layoutCompartments(
  nodes: ICompartmentBoxInput[],
  edges: ICompartmentEdgeInput[],
  direction: MermaidDirection,
): ICompartmentLayoutResult {
  const horizontal = direction === 'LR' || direction === 'RL';
  let maxEdgeLabelW = 0;
  for (const edge of edges) {
    if (edge.label) {
      maxEdgeLabelW = Math.max(maxEdgeLabelW, estimateTextLineWidth(edge.label, 13));
    }
  }
  // 给 crow's-foot / UML 箭头 + 关系标签留足呼吸空间，避免标签贴死端头符号
  const ranksep = horizontal
    ? Math.max(132, Math.ceil(maxEdgeLabelW + 84))
    : Math.max(96, Math.ceil(maxEdgeLabelW * 0.5 + 72));

  const g = new dagre.graphlib.Graph();
  g.setGraph({
    rankdir: direction === 'TD' ? 'TB' : direction,
    nodesep: 64,
    ranksep,
    edgesep: 28,
    marginx: 24,
    marginy: 24,
  });
  g.setDefaultEdgeLabel(() => ({}));

  const sizes = new Map<string, { width: number; height: number }>();
  for (const node of nodes) {
    const size = measureCompartmentBox(node);
    sizes.set(node.id, size);
    g.setNode(node.id, size);
  }
  for (const edge of edges) {
    if (sizes.has(edge.source) && sizes.has(edge.target)) {
      g.setEdge(edge.source, edge.target);
    }
  }

  dagre.layout(g);

  const rects = new Map<string, IRectBox>();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of nodes) {
    const pos = g.node(node.id);
    const size = sizes.get(node.id)!;
    const r: IRectBox = {
      x: Math.round((pos?.x ?? 0) - size.width / 2),
      y: Math.round((pos?.y ?? 0) - size.height / 2),
      width: size.width,
      height: size.height,
    };
    rects.set(node.id, r);
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }

  if (!Number.isFinite(minX)) {
    return { rects, edgeAnchors: new Map(), bounds: { x: 0, y: 0, width: 0, height: 0 } };
  }

  for (const r of rects.values()) {
    r.x -= minX;
    r.y -= minY;
  }

  const edgeAnchors = new Map<string, IEdgeAnchors>();
  for (const edge of edges) {
    const src = rects.get(edge.source);
    const dst = rects.get(edge.target);
    if (src && dst) {
      edgeAnchors.set(edge.id, chooseJoin(src, dst, direction));
    }
  }

  return {
    rects,
    edgeAnchors,
    bounds: { x: 0, y: 0, width: maxX - minX, height: maxY - minY },
  };
}
