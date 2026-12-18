import { useEffect, type RefObject } from 'react';

const FOCUSABLE =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** 模态对话框焦点约束（docs/05-ui-and-platform/typography-and-a11y.md）：Tab / Shift+Tab 在可聚焦项首尾环绕；
 *  不依赖 offsetParent（jsdom 下为 null），按 disabled / aria-hidden / hidden 判定可见性。 */
export function useFocusTrap(containerRef: RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Tab') return;
      const container = containerRef.current;
      const items = container
        ? Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
            (el) =>
              !el.hasAttribute('disabled') &&
              !el.closest('[aria-hidden="true"]') &&
              !el.hidden &&
              !el.closest('[hidden]'),
          )
        : [];
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const current = document.activeElement as HTMLElement | null;
      const inside = current !== null && items.includes(current);
      if (e.shiftKey) {
        if (!inside || current === first) {
          e.preventDefault();
          last.focus();
        }
      } else if (!inside || current === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active, containerRef]);
}
