/**
 * 右键菜单定位几何（docs/05-ui-and-platform/typography-and-a11y.md）——纯函数：
 * 尺寸由调用方给：挂载后实测优先，未测到（首帧 / jsdom 无布局）用 estimateMenuSize。
 * 面板宽与行高是 rem，随根字号缩放且文本可能折行，估算常量只做首帧兜底。
 */

/** 估算：根字号 16px 下的面板宽（w-[13.5rem]） */
const MENU_W_EST = 216;
/** 估算：菜单项最小高（min-h-[2.125rem]） */
const ITEM_H_EST = 34;
/** 估算：列表相邻节点间距（gap-0.5） */
const ITEM_GAP_EST = 2;
/** 估算：分隔线占高（my-1 + 1px） */
const DIVIDER_H_EST = 9;
/** 估算：上下内边距 p-1.5 共 12 + 上下边框各 1 */
const CHROME_Y_EST = 12 + 2;
/** 面板与视口的留白 */
const EDGE_PAD = 8;

export interface IMenuGeometry {
  /** 右键点（视口坐标） */
  anchor: { x: number; y: number };
  /** 面板尺寸：优先实测，未测到用估算 */
  size: { width: number; height: number };
  viewport: { width: number; height: number };
}

export interface IMenuPlacement {
  left: number;
  top: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

/** 越过右/下缘先翻转到锚点左/上侧，再夹进「8px 留白」可视矩形；面板比可视区大时
 *  贴左/上限，超出部分由面板自身 max-h + 滚动兜底。 */
export function placeMenu(g: IMenuGeometry): IMenuPlacement {
  const { anchor, size, viewport } = g;
  const flipX = anchor.x + size.width > viewport.width;
  const flipY = anchor.y + size.height > viewport.height;
  const minX = EDGE_PAD;
  const maxX = Math.max(minX, viewport.width - EDGE_PAD - size.width);
  const minY = EDGE_PAD;
  const maxY = Math.max(minY, viewport.height - EDGE_PAD - size.height);
  return {
    left: clamp(flipX ? anchor.x - size.width : anchor.x, minX, maxX),
    top: clamp(flipY ? anchor.y - size.height : anchor.y, minY, maxY),
  };
}

/** 未测量时的估算（根字号 16px 下逐像素等于实测）：
 *  宽 216；高 = Σ菜单项 34 + Σ分隔 9 + Σ相邻行距 2 + 内边距 12 + 边框 2 */
export function estimateMenuSize(
  itemCount: number,
  dividerCount: number,
): { width: number; height: number } {
  const gapCount = Math.max(0, itemCount + dividerCount - 1);
  return {
    width: MENU_W_EST,
    height:
      itemCount * ITEM_H_EST +
      dividerCount * DIVIDER_H_EST +
      gapCount * ITEM_GAP_EST +
      CHROME_Y_EST,
  };
}
