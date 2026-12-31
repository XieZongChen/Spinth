import type { IRect } from '../../../common/geometry';
import type { JoinDir } from '../route/lineMath';

/**
 * 键盘四向 Quick-Add 的方向映射与视口边缘跟随（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：
 * 纯逻辑（无 PIXI / 无服务），与 `LineQuickAddService.quickAddInDirection` 共用。
 */

export type QuickAddDirection = 'up' | 'down' | 'left' | 'right';

/** ArrowUp/Down/Left/Right → 连接边 */
export const QUICK_ADD_DIRECTION_JOIN: Record<QuickAddDirection, JoinDir> = {
  up: 'top',
  down: 'bottom',
  left: 'left',
  right: 'right',
};

/**
 * 视口边缘跟随的最小屏幕位移：目标矩形屏幕包围盒越出 `[margin, size-margin]` 时给出
 * `panBy` 位移（正 = 内容视觉右/下移）；已完整可见 → {0,0}。
 */
export function revealPanDelta(
  rect: IRect,
  toScreen: (p: { x: number; y: number }) => { x: number; y: number },
  size: { width: number; height: number },
  margin = 24,
): { dx: number; dy: number } {
  if (size.width <= 0 || size.height <= 0) return { dx: 0, dy: 0 };
  const tl = toScreen({ x: rect.x, y: rect.y });
  const br = toScreen({ x: rect.x + rect.width, y: rect.y + rect.height });
  const left = Math.min(tl.x, br.x);
  const right = Math.max(tl.x, br.x);
  const top = Math.min(tl.y, br.y);
  const bottom = Math.max(tl.y, br.y);
  let dx = 0;
  let dy = 0;
  if (right > size.width - margin) dx = size.width - margin - right;
  else if (left < margin) dx = margin - left;
  if (bottom > size.height - margin) dy = size.height - margin - bottom;
  else if (top < margin) dy = margin - top;
  return { dx, dy };
}
