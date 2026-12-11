import type { IRect } from '../../common/geometry';
import { rotatedRectCorners } from './rotateMath';

export type RotateCorner = 'nw' | 'ne' | 'se' | 'sw';
export const ROTATE_ZONE_OFFSET = 16;
export const ROTATE_ZONE_HIT_RADIUS = 10;

/** 旋转光标（系统无原生旋转指针；白底深灰双层描边保证双主题可见）。 */
export const ROTATE_CURSOR = (() => {
  const arc = 'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8';
  const arrow = 'M21 3v5h-5';
  const path = (d: string, stroke: string, w: number): string =>
    '<path d="' +
    d +
    '" stroke="' +
    stroke +
    '" stroke-width="' +
    w +
    '" stroke-linecap="round" stroke-linejoin="round" fill="none"/>';
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">' +
    path(arc, '#ffffff', 4.4) +
    path(arrow, '#ffffff', 4.4) +
    path(arc, '#1f2937', 2.4) +
    path(arrow, '#1f2937', 2.4) +
    '</svg>';
  return 'url("data:image/svg+xml;utf8,' + encodeURIComponent(svg) + '") 12 12, grab';
})();

/** 四角外侧旋转热区中心（世界坐标，屏幕恒定偏移）：中心在角点外对角线
 *  `ROTATE_ZONE_OFFSET/scale`；角缩放柄仍在上层，命中优先。 */
export function rotateZoneCenters(
  rect: IRect,
  rotation: number,
  scale: number,
): Record<RotateCorner, { x: number; y: number }> {
  const corners = rotatedRectCorners(rect, rotation);
  const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  const off = ROTATE_ZONE_OFFSET / (scale || 1);
  const cornerKeys: RotateCorner[] = ['nw', 'ne', 'se', 'sw'];
  const out = {} as Record<RotateCorner, { x: number; y: number }>;
  corners.forEach((p, i) => {
    const dx = p.x - center.x;
    const dy = p.y - center.y;
    const len = Math.hypot(dx, dy) || 1;
    out[cornerKeys[i]!] = { x: p.x + (dx / len) * off, y: p.y + (dy / len) * off };
  });
  return out;
}

/** 角度显示：归一到 -180..180 的整数度（180 保持 +180）。 */
export function formatAngle(theta: number): string {
  const deg = ((theta * 180) / Math.PI) % 360;
  const normalized = deg > 180 ? deg - 360 : deg < -180 ? deg + 360 : deg;
  return Math.round(normalized) + '°';
}
