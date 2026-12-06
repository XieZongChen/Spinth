import type { Graphics } from 'pixi.js';
import type { ShapeBadge } from '../../types';

/** 任务 / 子流程角标（docs/04-widgets-and-diagrams/bpmn.md）：纯几何 + 唯一 PIXI 绘制入口。
 *  独立模块避免 shapeVm 超行数红线；只描边不填充，颜色由调用方单源传入。 */

export const SHAPE_BADGE_BOX = 14;
export const SHAPE_BADGE_INSET = 8;
export const SHAPE_BADGE_MIN_WIDTH = 48;
export const SHAPE_BADGE_MIN_HEIGHT = 36;
export const SHAPE_BADGE_STROKE_WIDTH = 1.5;
export const SHAPE_BADGE_SERVICE_TEETH = 6;

type Pt = { x: number; y: number };

export interface IShapeBadgeGeometry {
  badge: ShapeBadge;
  box: { x: number; y: number; width: number; height: number; radius?: number };
  /** bpmn-user：头圆 + 肩弧 */
  head?: { cx: number; cy: number; r: number };
  shoulder?: { from: Pt; control: Pt; to: Pt };
  /** bpmn-service：轴心圆 + 六齿短线 */
  hub?: { cx: number; cy: number; r: number };
  teeth?: Array<{ from: Pt; to: Pt }>;
  /** bpmn-subprocess：底部方框内的 + 两笔 */
  plus?: Array<{ from: Pt; to: Pt }>;
}

/** 纯几何：框过小时返回 null（不画，避免挤压）；坐标均为形状局部系 */
export function shapeBadgeGeometry(
  badge: ShapeBadge,
  width: number,
  height: number,
): IShapeBadgeGeometry | null {
  if (width < SHAPE_BADGE_MIN_WIDTH || height < SHAPE_BADGE_MIN_HEIGHT) return null;
  if (badge === 'bpmn-subprocess') {
    const box = {
      x: width / 2 - SHAPE_BADGE_BOX / 2,
      y: height - SHAPE_BADGE_BOX - 4,
      width: SHAPE_BADGE_BOX,
      height: SHAPE_BADGE_BOX,
      radius: 2,
    };
    const cx = box.x + SHAPE_BADGE_BOX / 2;
    const cy = box.y + SHAPE_BADGE_BOX / 2;
    return {
      badge,
      box,
      plus: [
        { from: { x: box.x + 3, y: cy }, to: { x: box.x + 11, y: cy } },
        { from: { x: cx, y: box.y + 3 }, to: { x: cx, y: box.y + 11 } },
      ],
    };
  }
  const box = {
    x: SHAPE_BADGE_INSET,
    y: SHAPE_BADGE_INSET,
    width: SHAPE_BADGE_BOX,
    height: SHAPE_BADGE_BOX,
  };
  if (badge === 'bpmn-user') {
    return {
      badge,
      box,
      head: { cx: box.x + 7, cy: box.y + 5.2, r: 3.1 },
      shoulder: {
        from: { x: box.x + 2.2, y: box.y + 13.2 },
        control: { x: box.x + 7, y: box.y + 6.8 },
        to: { x: box.x + 11.8, y: box.y + 13.2 },
      },
    };
  }
  const cx = box.x + 7;
  const cy = box.y + 7;
  const hubR = 3.8;
  const teeth = Array.from({ length: SHAPE_BADGE_SERVICE_TEETH }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / SHAPE_BADGE_SERVICE_TEETH;
    return {
      from: { x: cx + Math.cos(a) * hubR, y: cy + Math.sin(a) * hubR },
      to: { x: cx + Math.cos(a) * 6.5, y: cy + Math.sin(a) * 6.5 },
    };
  });
  return { badge, box, hub: { cx, cy, r: hubR }, teeth };
}

/** 唯一绘制入口：只 stroke，无 fill / 无 clear（不覆盖形状本体） */
export function drawShapeBadge(
  g: Graphics,
  badge: ShapeBadge,
  width: number,
  height: number,
  color: number,
): void {
  const geom = shapeBadgeGeometry(badge, width, height);
  if (!geom) return;
  const stroke = {
    width: SHAPE_BADGE_STROKE_WIDTH,
    color,
    cap: 'round' as const,
    join: 'round' as const,
  };
  if (geom.head) g.circle(geom.head.cx, geom.head.cy, geom.head.r).stroke(stroke);
  if (geom.shoulder) {
    const s = geom.shoulder;
    g.moveTo(s.from.x, s.from.y)
      .quadraticCurveTo(s.control.x, s.control.y, s.to.x, s.to.y)
      .stroke(stroke);
  }
  if (geom.hub) g.circle(geom.hub.cx, geom.hub.cy, geom.hub.r).stroke(stroke);
  if (geom.teeth) {
    for (const t of geom.teeth) g.moveTo(t.from.x, t.from.y).lineTo(t.to.x, t.to.y);
    g.stroke(stroke);
  }
  if (geom.badge === 'bpmn-subprocess') {
    const b = geom.box;
    g.roundRect(b.x, b.y, b.width, b.height, b.radius ?? 2).stroke(stroke);
    for (const p of geom.plus ?? []) g.moveTo(p.from.x, p.from.y).lineTo(p.to.x, p.to.y);
    g.stroke(stroke);
  }
}
