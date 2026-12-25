import { useCallback, useEffect, useRef, useState } from 'react';
import { isEditableTarget } from '@spinth/core';
import { isHostUiModalOpen } from '../../a11y/uiModal';
import { useSpinthStore } from '../../store/spinthStore';

/** 轮盘根节点 DOM 标记：ToolGhost 避让与画布捕获闸门共用 */
export const RADIAL_MENU_ATTR = 'data-spinth-radial-menu';

/** 轮盘单次打开会话的原始指针坐标与指针 ID */
export interface IRadialMenuSession {
  x: number;
  y: number;
  pointerId: number;
}

const NON_CANVAS_SEL =
  '[contenteditable], input, textarea, select, [data-spinth-ui], [data-spinth-ui-modal], [data-spinth-radial-menu]';

function isCanvasPointerTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (!target.closest('#stage-container')) return false;
  return !target.closest(NON_CANVAS_SEL);
}

function canTriggerRadial(target: EventTarget | null): boolean {
  const s = useSpinthStore.getState();
  if (!s.editable || s.editBlocked) return false;
  if (s.richFormatState !== null || s.contextMenu.show) return false;
  if (isEditableTarget(target) || isEditableTarget(document.activeElement)) return false;
  if (isHostUiModalOpen()) return false;
  return true;
}

/**
 * 轮盘触发门控 Hook：
 * - 按住 W（KeyW，无修饰键）并在画布左键按下时，在 window 捕获相阻断事件落入 PIXI stage，打开轮盘；
 * - 切窗/失焦/页面隐藏/只读降级时强制复位按键态与会话，杜绝卡键。
 */
export function useRadialMenuTrigger(): {
  session: IRadialMenuSession | null;
  close: () => void;
} {
  const [session, setSession] = useState<IRadialMenuSession | null>(null);
  const editable = useSpinthStore((s) => s.editable);
  const editBlocked = useSpinthStore((s) => s.editBlocked);

  const wHeldRef = useRef(false);
  const canvasPointerActiveRef = useRef(false);
  const sessionRef = useRef<IRadialMenuSession | null>(null);
  sessionRef.current = session;

  const close = useCallback(() => {
    setSession(null);
  }, []);

  useEffect(() => {
    if (!editable || editBlocked) {
      wHeldRef.current = false;
      canvasPointerActiveRef.current = false;
      setSession(null);
    }
  }, [editable, editBlocked]);

  useEffect(() => {
    const resetAll = (): void => {
      wHeldRef.current = false;
      canvasPointerActiveRef.current = false;
      setSession(null);
    };

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.code !== 'KeyW' || e.repeat) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!canTriggerRadial(e.target)) return;
      wHeldRef.current = true;
    };

    const onKeyUp = (e: KeyboardEvent): void => {
      if (e.code === 'KeyW') {
        wHeldRef.current = false;
      }
    };

    const onPointerDownCapture = (e: PointerEvent): void => {
      // 轮盘已打开时交由轮盘内部交互处理，不重复开启新会话
      if (sessionRef.current !== null) return;
      if (
        wHeldRef.current &&
        e.button === 0 &&
        (e.buttons === 0 || e.buttons === 1) &&
        !canvasPointerActiveRef.current &&
        canTriggerRadial(e.target) &&
        isCanvasPointerTarget(e.target)
      ) {
        e.preventDefault();
        e.stopPropagation();
        setSession({ x: e.clientX, y: e.clientY, pointerId: e.pointerId });
        return;
      }
      if (e.button === 0 && isCanvasPointerTarget(e.target)) {
        canvasPointerActiveRef.current = true;
      }
    };

    const onPointerEnd = (): void => {
      canvasPointerActiveRef.current = false;
    };

    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden') resetAll();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerdown', onPointerDownCapture, true);
    window.addEventListener('pointerup', onPointerEnd, true);
    window.addEventListener('pointercancel', onPointerEnd, true);
    window.addEventListener('blur', resetAll);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerdown', onPointerDownCapture, true);
      window.removeEventListener('pointerup', onPointerEnd, true);
      window.removeEventListener('pointercancel', onPointerEnd, true);
      window.removeEventListener('blur', resetAll);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return { session, close };
}
