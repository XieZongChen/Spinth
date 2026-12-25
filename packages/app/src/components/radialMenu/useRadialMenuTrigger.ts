import { useCallback, useEffect, useRef, useState } from 'react';
import { isEditableTarget } from '@spinth/core';
import { isHostUiModalOpen } from '../../a11y/uiModal';
import { useSpinthStore } from '../../store/spinthStore';

/** 轮盘根节点 DOM 标记：ToolGhost 避让共用 */
export const RADIAL_MENU_ATTR = 'data-spinth-radial-menu';

/** 轮盘单次打开会话的指针唤起坐标 */
export interface IRadialMenuSession {
  x: number;
  y: number;
}

function canOpenRadial(target: EventTarget | null): boolean {
  const s = useSpinthStore.getState();
  if (!s.editable || s.editBlocked) return false;
  if (s.richFormatState !== null || s.contextMenu.show) return false;
  if (isEditableTarget(target) || isEditableTarget(document.activeElement)) return false;
  if (isHostUiModalOpen()) return false;
  return true;
}

function fallbackCenter(): IRadialMenuSession {
  const stage = typeof document !== 'undefined' ? document.getElementById('stage-container') : null;
  const rect = stage?.getBoundingClientRect();
  if (rect && rect.width > 0 && rect.height > 0) {
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }
  return {
    x: typeof window !== 'undefined' ? window.innerWidth / 2 : 720,
    y: typeof window !== 'undefined' ? window.innerHeight / 2 : 450,
  };
}

/**
 * 轮盘单键 W 触发门控 Hook：
 * - 被动缓存最新指针坐标（无指针记录时回退画布中心）；
 * - 画布无在途鼠标按压且通过编辑/模态/只读闸门时，单按 W 原地唤起轮盘，再按 W 关闭；
 * - 切窗/页面隐藏/只读降级时强制复位在途按压态并收起轮盘。
 */
export function useRadialMenuTrigger(): {
  session: IRadialMenuSession | null;
  close: () => void;
} {
  const [session, setSession] = useState<IRadialMenuSession | null>(null);
  const editable = useSpinthStore((s) => s.editable);
  const editBlocked = useSpinthStore((s) => s.editBlocked);

  const lastPointerRef = useRef<IRadialMenuSession | null>(null);
  const pointerButtonsRef = useRef(0);
  const sessionRef = useRef<IRadialMenuSession | null>(null);
  sessionRef.current = session;

  const close = useCallback(() => {
    setSession(null);
  }, []);

  useEffect(() => {
    if (!editable || editBlocked) {
      pointerButtonsRef.current = 0;
      setSession(null);
    }
  }, [editable, editBlocked]);

  useEffect(() => {
    const resetAll = (): void => {
      pointerButtonsRef.current = 0;
      setSession(null);
    };

    const onPointerMove = (e: PointerEvent): void => {
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      pointerButtonsRef.current = e.buttons;
    };

    const onPointerDown = (e: PointerEvent): void => {
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      // jsdom 中未显式传 buttons 时为 0，用位掩码回退记录按压态以拦截在途拖拽
      pointerButtonsRef.current = e.buttons || 1 << e.button;
    };

    const onPointerEnd = (e: PointerEvent): void => {
      pointerButtonsRef.current = e.buttons;
    };

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.code !== 'KeyW' || e.repeat) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (sessionRef.current !== null) {
        // 已打开状态下由本处或轮盘内部统一收起，避免落入其他监听
        e.preventDefault();
        setSession(null);
        return;
      }
      // 画布正在拖拽/框选/绘制期间不抢断在途指针手势
      if (pointerButtonsRef.current !== 0) return;
      if (!canOpenRadial(e.target)) return;
      e.preventDefault();
      const pos = lastPointerRef.current ?? fallbackCenter();
      setSession({ x: pos.x, y: pos.y });
    };

    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden') resetAll();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
    window.addEventListener('pointerup', onPointerEnd, { capture: true, passive: true });
    window.addEventListener('pointercancel', resetAll, { capture: true, passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', resetAll);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointerup', onPointerEnd, true);
      window.removeEventListener('pointercancel', resetAll, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', resetAll);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return { session, close };
}
