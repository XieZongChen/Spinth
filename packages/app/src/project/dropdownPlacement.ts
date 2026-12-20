import type { CSSProperties } from 'react';

/** 顶栏下拉定位：按钮下方、视口内钳制；maxHeightPad 给底部留白/虚拟键盘 */
export function computeDropdownStyle(
  rect: DOMRect,
  opts: { align: 'left' | 'right'; maxHeightPad?: number; maxWidth?: number },
): CSSProperties {
  const top = rect.bottom + 6;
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
