import type { IPoint, IRect } from '../../common/geometry';
import type { ResizeDir } from '../../types/base';

export type CornerDir = Extract<ResizeDir, 'nw' | 'ne' | 'se' | 'sw'>;

export interface IMultiMemberStart {
  id: string;
  start: IRect;
}

export interface IMultiMemberNext {
  id: string;
  next: IRect;
}

/** 联合外框四角等比缩放（docs/03-render-and-interaction/selection-and-transform.md）：
 *  锚点 = dir 对角；指针在锚点—拖动角向量上的投影给统一 k，保持 group 宽高比；
 *  minK 保证任意成员不小于 minMemberSize（不翻转）。 */
export function computeMultiResize(
  groupStart: IRect,
  members: ReadonlyArray<IMultiMemberStart>,
  dir: CornerDir,
  pointer: IPoint,
  minMemberSize = 20,
): { groupRect: IRect; members: IMultiMemberNext[]; scale: number } {
  const anchorX = dir.includes('w') ? groupStart.x + groupStart.width : groupStart.x;
  const anchorY = dir.includes('n') ? groupStart.y + groupStart.height : groupStart.y;
  const sx = dir.includes('e') ? 1 : -1;
  const sy = dir.includes('s') ? 1 : -1;
  const vx = sx * groupStart.width;
  const vy = sy * groupStart.height;
  const denom = vx * vx + vy * vy;
  const raw = denom === 0 ? 1 : ((pointer.x - anchorX) * vx + (pointer.y - anchorY) * vy) / denom;
  let minK = 0;
  for (const m of members) {
    minK = Math.max(
      minK,
      Math.max(
        m.start.width > 0 ? minMemberSize / m.start.width : 1,
        m.start.height > 0 ? minMemberSize / m.start.height : 1,
      ),
    );
  }
  const scale = Math.max(minK, raw);
  const groupRect: IRect = {
    x: sx > 0 ? anchorX : anchorX - groupStart.width * scale,
    y: sy > 0 ? anchorY : anchorY - groupStart.height * scale,
    width: groupStart.width * scale,
    height: groupStart.height * scale,
  };
  return {
    groupRect,
    scale,
    members: members.map((m) => ({
      id: m.id,
      next: {
        x: anchorX + (m.start.x - anchorX) * scale,
        y: anchorY + (m.start.y - anchorY) * scale,
        width: m.start.width * scale,
        height: m.start.height * scale,
      },
    })),
  };
}
