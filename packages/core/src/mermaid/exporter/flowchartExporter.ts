import type { FrameData, IWidgetData, LineData, ShapeData, ShapeType } from '../../types';
import type { IRect } from '../../common/geometry';
import { htmlToPlainText } from '../ir';

type ShapeWidget = ShapeData & IRect;
type LineWidget = LineData & IRect;
type FrameWidget = FrameData & IRect;

function escapeFlowLabel(raw: string): string {
  const clean = raw.replace(/\r?\n/g, '<br/>').replace(/"/g, '&quot;').trim();
  return clean || '节点';
}

function formatNodeSyntax(id: string, shapeType: ShapeType, rawText: string): string {
  const label = `"${escapeFlowLabel(rawText)}"`;
  switch (shapeType) {
    case 'rect':
      return `${id}[${label}]`;
    case 'round-rect':
      return `${id}(${label})`;
    case 'stadium':
      return `${id}([${label}])`;
    case 'ellipse':
      return `${id}((${label}))`;
    case 'diamond':
      return `${id}{${label}}`;
    case 'hexagon':
      return `${id}{{${label}}}`;
    case 'eng-database':
      return `${id}[(${label})]`;
    case 'predefined-process':
      return `${id}[[${label}]]`;
    case 'parallelogram-right':
      return `${id}[/${label}/]`;
    case 'parallelogram-left':
      return `${id}[\\${label}\\]`;
    case 'trapezoid-up':
      return `${id}[/${label}\\]`;
    case 'trapezoid-down':
      return `${id}[\\${label}/]`;
    default:
      return `${id}(${label})`;
  }
}

function formatEdgeOp(line: LineWidget): string {
  const label = htmlToPlainText(line.text ?? '')
    .replace(/\|/g, '/')
    .replace(/\r?\n/g, ' ')
    .trim();
  const suffix = label ? `|${label}|` : '';

  if (line.startArrow === 'arrow' && line.endArrow === 'arrow') {
    return `<-->${suffix}`;
  }
  if (line.startArrow === 'hollow-circle' && line.endArrow === 'hollow-circle') {
    return `o--o${suffix}`;
  }
  if (line.dashed) {
    return `${line.endArrow === 'none' ? '-.-' : '-.->'}${suffix}`;
  }
  if ((line.strokeWidth ?? 1.5) >= 2.4) {
    return `${line.endArrow === 'none' ? '===' : '==>'}${suffix}`;
  }
  if (line.endArrow === 'hollow-circle') {
    return `--o${suffix}`;
  }
  if (line.endArrow === 'none') {
    return `---${suffix}`;
  }
  return `-->${suffix}`;
}

function inferDirection(shapes: ShapeWidget[], lines: LineWidget[]): 'TD' | 'LR' {
  const byId = new Map<string, ShapeWidget>();
  for (const s of shapes) byId.set(s.id, s);

  let dxSum = 0;
  let dySum = 0;
  for (const l of lines) {
    if (!l.startNodeId || !l.endNodeId) continue;
    const a = byId.get(l.startNodeId);
    const b = byId.get(l.endNodeId);
    if (!a || !b) continue;
    dxSum += Math.abs(b.x + b.width / 2 - (a.x + a.width / 2));
    dySum += Math.abs(b.y + b.height / 2 - (a.y + a.height / 2));
  }
  return dxSum > dySum * 1.15 ? 'LR' : 'TD';
}

export function exportFlowchartMermaid(
  widgets: IWidgetData[],
  includeStyles = false,
): { code: string; exportedCount: number; omittedCount: number } {
  const frames: FrameWidget[] = [];
  const shapes: ShapeWidget[] = [];
  const lines: LineWidget[] = [];
  let omittedCount = 0;

  for (const w of widgets) {
    if (w.type === 'FRAME') frames.push(w);
    else if (w.type === 'SHAPE') shapes.push(w);
    else if (w.type === 'LINE') lines.push(w);
    else omittedCount++;
  }

  // 按空间位置稳定排序，保证多次导出确定性
  shapes.sort((a, b) => a.y - b.y || a.x - b.x);
  frames.sort((a, b) => a.y - b.y || a.x - b.x);

  const dir = inferDirection(shapes, lines);
  const idMap = new Map<string, string>();
  shapes.forEach((s, idx) => idMap.set(s.id, `N${idx + 1}`));

  const out: string[] = [`flowchart ${dir}`];
  const emittedInFrame = new Set<string>();

  frames.forEach((f, idx) => {
    const members = shapes.filter((s) => s.parentId === f.id);
    if (members.length === 0) return;
    const title = (f.title || `分组 ${idx + 1}`).replace(/["\r\n]/g, ' ').trim();
    out.push(`  subgraph G${idx + 1} ["${title}"]`);
    for (const s of members) {
      const mid = idMap.get(s.id)!;
      const plain = htmlToPlainText(s.text ?? '') || mid;
      out.push(`    ${formatNodeSyntax(mid, s.shapeType, plain)}`);
      emittedInFrame.add(s.id);
    }
    out.push('  end');
  });

  for (const s of shapes) {
    if (emittedInFrame.has(s.id)) continue;
    const mid = idMap.get(s.id)!;
    const plain = htmlToPlainText(s.text ?? '') || mid;
    out.push(`  ${formatNodeSyntax(mid, s.shapeType, plain)}`);
  }

  let exportedLines = 0;
  for (const l of lines) {
    if (!l.startNodeId || !l.endNodeId) {
      omittedCount++;
      continue;
    }
    const src = idMap.get(l.startNodeId);
    const dst = idMap.get(l.endNodeId);
    if (!src || !dst) {
      omittedCount++;
      continue;
    }
    out.push(`  ${src} ${formatEdgeOp(l)} ${dst}`);
    exportedLines++;
  }

  if (includeStyles) {
    for (const s of shapes) {
      const mid = idMap.get(s.id)!;
      const parts: string[] = [];
      if (s.color) parts.push(`fill:${s.color}`);
      if (s.borderColor) parts.push(`stroke:${s.borderColor}`);
      if (s.borderWidth) parts.push(`stroke-width:${s.borderWidth}px`);
      if (parts.length > 0) {
        out.push(`  style ${mid} ${parts.join(',')}`);
      }
    }
  }

  return {
    code: out.join('\n'),
    exportedCount: shapes.length + frames.length + exportedLines,
    omittedCount,
  };
}
