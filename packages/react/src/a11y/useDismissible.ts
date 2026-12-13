import { useEffect, useRef, type RefObject } from 'react';

export interface IUseDismissibleOptions {
  open: boolean;
  onEscape?: (e: KeyboardEvent) => void;
  onOutsideClick?: () => void;
  containerRef: RefObject<HTMLElement | null>;
  /** 外点豁免选择器（如 ProjectMenu 的 [data-spinth-project-menu]） */
  ignoreSelector?: string;
  /** 返回 false = 上层模态优先，本浮层完全放行（不 prevent/stop） */
  shouldHandleEscape?: () => boolean;
}

/** 浮层关闭协议：Escape（capture）+ 外点 pointerdown；latest-ref 防监听随宿主每渲染重挂 */
export function useDismissible(opts: IUseDismissibleOptions): void {
  const latest = useRef(opts);
  latest.current = opts;

  useEffect(() => {
    if (!opts.open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      const o = latest.current;
      if (o.shouldHandleEscape && !o.shouldHandleEscape()) return;
      e.stopPropagation();
      o.onEscape?.(e);
    };
    const onDown = (e: PointerEvent): void => {
      const o = latest.current;
      const target = e.target as Element | null;
      if (o.containerRef.current?.contains(target as Node)) return;
      if (o.ignoreSelector && target?.closest?.(o.ignoreSelector)) return;
      o.onOutsideClick?.();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [opts.open]);
}
