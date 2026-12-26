import type { CSSProperties } from 'react';
import { FLYOUT_GAP } from './menuStyles';

/** 顶栏下拉定位：以父悬浮岛外框底边（缺省按钮底边）下移 FLYOUT_GAP、视口内 8px 钳制；maxHeightPad 给底部留白/虚拟键盘 */
export function computeDropdownStyle(
  rect: DOMRect,
  opts: {
    align: 'left' | 'right';
    anchorBottom?: number;
    maxHeightPad?: number;
    maxWidth?: number;
  },
): CSSProperties {
  const top = (opts.anchorBottom ?? rect.bottom) + FLYOUT_GAP;
  const vw = window.innerWidth;
  const width = Math.min(opts.maxWidth ?? 320, vw - 16);
  const style: CSSProperties = {
    position: 'fixed',
    top,
    width: `${width}px`,
    maxHeight: `calc(100dvh - ${Math.round(top) + (opts.maxHeightPad ?? 8)}px)`,
    overflowY: 'auto',
  };
  if (opts.align === 'left') {
    style.left = Math.max(8, Math.min(rect.left, vw - width - 8));
  } else {
    const desiredRight = vw - rect.right;
    style.right = Math.max(8, Math.min(desiredRight, vw - 8 - width));
  }
  return style;
}
