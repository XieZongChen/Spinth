import type { Graphics } from 'pixi.js';
import type { LineArrow } from '../../../types';
import type { IPt } from './lineMathTypes';
import { segmentDirection } from './lineGeometry';

/**
 * 连线箭头几何与绘制（docs/04-widgets-and-diagrams/uml-class-and-er.md）：纯几何 `computeLineArrow` 供
 * vitest 直测顶点/圆心/线段；`drawLineArrow` 是唯一 PIXI 绘制入口。
 * 旧开/实心/菱形箭头的顶点公式逐字沿用 lineVm 内联实现——像素几何逐值冻结；
 * 空心族只 stroke 不 fill，由 lineVm 的 `arrowTailInset` 让线身退到图形尾部；
 * ER 鸦爪爪尖贴实体端张开、向后汇聚到轴线一点，带圆两态由连接轴线补齐。
 */

/** 空心族箭长（世界像素）；历史开/实心箭头仍为 10（docs/04-widgets-and-diagrams/uml-class-and-er.md） */
export const ARROW_LEN = 12;
/** 空心菱形长轴（1.4× 空心族箭长） */
export const HOLLOW_DIAMOND_LEN = ARROW_LEN * 1.4;
/** ER 零或一：R4 圆心距 16 + 半径；线身停在圆后缘 20 */
export const ER_ZERO_ONE_INSET = 20;
/** ER 零或多：R4 圆心距 14 + 半径；鸦爪汇聚点贴圆前缘，线身停在 18 */
export const ER_ZERO_MANY_INSET = 18;
/** 空心圆（BPMN 消息流起点）：R4 圆心距 tip 4，前缘贴 tip；线身退让 8 */
export const HOLLOW_CIRCLE_RADIUS = 4;
export const HOLLOW_CIRCLE_INSET = HOLLOW_CIRCLE_RADIUS * 2;
const LEGACY_LEN = 10;
const OPEN_ANGLE = Math.PI / 7;
const SOLID_DIAMOND_LEN = LEGACY_LEN * 1.4;
const SOLID_DIAMOND_WID = LEGACY_LEN * 0.7;
const HOLLOW_TRI_HALF = ARROW_LEN * 0.5;
const HOLLOW_DIA_HALF = (ARROW_LEN * 0.7) / 2;
const ER_BAR_NEAR = 4;
const ER_BAR_FAR = 10;
const ER_BAR_HALF = 5;
const ER_CROW_LEN = 10;
const ER_CROW_HALF = 5;
const ER_MANY_BAR = 14;
const ER_ZERO_ONE_CENTER = 16;
const ER_ZERO_MANY_CENTER = 14;
const ER_CIRCLE_RADIUS = 4;

export interface ILineArrowGeom {
  /** 实心闭合多边形（solid / diamond） */
  fill: IPt[][];
  /** 只描边闭合多边形（空心三角 / 空心菱形） */
  outline: IPt[][];
  /** 开放折线（开箭头 / ER 短杠 / 鸦爪） */
  polylines: IPt[][];
  /** 空心圆（ER 零基数） */
  circles: Array<{ center: IPt; radius: number }>;
}

const empty = (): ILineArrowGeom => ({ fill: [], outline: [], polylines: [], circles: [] });

/** 线身需退让的长度（只作用于渲染路径；0 = 不退让） */
const TAIL_INSET: Record<LineArrow, number> = {
  none: 0,
  arrow: 0,
  solid: 0,
  diamond: 0,
  'hollow-triangle': ARROW_LEN,
  'hollow-diamond': HOLLOW_DIAMOND_LEN,
  'er-one': 0,
  'er-zero-one': ER_ZERO_ONE_INSET,
  'er-many': 0,
  'er-zero-many': ER_ZERO_MANY_INSET,
  'hollow-circle': HOLLOW_CIRCLE_INSET,
};

export function arrowTailInset(arrow: LineArrow): number {
  return TAIL_INSET[arrow];
}

/** 纯几何：顶点/圆心/线段全部世界坐标，供单测与 drawLineArrow 共用 */
export function computeLineArrow(from: IPt, to: IPt, arrow: LineArrow): ILineArrowGeom {
  if (arrow === 'none') return empty();
  const dir = segmentDirection(from, to);
  const tip = { x: to.x, y: to.y };
  const ang = Math.atan2(dir.y, dir.x);
  const n = { x: -dir.y, y: dir.x };
  /** 距 tip 沿箭向 `along`、沿法向 `side` 的点 */
  const p = (along: number, side = 0): IPt => ({
    x: tip.x - dir.x * along + n.x * side,
    y: tip.y - dir.y * along + n.y * side,
  });
  if (arrow === 'arrow') {
    const p1 = {
      x: tip.x - LEGACY_LEN * Math.cos(ang - OPEN_ANGLE),
      y: tip.y - LEGACY_LEN * Math.sin(ang - OPEN_ANGLE),
    };
    const p2 = {
      x: tip.x - LEGACY_LEN * Math.cos(ang + OPEN_ANGLE),
      y: tip.y - LEGACY_LEN * Math.sin(ang + OPEN_ANGLE),
    };
    return { ...empty(), polylines: [[p1, tip, p2]] };
  }
  if (arrow === 'solid') {
    const p1 = {
      x: tip.x - LEGACY_LEN * Math.cos(ang - OPEN_ANGLE),
      y: tip.y - LEGACY_LEN * Math.sin(ang - OPEN_ANGLE),
    };
    const p2 = {
      x: tip.x - LEGACY_LEN * Math.cos(ang + OPEN_ANGLE),
      y: tip.y - LEGACY_LEN * Math.sin(ang + OPEN_ANGLE),
    };
    return { ...empty(), fill: [[tip, p1, p2]] };
  }
  if (arrow === 'diamond') {
    // 长轴沿箭向、前顶点贴 tip（旧实现逐字保留，浮点运算顺序不改）
    const back = { x: tip.x - dir.x * SOLID_DIAMOND_LEN, y: tip.y - dir.y * SOLID_DIAMOND_LEN };
    const mid = {
      x: tip.x - dir.x * (SOLID_DIAMOND_LEN / 2),
      y: tip.y - dir.y * (SOLID_DIAMOND_LEN / 2),
    };
    const half = SOLID_DIAMOND_WID / 2;
    return {
      ...empty(),
      fill: [
        [
          tip,
          { x: mid.x + n.x * half, y: mid.y + n.y * half },
          back,
          { x: mid.x - n.x * half, y: mid.y - n.y * half },
        ],
      ],
    };
  }
  if (arrow === 'hollow-triangle') {
    return {
      ...empty(),
      outline: [[tip, p(ARROW_LEN, HOLLOW_TRI_HALF), p(ARROW_LEN, -HOLLOW_TRI_HALF)]],
    };
  }
  if (arrow === 'hollow-diamond') {
    return {
      ...empty(),
      outline: [
        [
          tip,
          p(HOLLOW_DIAMOND_LEN / 2, HOLLOW_DIA_HALF),
          p(HOLLOW_DIAMOND_LEN),
          p(HOLLOW_DIAMOND_LEN / 2, -HOLLOW_DIA_HALF),
        ],
      ],
    };
  }
  if (arrow === 'hollow-circle') {
    // 圆心沿箭向退 4（前缘贴 tip）；只 stroke 不 fill，圆内真正透明
    return {
      ...empty(),
      circles: [{ center: p(HOLLOW_CIRCLE_RADIUS), radius: HOLLOW_CIRCLE_RADIUS }],
    };
  }
  const bar = (along: number): IPt[] => [p(along, ER_BAR_HALF), p(along, -ER_BAR_HALF)];
  /** 鸦爪：爪尖贴实体端（tip 侧）张开，向后汇聚到轴线一点（IE 记法 —|<） */
  const crow = (): IPt[][] => [
    [p(0, ER_CROW_HALF), p(ER_CROW_LEN)],
    [tip, p(ER_CROW_LEN)],
    [p(0, -ER_CROW_HALF), p(ER_CROW_LEN)],
  ];
  const circle = (centerAlong: number): Array<{ center: IPt; radius: number }> => [
    { center: p(centerAlong), radius: ER_CIRCLE_RADIUS },
  ];
  switch (arrow) {
    case 'er-one':
      return { ...empty(), polylines: [bar(ER_BAR_NEAR), bar(ER_BAR_FAR)] };
    case 'er-zero-one':
      return {
        ...empty(),
        // 短杠靠 tip；补轴线从 tip 穿过短杠接到圆前缘（16 - 4 = 12）
        polylines: [bar(ER_BAR_NEAR), [tip, p(ER_ZERO_ONE_CENTER - ER_CIRCLE_RADIUS)]],
        circles: circle(ER_ZERO_ONE_CENTER),
      };
    case 'er-many':
      return { ...empty(), polylines: [...crow(), bar(ER_MANY_BAR)] };
    case 'er-zero-many':
      return { ...empty(), polylines: crow(), circles: circle(ER_ZERO_MANY_CENTER) };
    default:
      return empty();
  }
}

const trace = (g: Graphics, poly: IPt[]): Graphics => {
  g.moveTo(poly[0]!.x, poly[0]!.y);
  for (let i = 1; i < poly.length; i++) g.lineTo(poly[i]!.x, poly[i]!.y);
  return g;
};

export function drawLineArrow(
  g: Graphics,
  from: IPt,
  to: IPt,
  arrow: LineArrow,
  strokeWidth: number,
  color: number,
): void {
  if (arrow === 'none') return;
  const geom = computeLineArrow(from, to, arrow);
  if (arrow === 'arrow') {
    const line = geom.polylines[0];
    if (line) trace(g, line).stroke({ width: strokeWidth, color, cap: 'round' });
    return;
  }
  if (arrow === 'solid' || arrow === 'diamond') {
    const poly = geom.fill[0];
    if (poly) trace(g, poly).closePath().fill({ color });
    return;
  }
  // 空心族 / ER：闭合多边形与圆只 stroke，短杠与鸦爪逐子路径 stroke
  for (const poly of geom.outline)
    trace(g, poly).closePath().stroke({ width: strokeWidth, color, cap: 'round', join: 'round' });
  for (const poly of geom.polylines)
    trace(g, poly).stroke({ width: strokeWidth, color, cap: 'round', join: 'round' });
  for (const c of geom.circles)
    g.circle(c.center.x, c.center.y, c.radius).stroke({ width: strokeWidth, color });
}
