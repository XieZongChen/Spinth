import type { IRect } from '../../common/geometry';
import type { CompartmentData, IWidgetData, LineArrow, LineData } from '../../types';
import { htmlToPlainText } from '../ir';

type CompartmentWidget = CompartmentData & IRect;
type LineWidget = LineData & IRect;

function safeClassId(header: string, fallback: string): string {
  const cleaned = header.replace(/[^A-Za-z0-9_$\u4e00-\u9fff]/g, '');
  return cleaned || fallback;
}

function formatClassArrow(line: LineWidget): string {
  const mid = line.dashed ? '..' : '--';
  const left =
    line.startArrow === 'hollow-triangle'
      ? '<|'
      : line.startArrow === 'diamond'
        ? '*'
        : line.startArrow === 'hollow-diamond'
          ? 'o'
          : line.startArrow === 'arrow' || line.startArrow === 'solid'
            ? '<'
            : '';
  const right =
    line.endArrow === 'hollow-triangle'
      ? '|>'
      : line.endArrow === 'diamond'
        ? '*'
        : line.endArrow === 'hollow-diamond'
          ? 'o'
          : line.endArrow === 'arrow' || line.endArrow === 'solid'
            ? '>'
            : '';
  return `${left}${mid}${right}`;
}

function formatErCardinality(arrow: LineArrow, side: 'left' | 'right'): string {
  if (arrow === 'er-one') return '||';
  if (arrow === 'er-zero-one') return side === 'left' ? '|o' : 'o|';
  if (arrow === 'er-many') return side === 'left' ? '}|' : '|{';
  if (arrow === 'er-zero-many') return side === 'left' ? '}o' : 'o{';
  return '||';
}

function formatErAttrLine(raw: string): string {
  const line = raw.trim();
  if (!line) return '';
  // 将 Spinth 展示格式 `PK id: int` 还原为标准 Mermaid ER 语法 `int id PK`
  const m = /^(?:(PK|FK|UK(?:,[A-Z]+)*)\s+)?([^\s:]+)\s*:\s*([^\s]+)$/.exec(line);
  if (m) {
    const flags = m[1] ? ` ${m[1]}` : '';
    return `${m[3]} ${m[2]}${flags}`;
  }
  return line;
}

export function exportClassMermaid(widgets: IWidgetData[]): {
  code: string;
  exportedCount: number;
  omittedCount: number;
} {
  const boxes: CompartmentWidget[] = [];
  const lines: LineWidget[] = [];
  let omittedCount = 0;

  for (const w of widgets) {
    if (w.type === 'COMPARTMENT') boxes.push(w);
    else if (w.type === 'LINE') lines.push(w);
    else omittedCount++;
  }

  boxes.sort((a, b) => a.y - b.y || a.x - b.x);
  const idMap = new Map<string, string>();
  const usedIds = new Set<string>();
  const out: string[] = ['classDiagram'];

  boxes.forEach((b, idx) => {
    let cid = safeClassId(b.header || '', `Class${idx + 1}`);
    if (usedIds.has(cid)) cid = `${cid}_${idx + 1}`;
    usedIds.add(cid);
    idMap.set(b.id, cid);

    const memberLines: string[] = [];
    if (b.stereotype) memberLines.push(`    <<${b.stereotype}>>`);
    for (const sec of b.sections ?? []) {
      for (const ln of sec.split('\n')) {
        const t = ln.trim();
        if (t) memberLines.push(`    ${t}`);
      }
    }

    if (memberLines.length > 0) {
      out.push(`  class ${cid} {`);
      out.push(...memberLines);
      out.push('  }');
    } else {
      out.push(`  class ${cid}`);
    }
  });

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
    const startMult = l.startLabel ? ` "${l.startLabel}"` : '';
    const endMult = l.endLabel ? ` "${l.endLabel}"` : '';
    const label = htmlToPlainText(l.text ?? '')
      .replace(/\r?\n/g, ' ')
      .trim();
    const labelPart = label ? ` : ${label}` : '';
    out.push(`  ${src}${startMult} ${formatClassArrow(l)}${endMult} ${dst}${labelPart}`);
    exportedLines++;
  }

  return {
    code: out.join('\n'),
    exportedCount: boxes.length + exportedLines,
    omittedCount,
  };
}

export function exportErMermaid(widgets: IWidgetData[]): {
  code: string;
  exportedCount: number;
  omittedCount: number;
} {
  const boxes: CompartmentWidget[] = [];
  const lines: LineWidget[] = [];
  let omittedCount = 0;

  for (const w of widgets) {
    if (w.type === 'COMPARTMENT') boxes.push(w);
    else if (w.type === 'LINE') lines.push(w);
    else omittedCount++;
  }

  boxes.sort((a, b) => a.y - b.y || a.x - b.x);
  const idMap = new Map<string, string>();
  const usedIds = new Set<string>();
  const out: string[] = ['erDiagram'];

  boxes.forEach((b, idx) => {
    let eid = safeClassId(b.header || '', `ENTITY_${idx + 1}`);
    if (usedIds.has(eid)) eid = `${eid}_${idx + 1}`;
    usedIds.add(eid);
    idMap.set(b.id, eid);

    const attrs: string[] = [];
    for (const sec of b.sections ?? []) {
      for (const ln of sec.split('\n')) {
        const formatted = formatErAttrLine(ln);
        if (formatted) attrs.push(`    ${formatted}`);
      }
    }

    if (attrs.length > 0) {
      out.push(`  ${eid} {`);
      out.push(...attrs);
      out.push('  }');
    } else {
      out.push(`  ${eid}`);
    }
  });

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
    const left = formatErCardinality(l.startArrow, 'left');
    const right = formatErCardinality(l.endArrow, 'right');
    const mid = l.dashed ? '..' : '--';
    const label =
      htmlToPlainText(l.text ?? '')
        .replace(/\r?\n/g, ' ')
        .trim() || 'relates';
    out.push(`  ${src} ${left}${mid}${right} ${dst} : ${label}`);
    exportedLines++;
  }

  return {
    code: out.join('\n'),
    exportedCount: boxes.length + exportedLines,
    omittedCount,
  };
}
