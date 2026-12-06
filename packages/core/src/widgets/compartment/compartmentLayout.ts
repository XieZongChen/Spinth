import type { IRect } from '../../common/geometry';
import type { ResizeDir } from '../../types';
import type { CompartmentData } from '../../types';

/**
 * COMPARTMENT 纯几何（docs/04-widgets-and-diagrams/uml-class-and-er.md）：头区/栏矩形、ER 行解析、命中与
 * 最小缩放。渲染、编辑框、命中三处同源；不依赖 PIXI，可单测直测。
 */

export const COMPARTMENT_MIN_W = 140;
export const COMPARTMENT_MIN_H = 72;
export const CLASS_DEFAULT_SIZE = { width: 200, height: 132 };
export const ENTITY_DEFAULT_SIZE = { width: 220, height: 120 };

export const COMPARTMENT_PAD_X = 8;
export const SECTION_LINE_H = 18;
export const SECTION_PAD_Y = 4;
export const STEREOTYPE_H = 16;
export const HEADER_TEXT_H = 20;
export const HEADER_PAD_Y = 6;
export const CLASS_TEXT_SIZE = 12;
export const HEADER_TEXT_SIZE = 13;
export const STEREOTYPE_TEXT_SIZE = 11;
export const COMPARTMENT_HEADER_BG_LIGHT = '#eef2ff';
export const COMPARTMENT_HEADER_BG_DARK = '#2b2b3d';
export const COMPARTMENT_BORDER = '#1f2937';

export interface ICompartmentLayout {
  headerRect: IRect;
  headerTextRect: IRect;
  stereotypeRect: IRect | null;
  sectionRects: IRect[];
  dividerYs: number[];
  contentHeight: number;
}

export interface IEntityRow {
  badges: Array<'PK' | 'FK'>;
  name: string;
  typeText: string;
}

const BADGE_RE = /^\s*(PK\s*,\s*FK|FK\s*,\s*PK|PK|FK)\b\s*(.*)$/i;

/** ER 行解析（docs/04-widgets-and-diagrams/uml-class-and-er.md）：行首 PK/FK 徽标 + 字段名/类型 */
export function parseEntityRow(rawLine: string): IEntityRow {
  const raw = rawLine ?? '';
  const m = BADGE_RE.exec(raw);
  let badges: Array<'PK' | 'FK'> = [];
  let rest = raw;
  if (m) {
    const token = m[1]!.toUpperCase().replace(/\s+/g, '');
    badges =
      token.includes('PK') && token.includes('FK')
        ? ['PK', 'FK']
        : token === 'PK'
          ? ['PK']
          : ['FK'];
    rest = m[2] ?? '';
  }
  const trimmed = rest.trim();
  if (trimmed.length === 0) return { badges, name: '', typeText: '' };
  const colon = trimmed.indexOf(':');
  if (colon >= 0) {
    return {
      badges,
      name: trimmed.slice(0, colon).trim(),
      typeText: trimmed.slice(colon + 1).trim(),
    };
  }
  const parts = trimmed.match(/^(\S+)(?:\s+([\s\S]*))?$/);
  return {
    badges,
    name: parts?.[1] ?? '',
    typeText: (parts?.[2] ?? '').trim(),
  };
}

const lineCount = (text: string | undefined): number => {
  const s = text ?? '';
  return Math.max(1, s.split('\n').length);
};

const sectionNaturalHeight = (text: string | undefined): number =>
  lineCount(text) * SECTION_LINE_H + SECTION_PAD_Y * 2;

/** 头区/栏矩形（world 局部坐标，x=0 起）；height 是外框高度，用于余量分配 */
export function layoutCompartment(
  data: Pick<CompartmentData, 'variant' | 'stereotype' | 'header' | 'sections'>,
  width: number,
  height: number,
): ICompartmentLayout {
  const hasStereotype = Boolean(data.stereotype?.trim());
  const headerH = HEADER_PAD_Y * 2 + (hasStereotype ? STEREOTYPE_H + HEADER_TEXT_H : HEADER_TEXT_H);
  const headerRect: IRect = { x: 0, y: 0, width, height: headerH };
  const stereotypeRect: IRect | null = hasStereotype
    ? { x: 0, y: HEADER_PAD_Y, width, height: STEREOTYPE_H }
    : null;
  const headerTextRect: IRect = {
    x: COMPARTMENT_PAD_X,
    y: HEADER_PAD_Y + (hasStereotype ? STEREOTYPE_H : 0),
    width: Math.max(0, width - COMPARTMENT_PAD_X * 2),
    height: HEADER_TEXT_H,
  };
  const source = data.sections.length > 0 ? data.sections : [''];
  const sectionRects: IRect[] = [];
  let cursor = headerH;
  for (const text of source) {
    const h = sectionNaturalHeight(text);
    sectionRects.push({ x: 0, y: cursor, width, height: h });
    cursor += h;
  }
  const contentHeight = cursor;
  if (height > contentHeight && sectionRects.length > 0) {
    sectionRects[sectionRects.length - 1]!.height += height - contentHeight;
  }
  const dividerYs = [headerH, ...sectionRects.slice(0, -1).map((r) => r.y + r.height)];
  return { headerRect, headerTextRect, stereotypeRect, sectionRects, dividerYs, contentHeight };
}

/** 栏内文字可见裁剪矩形：栏底与外框底取小（手动拉矮/长行折行防穿出） */
export function sectionClipRect(rect: IRect, width: number, outerHeight: number): IRect {
  const bottom = Math.min(rect.y + rect.height, outerHeight);
  return { x: rect.x, y: rect.y, width, height: Math.max(0, bottom - rect.y) };
}

/** 命中：标题或第 n 栏（超出最后一栏但仍在框内 → 最后一栏） */
export function hitCompartmentPart(
  localPt: { x: number; y: number },
  layout: ICompartmentLayout,
): 'header' | { section: number } | null {
  const last = layout.sectionRects[layout.sectionRects.length - 1];
  const bottom = last ? last.y + last.height : layout.headerRect.height;
  if (localPt.y < 0 || localPt.y > bottom) return null;
  if (localPt.y < layout.headerRect.y + layout.headerRect.height) return 'header';
  for (let i = 0; i < layout.sectionRects.length; i++) {
    const r = layout.sectionRects[i]!;
    if (localPt.y >= r.y && localPt.y <= r.y + r.height) return { section: i };
  }
  if (layout.sectionRects.length > 0) return { section: layout.sectionRects.length - 1 };
  return null;
}

/** 缩放整形：按被拖边把宽/高钳到最小尺寸（west/north 同步移动 x/y） */
export function constrainCompartmentResize(start: IRect, next: IRect, dir: ResizeDir): IRect {
  const width = Math.max(COMPARTMENT_MIN_W, next.width);
  const height = Math.max(COMPARTMENT_MIN_H, next.height);
  const x = dir.includes('w') ? start.x + start.width - width : next.x;
  const y = dir.includes('n') ? start.y + start.height - height : next.y;
  return { x, y, width, height };
}

export function autoHeightTarget(
  data: Pick<CompartmentData, 'variant' | 'stereotype' | 'header' | 'sections'>,
  width: number,
): number {
  return Math.max(COMPARTMENT_MIN_H, layoutCompartment(data, width, 0).contentHeight);
}
