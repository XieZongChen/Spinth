import {
  inverseRotatePoint,
  pointInRotatedRect,
  rotatedRectBounds,
  rotatedRectCorners,
  rotatedRectIntersectsRect,
  type IPoint,
} from '../../common/geometry';

export { rotatePointAround } from '../../common/geometry';
export {
  inverseRotatePoint,
  pointInRotatedRect,
  rotatedRectBounds,
  rotatedRectCorners,
  rotatedRectIntersectsRect,
};

/**
 * 旋转数学（docs/03-render-and-interaction/selection-and-transform.md 旋转首版；resizeMath 同款纪律）：无状态纯函数，
 * 一切从「局部矩形 + θ + 输入点」推导，幂等。屏幕/世界共用（pixi 坐标系
 * y 轴向下，θ 正 = 视觉顺时针，与 pixi rotation 同向）。
 */

export const ROTATE_STEP = Math.PI / 12; // Shift 步进 15°
const TWO_PI = Math.PI * 2;

/** 角度归一到 [0, 2π) */
export function normalizeAngle(theta: number): number {
  const t = theta % TWO_PI;
  return t < 0 ? t + TWO_PI : t;
}

/** 指针绕中心的旋转角（atan2：右 = 0，下 = π/2——顺时针递增） */
export function pointerAngle(center: IPoint, p: IPoint): number {
  return Math.atan2(p.y - center.y, p.x - center.x);
}

/** 角度步进量化（Shift 15°） */
export function snapAngle(theta: number, step = ROTATE_STEP): number {
  return Math.round(theta / step) * step;
}

/**
 * pivot 式根变换（docs/03-render-and-interaction/selection-and-transform.md 渲染落点）：x/y 数据语义（未旋转局部左上角）
 * 不变，pivot = 中心、position = 中心。θ=0 时视觉左上 = posX − w/2 = x
 * （与旧「position=左上」渲染逐字节等价）。
 */
export function computeRootTransform(
  x: number,
  y: number,
  w: number,
  h: number,
  theta: number,
): {
  pivotX: number;
  pivotY: number;
  posX: number;
  posY: number;
  rotation: number;
} {
  return { pivotX: w / 2, pivotY: h / 2, posX: x + w / 2, posY: y + h / 2, rotation: theta };
}
