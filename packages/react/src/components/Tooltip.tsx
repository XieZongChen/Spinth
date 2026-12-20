import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * 通用悬停提示（docs/05-ui-and-platform/ui-layer.md，参考视频规格）：深底白字圆角气泡。
 * - portal 挂 body + fixed：不被工具坞 overflow 裁剪、不撑出内部滚动条；
 * - 上方优先，顶部空间不足自动翻转下方，并做视口横纵夹取；
 * - hover ~400ms 延迟、移开/失焦立即消失；show 期间 scroll/resize 立即隐藏；
 * - 纯算术 + useLayoutEffect，不引 floating-ui。
 */

const SHOW_DELAY_MS = 400;
const GAP = 8;
const EDGE = 8;

interface TipPos {
  top: number;
  left: number;
  arrowLeft: number;
  actual: 'top' | 'bottom';
}

export function Tooltip({
  label,
  shortcut,
  placement = 'top',
  disabled = false,
  children,
}: {
  label: string;
  /** 可选快捷键键帽（纯视觉辅助，不参与可访问名） */
  shortcut?: string;
  placement?: 'top' | 'bottom';
  /** true 时不出现在悬停/聚焦（受控抑制） */
  disabled?: boolean;
  children?: ReactNode;
}) {
  const [show, setShow] = useState(false);
  const [pos, setPos] = useState<TipPos | null>(null);
  const timer = useRef(0);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (!show) return;
    const hide = (): void => {
      setShow(false);
      setPos(null);
    };
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [show]);

  useLayoutEffect(() => {
    if (!show) {
      setPos(null);
      return;
    }
    const trigger = triggerRef.current;
    const tip = tipRef.current;
    if (!trigger || !tip) return;
    const rect = trigger.getBoundingClientRect();
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    const above = rect.top - th - GAP;
    const actual: 'top' | 'bottom' = placement === 'bottom' || above < EDGE ? 'bottom' : 'top';
    const rawTop = actual === 'top' ? above : rect.bottom + GAP;
    const top = Math.min(Math.max(EDGE, rawTop), Math.max(EDGE, window.innerHeight - th - EDGE));
    const cx = rect.left + rect.width / 2;
    const left = Math.min(
      Math.max(EDGE, cx - tw / 2),
      Math.max(EDGE, window.innerWidth - tw - EDGE),
    );
    const arrowLeft = Math.min(Math.max(EDGE, cx - left), Math.max(EDGE, tw - EDGE));
    setPos({ top, left, arrowLeft, actual });
  }, [show, label, shortcut, placement]);

  const enter = (): void => {
    if (disabled) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setShow(true), SHOW_DELAY_MS);
  };
  const leave = (): void => {
    window.clearTimeout(timer.current);
    setShow(false);
    setPos(null);
  };

  return (
    <>
      <span
        ref={triggerRef}
        className="inline-flex min-w-0 max-w-full"
        onMouseEnter={enter}
        onMouseLeave={leave}
        onFocus={enter}
        onBlur={leave}
      >
        {children}
      </span>
      {show &&
        !disabled &&
        createPortal(
          <span
            ref={tipRef}
            role="tooltip"
            data-spinth-tooltip=""
            className="pop-fade-in pointer-events-none fixed z-[60] flex w-max max-w-[calc(100vw-1rem)] items-center gap-1.5 rounded-md bg-ink px-2 py-1.5 text-2xs font-medium leading-none text-surface shadow-dock"
            style={{
              top: pos?.top ?? 8,
              left: pos?.left ?? -9999,
              visibility: pos ? 'visible' : 'hidden',
            }}
          >
            <span className="inline-flex items-center">{label}</span>
            {shortcut && (
              <kbd className="inline-flex items-center rounded border border-surface/25 bg-surface/15 px-1 py-0.5 font-ui text-3xs font-bold leading-none text-surface/90">
                {shortcut}
              </kbd>
            )}
            {pos && (
              <span
                aria-hidden
                className={`absolute -translate-x-1/2 border-4 border-transparent ${
                  pos.actual === 'top' ? 'top-full border-t-ink' : 'bottom-full border-b-ink'
                }`}
                style={{ left: pos.arrowLeft }}
              />
            )}
          </span>,
          document.body,
        )}
    </>
  );
}
