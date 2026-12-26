import { useCallback, useEffect, useRef, useState } from 'react';
import type { IRadialActionItem, IRadialCategory, RadialCategoryId } from './radialMenuData';
import {
  hitTestRadialPoint,
  type IRadialCenter,
  type IRadialSectorLayout,
  type RadialRingId,
} from './radialMenuMath';

/** 外圈已展开时，指针掠过第 1 圈其他大类扇区的驻留防抖时长（防斜向穿越误切） */
export const HOVER_INTENT_MS = 90;
/** 指针在相邻第 1 圈扇区内明显向外圈移动的帧间半径增量阈值（px） */
const OUTWARD_RADIAL_DELTA_PX = 1.2;

export type RadialHighlightTarget = {
  ring: 'ring1' | 'ring2' | 'ring3';
  sectorIndex: number;
} | null;

export interface UseRadialMenuInteractionInput {
  openX: number;
  openY: number;
  center: IRadialCenter;
  ring1: readonly IRadialSectorLayout<IRadialCategory>[];
  ring2: readonly IRadialSectorLayout<IRadialActionItem>[];
  ring3: readonly IRadialSectorLayout<IRadialActionItem>[];
  activeCatId: RadialCategoryId;
  activeRing1Index: number;
  setActiveCatId: (id: RadialCategoryId) => void;
  activateAction: (action: IRadialActionItem, catId: RadialCategoryId) => void;
  onClose: () => void;
}

/**
 * 轮盘内部交互状态机：
 * - 极坐标指针悬停高亮 + 90ms 内圈跨类 Hover Intent（从中心死区首次跨入 0ms 即切）；
 * - 键盘无障碍导航（W / Esc 关闭、左右切扇区、上下/Tab 切圈、Enter/Space 激活）。
 */
export function useRadialMenuInteraction({
  openX,
  openY,
  center,
  ring1,
  ring2,
  ring3,
  activeCatId,
  activeRing1Index,
  setActiveCatId,
  activateAction,
  onClose,
}: UseRadialMenuInteractionInput): {
  hovered: RadialHighlightTarget;
  clearIntentTimer: () => void;
} {
  // 按唤起瞬间的真实相对坐标初始化初始高亮与 prevRing，兼容屏幕边缘夹取偏移
  const initialHit = hitTestRadialPoint(openX - center.x, openY - center.y, {
    ring1,
    ring2,
    ring3,
  });

  const [hovered, setHovered] = useState<RadialHighlightTarget>(() =>
    (initialHit.ring === 'ring1' || initialHit.ring === 'ring2' || initialHit.ring === 'ring3') &&
    initialHit.sectorIndex >= 0
      ? { ring: initialHit.ring, sectorIndex: initialHit.sectorIndex }
      : null,
  );

  const prevRingRef = useRef<RadialRingId>(initialHit.ring);
  const prevDistanceRef = useRef<number>(initialHit.distance);
  const intentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intentCatRef = useRef<RadialCategoryId | null>(null);

  const clearIntentTimer = useCallback(() => {
    if (intentTimerRef.current !== null) {
      clearTimeout(intentTimerRef.current);
      intentTimerRef.current = null;
    }
    intentCatRef.current = null;
  }, []);

  useEffect(() => () => clearIntentTimer(), [clearIntentTimer]);

  const latestRef = useRef({
    ring1,
    ring2,
    ring3,
    activeCatId,
    activeRing1Index,
    hovered,
    activateAction,
    setActiveCatId,
  });
  latestRef.current = {
    ring1,
    ring2,
    ring3,
    activeCatId,
    activeRing1Index,
    hovered,
    activateAction,
    setActiveCatId,
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent): void => {
      const {
        ring1: r1,
        ring2: r2,
        ring3: r3,
        activeCatId: curCat,
        setActiveCatId: switchCat,
      } = latestRef.current;
      const hit = hitTestRadialPoint(e.clientX - center.x, e.clientY - center.y, {
        ring1: r1,
        ring2: r2,
        ring3: r3,
      });

      if (
        (hit.ring === 'ring1' || hit.ring === 'ring2' || hit.ring === 'ring3') &&
        hit.sectorIndex >= 0
      ) {
        setHovered({ ring: hit.ring, sectorIndex: hit.sectorIndex });
      } else {
        setHovered(null);
      }

      if (hit.ring === 'ring1' && hit.sectorIndex >= 0) {
        const targetCat = r1[hit.sectorIndex]?.item;
        if (targetCat && targetCat.id !== curCat) {
          const movingOutward = hit.distance - prevDistanceRef.current > OUTWARD_RADIAL_DELTA_PX;
          if (prevRingRef.current === 'center') {
            clearIntentTimer();
            switchCat(targetCat.id);
          } else if (movingOutward || intentCatRef.current !== targetCat.id) {
            // 向外圈推进（如触控板慢速斜穿第 1 圈奔向外圈子项）时顺延计时，仅停顿/切向驻留满 90ms 才换类
            clearIntentTimer();
            intentCatRef.current = targetCat.id;
            intentTimerRef.current = setTimeout(() => {
              intentTimerRef.current = null;
              intentCatRef.current = null;
              latestRef.current.setActiveCatId(targetCat.id);
            }, HOVER_INTENT_MS);
          }
        } else {
          clearIntentTimer();
        }
      } else {
        clearIntentTimer();
      }

      prevRingRef.current = hit.ring;
      prevDistanceRef.current = hit.distance;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [center.x, center.y, clearIntentTimer]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      // 轮盘打开期间再次单按 W 作为开关直接收起
      if (e.code === 'KeyW' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      const {
        ring1: r1,
        ring2: r2,
        ring3: r3,
        activeRing1Index: curR1,
        activeCatId: curCat,
        hovered: curHovered,
        activateAction: run,
        setActiveCatId: switchCat,
      } = latestRef.current;

      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        setHovered((prev) => {
          const ring = prev?.ring ?? 'ring1';
          const list = ring === 'ring1' ? r1 : ring === 'ring2' ? r2 : r3;
          if (list.length === 0) return prev;
          const curIdx = prev ? prev.sectorIndex : ring === 'ring1' ? curR1 : 0;
          const nextIdx = (curIdx + delta + list.length) % list.length;
          if (ring === 'ring1') {
            const nextCat = r1[nextIdx]?.item;
            if (nextCat) switchCat(nextCat.id);
          }
          return { ring, sectorIndex: nextIdx };
        });
        return;
      }

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        const outward = e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey);
        const order: Array<'ring1' | 'ring2' | 'ring3'> =
          r3.length > 0 ? ['ring1', 'ring2', 'ring3'] : ['ring1', 'ring2'];
        setHovered((prev) => {
          const curPos = prev ? order.indexOf(prev.ring) : 0;
          const nextPos = Math.min(Math.max(curPos + (outward ? 1 : -1), 0), order.length - 1);
          const nextRing = order[nextPos] ?? 'ring1';
          return { ring: nextRing, sectorIndex: nextRing === 'ring1' ? curR1 : 0 };
        });
        return;
      }

      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        const cur = curHovered ?? { ring: 'ring1' as const, sectorIndex: curR1 };
        if (cur.ring === 'ring1') {
          const cat = r1[cur.sectorIndex]?.item;
          if (cat) run(cat.defaultAction, cat.id);
        } else if (cur.ring === 'ring2') {
          const item = r2[cur.sectorIndex]?.item;
          if (item) run(item, curCat);
        } else {
          const item = r3[cur.sectorIndex]?.item;
          if (item) run(item, curCat);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  return { hovered, clearIntentTimer };
}
