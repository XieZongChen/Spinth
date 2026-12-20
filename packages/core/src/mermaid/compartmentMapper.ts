import type { IWidgetData } from '../types';
import type { IMermaidImportOptions } from '../types/mermaid';
import { genId } from '../common/id';
import { type IClassDiagramIr, type IErDiagramIr, escapeHtmlForWidget } from './ir';
import { layoutCompartments } from './layout/compartmentLayout';
import type { IMappedMermaidWidgets } from './mapper';

type ZGen = () => string;

const ENTITY_HEADER_PALETTE: ReadonlyArray<{ headerBg: string; borderColor: string }> = [
  { headerBg: '#eff6ff', borderColor: '#93c5fd' },
  { headerBg: '#ecfdf5', borderColor: '#6ee7b7' },
  { headerBg: '#f5f3ff', borderColor: '#c4b5fd' },
  { headerBg: '#fffbeb', borderColor: '#fcd34d' },
];

function classHeaderTheme(
  stereotype: string | undefined,
  minimal: boolean,
): { headerBg: string; borderColor: string } {
  if (minimal) return { headerBg: '#f8fafc', borderColor: '#cbd5e1' };
  const s = stereotype?.toLowerCase() ?? '';
  if (s.includes('interface')) return { headerBg: '#f5f3ff', borderColor: '#c4b5fd' };
  if (s.includes('abstract')) return { headerBg: '#fffbeb', borderColor: '#fcd34d' };
  if (s.includes('enum')) return { headerBg: '#cffafe', borderColor: '#67e8f9' };
  if (s.includes('service')) return { headerBg: '#ecfdf5', borderColor: '#6ee7b7' };
  return { headerBg: '#eff6ff', borderColor: '#93c5fd' };
}

export function mapClassDiagram(
  ir: IClassDiagramIr,
  z: ZGen,
  offset: { x: number; y: number },
  options: IMermaidImportOptions,
): IMappedMermaidWidgets {
  const dir = options.directionOverride ?? ir.direction;
  const minimal = options.stylePreset === 'minimal';
  const boxInputs = ir.classes.map((c) => ({
    id: c.id,
    header: c.label,
    stereotype: c.stereotype,
    sections: [c.fields.join('\n'), c.methods.join('\n')],
  }));
  const layout = layoutCompartments(boxInputs, ir.relations, dir);
  const widgets: IWidgetData[] = [];
  const idMap = new Map<string, string>();

  for (const c of ir.classes) {
    const r = layout.rects.get(c.id);
    if (!r) continue;
    const wid = genId();
    idMap.set(c.id, wid);
    const theme = classHeaderTheme(c.stereotype, minimal);
    widgets.push({
      id: wid,
      type: 'COMPARTMENT',
      zOrder: z(),
      variant: 'class',
      ...(c.stereotype ? { stereotype: c.stereotype.slice(0, 64) } : {}),
      header: c.label,
      sections: [c.fields.join('\n'), c.methods.join('\n')],
      color: '#ffffff',
      headerBg: theme.headerBg,
      borderColor: theme.borderColor,
      borderWidth: 1.5,
      autoHeight: true,
      x: r.x + offset.x,
      y: r.y + offset.y,
      width: r.width,
      height: r.height,
    } as IWidgetData);
  }

  for (const rel of ir.relations) {
    const startNodeId = idMap.get(rel.source);
    const endNodeId = idMap.get(rel.target);
    const src = layout.rects.get(rel.source);
    const dst = layout.rects.get(rel.target);
    const anchors = layout.edgeAnchors.get(rel.id);
    if (!startNodeId || !endNodeId || !src || !dst || !anchors) continue;

    widgets.push({
      id: genId(),
      type: 'LINE',
      zOrder: z(),
      points: [
        [
          Math.round(src.x + src.width / 2 + offset.x),
          Math.round(src.y + src.height / 2 + offset.y),
        ],
        [
          Math.round(dst.x + dst.width / 2 + offset.x),
          Math.round(dst.y + dst.height / 2 + offset.y),
        ],
      ],
      startNodeId,
      endNodeId,
      startJoin: anchors.startJoin,
      endJoin: anchors.endJoin,
      lineType: 'ELBOWED',
      color: '#64748b',
      strokeWidth: 1.5,
      startArrow: rel.startArrow,
      endArrow: rel.endArrow,
      dashed: rel.dashed,
      text: rel.label ? escapeHtmlForWidget(rel.label) : '',
      textRatio: 0.5,
      ...(rel.startLabel ? { startLabel: rel.startLabel.slice(0, 64) } : {}),
      ...(rel.endLabel ? { endLabel: rel.endLabel.slice(0, 64) } : {}),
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
    nodeCount: ir.classes.length,
    edgeCount: ir.relations.length,
    warnings: [...ir.warnings],
  };
}

export function mapErDiagram(
  ir: IErDiagramIr,
  z: ZGen,
  offset: { x: number; y: number },
  options: IMermaidImportOptions,
): IMappedMermaidWidgets {
  const dir = options.directionOverride ?? ir.direction;
  const minimal = options.stylePreset === 'minimal';
  const boxInputs = ir.entities.map((e) => ({
    id: e.id,
    header: e.label,
    sections: [e.attributes.join('\n')],
  }));
  const layout = layoutCompartments(boxInputs, ir.relations, dir);
  const widgets: IWidgetData[] = [];
  const idMap = new Map<string, string>();

  ir.entities.forEach((ent, idx) => {
    const r = layout.rects.get(ent.id);
    if (!r) return;
    const wid = genId();
    idMap.set(ent.id, wid);
    const theme = minimal
      ? { headerBg: '#f8fafc', borderColor: '#cbd5e1' }
      : ENTITY_HEADER_PALETTE[idx % ENTITY_HEADER_PALETTE.length]!;
    widgets.push({
      id: wid,
      type: 'COMPARTMENT',
      zOrder: z(),
      variant: 'entity',
      header: ent.label,
      sections: [ent.attributes.join('\n')],
      color: '#ffffff',
      headerBg: theme.headerBg,
      borderColor: theme.borderColor,
      borderWidth: 1.5,
      autoHeight: true,
      x: r.x + offset.x,
      y: r.y + offset.y,
      width: r.width,
      height: r.height,
    } as IWidgetData);
  });

  for (const rel of ir.relations) {
    const startNodeId = idMap.get(rel.source);
    const endNodeId = idMap.get(rel.target);
    const src = layout.rects.get(rel.source);
    const dst = layout.rects.get(rel.target);
    const anchors = layout.edgeAnchors.get(rel.id);
    if (!startNodeId || !endNodeId || !src || !dst || !anchors) continue;

    widgets.push({
      id: genId(),
      type: 'LINE',
      zOrder: z(),
      points: [
        [
          Math.round(src.x + src.width / 2 + offset.x),
          Math.round(src.y + src.height / 2 + offset.y),
        ],
        [
          Math.round(dst.x + dst.width / 2 + offset.x),
          Math.round(dst.y + dst.height / 2 + offset.y),
        ],
      ],
      startNodeId,
      endNodeId,
      startJoin: anchors.startJoin,
      endJoin: anchors.endJoin,
      lineType: 'ELBOWED',
      color: '#64748b',
      strokeWidth: 1.5,
      startArrow: rel.startArrow,
      endArrow: rel.endArrow,
      dashed: rel.dashed,
      text: rel.label ? escapeHtmlForWidget(rel.label) : '',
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
    nodeCount: ir.entities.length,
    edgeCount: ir.relations.length,
    warnings: [...ir.warnings],
  };
}
