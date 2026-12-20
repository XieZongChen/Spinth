import type { ShapeType } from '../../types';

export interface INodeSize {
  width: number;
  height: number;
}

const FONT_SIZE = 14;
const LINE_HEIGHT = 20;
const PADDING_X = 28;
const PADDING_Y = 18;
const MAX_LINE_WIDTH = 220;

/** 估算单行纯文本像素宽（CJK 字符按 1em，ASCII 按 0.58em） */
export function estimateTextLineWidth(line: string, fontSize = FONT_SIZE): number {
  let width = 0;
  for (const ch of line) {
    const code = ch.codePointAt(0) ?? 0;
    const isWide =
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0xff00 && code <= 0xffef);
    width += isWide ? fontSize : fontSize * 0.58;
  }
  return width;
}

/** 估算节点在 Spinth 默认排版下的合理宽高（布局前置，避免文字溢出或框体重叠） */
export function measureFlowchartNode(label: string, shapeType: ShapeType): INodeSize {
  const rawLines = (label || ' ').split('\n');
  let maxLineW = 0;
  let totalLines = 0;

  for (const raw of rawLines) {
    const w = estimateTextLineWidth(raw);
    if (w <= MAX_LINE_WIDTH) {
      maxLineW = Math.max(maxLineW, w);
      totalLines += 1;
    } else {
      const wrapped = Math.ceil(w / MAX_LINE_WIDTH);
      maxLineW = MAX_LINE_WIDTH;
      totalLines += wrapped;
    }
  }

  let width = Math.ceil(maxLineW + PADDING_X * 2);
  let height = Math.ceil(Math.max(1, totalLines) * LINE_HEIGHT + PADDING_Y * 2);

  if (shapeType === 'diamond') {
    // 菱形内接安全区较小，按系数放大保证文字居中不越边
    width = Math.max(136, Math.ceil(width * 1.35));
    height = Math.max(76, Math.ceil(height * 1.35));
  } else if (
    shapeType === 'hexagon' ||
    shapeType === 'parallelogram-right' ||
    shapeType === 'parallelogram-left'
  ) {
    width = Math.max(136, Math.ceil(width * 1.18));
    height = Math.max(60, height);
  } else if (shapeType === 'stadium' || shapeType === 'ellipse') {
    width = Math.max(112, width);
    height = Math.max(48, height);
  } else if (shapeType === 'eng-database') {
    width = Math.max(128, width);
    height = Math.max(72, height + 14);
  } else {
    width = Math.max(120, width);
    height = Math.max(56, height);
  }

  return { width, height };
}

/** 估算时序图生命线头框宽度 */
export function measureLifelineWidth(label: string): number {
  const textW = estimateTextLineWidth(label || '');
  return Math.max(132, Math.min(220, Math.ceil(textW + 36)));
}
