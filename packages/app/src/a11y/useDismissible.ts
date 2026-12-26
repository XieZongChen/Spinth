import { useEffect, useRef, type RefObject } from 'react';

export interface IUseDismissibleOptions {
  open: boolean;
  onEscape?: (e: KeyboardEvent) => void;
  onOutsideClick?: () => void;
  /** 外点判定容器；只有传 onOutsideClick 时才需要 */
  containerRef?: RefObject<HTMLElement | null>;
  /** 外点豁免选择器（如 ProjectMenu 的 [data-spinth-project-menu]） */
  ignoreSelector?: string;
  /** 返回 false = 上层模态优先，本浮层完全放行（不 prevent/stop） */
  shouldHandleEscape?: () => boolean;
}

/** 浮层关闭协议：Escape（capture）与外点 pointerdown 按回调存在性分别注册；
 *  latest-ref 防监听随宿主每渲染重挂 */
export function useDismissible(opts: IUseDismissibleOptions): void {
  const latest = useRef(opts);
  latest.current = opts;
  const hasEscape = Boolean(opts.onEscape);
  const hasOutside = Boolean(opts.onOutsideClick);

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
      if (o.containerRef?.current?.contains(target as Node)) return;
      if (o.ignoreSelector && target?.closest?.(o.ignoreSelector)) return;
      o.onOutsideClick?.();
    };
    if (hasEscape) window.addEventListener('keydown', onKey, true);
    // 捕获相外点关闭：点击 stopPropagation 的兄弟浮层（如 ActionBar/ContextMenu）时仍自动收起当前下拉面板
    if (hasOutside) window.addEventListener('pointerdown', onDown, true);
    return () => {
      if (hasEscape) window.removeEventListener('keydown', onKey, true);
      if (hasOutside) window.removeEventListener('pointerdown', onDown, true);
    };
  }, [opts.open, hasEscape, hasOutside]);
}
