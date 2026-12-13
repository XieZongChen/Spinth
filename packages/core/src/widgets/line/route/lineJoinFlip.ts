import type { IRect } from '../../../common/geometry';
import { NODE_MARGIN } from './lineGeometry';
import type { JoinDir } from './lineMathTypes';

/**
 * 对向锚边方位反转（docs/03-render-and-interaction/connectors-and-routing.md）：两端沿对向
 * 锚边连线（`right↔left` / `bottom↔top`）时，若宿主整体越到对方另一侧，旧的 join
 * 会让两端走廊各自外扩后绕一大圈。这里给出「应翻到哪一对面」，由调用方决定是否落库。
 *
 * 越过阈值取 NODE_MARGIN：走廊点本身外扩这么多，恰好贴合时翻面反而抖动。
 */
export function flipOppositeJoins(
  startRect: IRect,
  endRect: IRect,
  startJoin: JoinDir,
  endJoin: JoinDir,
): { startJoin: JoinDir; endJoin: JoinDir } | null {
  const leftOf = (a: IRect, b: IRect): boolean => b.x + b.width + NODE_MARGIN < a.x;
  const aboveOf = (a: IRect, b: IRect): boolean => b.y + b.height + NODE_MARGIN < a.y;
  if (startJoin === 'right' && endJoin === 'left' && leftOf(startRect, endRect)) {
    return { startJoin: 'left', endJoin: 'right' };
  }
  if (startJoin === 'left' && endJoin === 'right' && leftOf(endRect, startRect)) {
    return { startJoin: 'right', endJoin: 'left' };
  }
  if (startJoin === 'bottom' && endJoin === 'top' && aboveOf(startRect, endRect)) {
    return { startJoin: 'top', endJoin: 'bottom' };
  }
  if (startJoin === 'top' && endJoin === 'bottom' && aboveOf(endRect, startRect)) {
    return { startJoin: 'bottom', endJoin: 'top' };
  }
  return null;
}
