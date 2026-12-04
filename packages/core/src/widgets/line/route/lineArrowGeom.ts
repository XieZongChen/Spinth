import type { Graphics } from 'pixi.js';
import type { LineArrow } from '../../../types';
import type { IPt } from './lineMathTypes';
import { segmentDirection } from './lineGeometry';

/**
 * 连线箭头几何与绘制（specs/uml-er.md §2.3）：纯几何 `computeLineArrow` 供
 * vitest 直测顶点/圆心/线段；`drawLineArrow` 是唯一 PIXI 绘制入口。
 * 旧开/实心/菱形箭头的顶点公式逐字沿用 lineVm 内联实现——像素几何逐值冻结。
 */

/** 空心族箭长（世界像素）；历史开/实心箭头仍为 10（specs/uml-er.md §2.2） */
export const ARROW_LEN = 12;
const LEGACY_LEN = 10;
const OPEN_ANGLE = Math.PI / 7;
const SOLID_DIAMOND_LEN = LEGACY_LEN * 1.4;
const SOLID_DIAMOND_WID = LEGACY_LEN * 0.7;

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
  // diamond：长轴沿箭向、前顶点贴 tip（旧实现逐字保留）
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
