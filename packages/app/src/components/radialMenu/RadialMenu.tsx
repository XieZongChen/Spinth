import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { announce } from '../../a11y/announcement';
import { UI_MODAL_ATTR } from '../../a11y/uiModal';
import { spinthCommands } from '../../store/commands';
import { useSpinthStore } from '../../store/spinthStore';
import { Icon } from '../Icon';
import {
  buildRadialCategories,
  isRadialActionActive,
  resolveInitialCategoryId,
  type IRadialActionItem,
  type IRadialCategory,
  type RadialCategoryId,
} from './radialMenuData';
import {
  LOCAL_ARC_STEP_RING2,
  LOCAL_ARC_STEP_RING3,
  RADIAL_RADII,
  clampRadialCenter,
  hitTestRadialPoint,
  layoutRingSectors,
  type IRadialSectorLayout,
  type RadialRingId,
} from './radialMenuMath';
import { RADIAL_MENU_ATTR } from './useRadialMenuTrigger';

/** 外圈已展开时，指针掠过第 1 圈其他大类扇区的驻留防抖时长（防斜向穿越误切） */
export const HOVER_INTENT_MS = 90;

interface RadialMenuProps {
  openX: number;
  openY: number;
  lastCategoryId: RadialCategoryId | null;
  onRememberCategory: (id: RadialCategoryId) => void;
  onClose: () => void;
}

type HighlightTarget = {
  ring: 'ring1' | 'ring2' | 'ring3';
  sectorIndex: number;
} | null;

const SVG_RADIUS = RADIAL_RADII.ring3Outer;
const SVG_SIZE = SVG_RADIUS * 2;

function sectorFill(isHovered: boolean, isActive: boolean): string {
  if (isHovered) return 'var(--spinth-accent-soft)';
  if (isActive) return 'var(--spinth-surface-glass-hover)';
  return 'var(--spinth-surface-glass)';
}

function sectorStroke(isHovered: boolean, isActive: boolean): string {
  if (isHovered || isActive) return 'var(--spinth-accent)';
  return 'var(--spinth-border-glass)';
}

export function RadialMenu({
  openX,
  openY,
  lastCategoryId,
  onRememberCategory,
  onClose,
}: RadialMenuProps) {
  const cursorMode = useSpinthStore((s) => s.cursorMode);
  const toolOptions = useSpinthStore((s) => s.defaultToolOptions);
  const treeKind = useSpinthStore((s) => s.treeKind);

  // 唤起瞬间按第 3 圈最大外径一次性锁定圆心，切 2/3 圈时圆心不跳变
  const center = useMemo(
    () =>
      clampRadialCenter(
        openX,
        openY,
        typeof window !== 'undefined' ? window.innerWidth : 1440,
        typeof window !== 'undefined' ? window.innerHeight : 900,
      ),
    [openX, openY],
  );

  const categories = useMemo(() => buildRadialCategories(treeKind), [treeKind]);
  const [activeCatId, setActiveCatId] = useState<RadialCategoryId>(() =>
    resolveInitialCategoryId(cursorMode, lastCategoryId),
  );
  const [hovered, setHovered] = useState<HighlightTarget>(null);

  const ring1 = useMemo(
    () =>
      layoutRingSectors(categories, {
        innerRadius: RADIAL_RADII.ring1Inner,
        outerRadius: RADIAL_RADII.ring1Outer,
        centerDeg: 0,
      }),
    [categories],
  );

  const activeRing1Index = useMemo(() => {
    const idx = ring1.findIndex((s) => s.item.id === activeCatId);
    return idx >= 0 ? idx : 0;
  }, [ring1, activeCatId]);

  const activeCategory: IRadialCategory | undefined = ring1[activeRing1Index]?.item;
  const activeCatDeg = ring1[activeRing1Index]?.midDeg ?? 0;

  const ring2 = useMemo(
    () =>
      layoutRingSectors(activeCategory?.ring2 ?? [], {
        innerRadius: RADIAL_RADII.ring2Inner,
        outerRadius: RADIAL_RADII.ring2Outer,
        centerDeg: activeCatDeg,
        localStepDeg: LOCAL_ARC_STEP_RING2,
        alignNearest: true,
      }),
    [activeCategory, activeCatDeg],
  );

  const ring3 = useMemo(
    () =>
      layoutRingSectors(activeCategory?.ring3 ?? [], {
        innerRadius: RADIAL_RADII.ring3Inner,
        outerRadius: RADIAL_RADII.ring3Outer,
        centerDeg: activeCatDeg,
        localStepDeg: LOCAL_ARC_STEP_RING3,
        alignNearest: true,
      }),
    [activeCategory, activeCatDeg],
  );

  // 双模手势状态：初始左键按下为 dragPending；若未离开中心死区即松开则转为点击展开态
  const dragPendingRef = useRef(true);
  const movedOutOfCenterRef = useRef(false);
  const prevRingRef = useRef<RadialRingId>('center');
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

  const activateAction = useCallback(
    (action: IRadialActionItem, catId: RadialCategoryId) => {
      clearIntentTimer();
      onRememberCategory(catId);
      if (action.optionKey && action.optionId) {
        spinthCommands.setDefaultToolOption(action.mode, action.optionKey, action.optionId);
      }
      spinthCommands.setCursorMode(action.mode);
      announce(`已切换为${action.label}`);
      onClose();
    },
    [clearIntentTimer, onRememberCategory, onClose],
  );

  // 最新布局引用供 window 指针监听读取，避免切大类时反复卸装全局监听
  const latestRef = useRef({
    ring1,
    ring2,
    ring3,
    activeCatId,
    activateAction,
  });
  latestRef.current = { ring1, ring2, ring3, activeCatId, activateAction };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent): void => {
      const { ring1: r1, ring2: r2, ring3: r3, activeCatId: curCat } = latestRef.current;
      const hit = hitTestRadialPoint(e.clientX - center.x, e.clientY - center.y, {
        ring1: r1,
        ring2: r2,
        ring3: r3,
      });

      if (dragPendingRef.current && hit.ring !== 'center') {
        movedOutOfCenterRef.current = true;
      }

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
          if (prevRingRef.current === 'center') {
            clearIntentTimer();
            setActiveCatId(targetCat.id);
          } else if (intentCatRef.current !== targetCat.id) {
            clearIntentTimer();
            intentCatRef.current = targetCat.id;
            intentTimerRef.current = setTimeout(() => {
              intentTimerRef.current = null;
              intentCatRef.current = null;
              setActiveCatId(targetCat.id);
            }, HOVER_INTENT_MS);
          }
        } else {
          clearIntentTimer();
        }
      } else {
        clearIntentTimer();
      }

      prevRingRef.current = hit.ring;
    };

    const onPointerUp = (e: PointerEvent): void => {
      if (!dragPendingRef.current) return;
      dragPendingRef.current = false;
      if (!movedOutOfCenterRef.current) {
        // 原地松开左键 → 保持点击展开态，供后续自由移动点击扇区
        return;
      }
      const {
        ring1: r1,
        ring2: r2,
        ring3: r3,
        activeCatId: curCat,
        activateAction: run,
      } = latestRef.current;
      const hit = hitTestRadialPoint(e.clientX - center.x, e.clientY - center.y, {
        ring1: r1,
        ring2: r2,
        ring3: r3,
      });
      if (hit.ring === 'ring1' && hit.sectorIndex >= 0) {
        const cat = r1[hit.sectorIndex]?.item;
        if (cat) {
          run(cat.defaultAction, cat.id);
          return;
        }
      } else if (hit.ring === 'ring2' && hit.sectorIndex >= 0) {
        const item = r2[hit.sectorIndex]?.item;
        if (item) {
          run(item, curCat);
          return;
        }
      } else if (hit.ring === 'ring3' && hit.sectorIndex >= 0) {
        const item = r3[hit.sectorIndex]?.item;
        if (item) {
          run(item, curCat);
          return;
        }
      }
      onClose();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp, true);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp, true);
    };
  }, [center.x, center.y, clearIntentTimer, onClose]);

  // 键盘无障碍导航：Esc 关闭、左右切扇区、上下/Tab 切圈、Enter/Space 激活
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        setHovered((prev) => {
          const ring = prev?.ring ?? 'ring1';
          const list = ring === 'ring1' ? ring1 : ring === 'ring2' ? ring2 : ring3;
          if (list.length === 0) return prev;
          const curIdx = prev ? prev.sectorIndex : ring === 'ring1' ? activeRing1Index : 0;
          const nextIdx = (curIdx + delta + list.length) % list.length;
          if (ring === 'ring1') {
            const nextCat = ring1[nextIdx]?.item;
            if (nextCat) setActiveCatId(nextCat.id);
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
          ring3.length > 0 ? ['ring1', 'ring2', 'ring3'] : ['ring1', 'ring2'];
        setHovered((prev) => {
          const curPos = prev ? order.indexOf(prev.ring) : 0;
          const nextPos = Math.min(Math.max(curPos + (outward ? 1 : -1), 0), order.length - 1);
          const nextRing = order[nextPos] ?? 'ring1';
          return { ring: nextRing, sectorIndex: nextRing === 'ring1' ? activeRing1Index : 0 };
        });
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        const cur = hovered ?? { ring: 'ring1' as const, sectorIndex: activeRing1Index };
        if (cur.ring === 'ring1') {
          const cat = ring1[cur.sectorIndex]?.item;
          if (cat) activateAction(cat.defaultAction, cat.id);
        } else if (cur.ring === 'ring2') {
          const item = ring2[cur.sectorIndex]?.item;
          if (item) activateAction(item, activeCatId);
        } else {
          const item = ring3[cur.sectorIndex]?.item;
          if (item) activateAction(item, activeCatId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [ring1, ring2, ring3, activeRing1Index, activeCatId, hovered, activateAction, onClose]);

  // 底部/顶部浮动名称胶囊文案推导
  const captionInfo = useMemo(() => {
    if (hovered?.ring === 'ring2') {
      const item = ring2[hovered.sectorIndex]?.item;
      if (item) {
        return {
          title: `${activeCategory?.label ?? ''} · ${item.label}`,
          hint: item.usageHint,
        };
      }
    }
    if (hovered?.ring === 'ring3') {
      const item = ring3[hovered.sectorIndex]?.item;
      if (item) {
        return {
          title: `${activeCategory?.label ?? ''} · ${item.label}`,
          hint: item.usageHint,
        };
      }
    }
    if (hovered?.ring === 'ring1') {
      const cat = ring1[hovered.sectorIndex]?.item;
      if (cat) {
        return { title: `${cat.label}（点击激活默认）`, hint: undefined };
      }
    }
    return {
      title: activeCategory ? `${activeCategory.label} · 移动选择组件` : '选择组件',
      hint: undefined,
    };
  }, [hovered, ring1, ring2, ring3, activeCategory]);

  const renderActionSectors = (
    ringId: 'ring2' | 'ring3',
    sectors: readonly IRadialSectorLayout<IRadialActionItem>[],
  ) =>
    sectors.map((sector, idx) => {
      const isHov = hovered?.ring === ringId && hovered.sectorIndex === idx;
      const isAct = isRadialActionActive(sector.item, cursorMode, toolOptions);
      return (
        <g
          key={sector.item.id}
          data-radial-ring={ringId}
          data-radial-item={sector.item.id}
          className="cursor-pointer"
          onClick={(e) => {
            e.stopPropagation();
            activateAction(sector.item, activeCatId);
          }}
        >
          <path
            d={sector.pathD}
            fill={sectorFill(isHov, isAct)}
            stroke={sectorStroke(isHov, isAct)}
            strokeWidth={isHov || isAct ? 1.5 : 1}
          />
        </g>
      );
    });

  const renderActionAnchors = (
    ringId: 'ring2' | 'ring3',
    sectors: readonly IRadialSectorLayout<IRadialActionItem>[],
  ) =>
    sectors.map((sector, idx) => {
      const isHov = hovered?.ring === ringId && hovered.sectorIndex === idx;
      const isAct = isRadialActionActive(sector.item, cursorMode, toolOptions);
      return (
        <button
          key={sector.item.id}
          type="button"
          aria-label={sector.item.label}
          data-radial-btn={sector.item.id}
          tabIndex={-1}
          onClick={(e) => {
            e.stopPropagation();
            activateAction(sector.item, activeCatId);
          }}
          style={{
            left: `${SVG_RADIUS + sector.anchorX}px`,
            top: `${SVG_RADIUS + sector.anchorY}px`,
          }}
          className={`pointer-events-auto absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full transition-colors ${
            isHov || isAct ? 'text-accent-ink' : 'text-ink-2'
          }`}
        >
          {sector.item.icon ? (
            <Icon name={sector.item.icon} size={17} strokeWidth={2} />
          ) : (
            <span className="font-ui text-3xs font-bold leading-none">
              {sector.item.text ?? sector.item.label.slice(0, 2)}
            </span>
          )}
        </button>
      );
    });

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="组件轮盘菜单"
      {...{ [RADIAL_MENU_ATTR]: '', [UI_MODAL_ATTR]: '' }}
      className="fixed inset-0 z-40 select-none"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div
        className="pop-fade-in pointer-events-none absolute"
        style={{
          left: `${center.x - SVG_RADIUS}px`,
          top: `${center.y - SVG_RADIUS}px`,
          width: `${SVG_SIZE}px`,
          height: `${SVG_SIZE}px`,
        }}
      >
        <svg
          width={SVG_SIZE}
          height={SVG_SIZE}
          viewBox={`${-SVG_RADIUS} ${-SVG_RADIUS} ${SVG_SIZE} ${SVG_SIZE}`}
          className="pointer-events-auto drop-shadow-[0_10px_28px_rgba(15,23,42,0.18)]"
          style={{ backdropFilter: 'none' }}
        >
          {/* 第 1 圈：8 大类 */}
          {ring1.map((sector, idx) => {
            const isHov = hovered?.ring === 'ring1' && hovered.sectorIndex === idx;
            const isAct = sector.item.id === activeCatId;
            return (
              <g
                key={sector.item.id}
                data-radial-ring="ring1"
                data-radial-category={sector.item.id}
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  clearIntentTimer();
                  activateAction(sector.item.defaultAction, sector.item.id);
                }}
              >
                <path
                  d={sector.pathD}
                  fill={sectorFill(isHov, isAct)}
                  stroke={sectorStroke(isHov, isAct)}
                  strokeWidth={isHov || isAct ? 1.5 : 1}
                />
              </g>
            );
          })}

          {/* 第 2 圈：当前大类子项 */}
          {renderActionSectors('ring2', ring2)}

          {/* 第 3 圈：仅超过 10 项的大类按需渲染 */}
          {ring3.length > 0 && renderActionSectors('ring3', ring3)}
        </svg>

        {/* 第 1 圈图标与按钮层 */}
        {ring1.map((sector, idx) => {
          const isHov = hovered?.ring === 'ring1' && hovered.sectorIndex === idx;
          const isAct = sector.item.id === activeCatId;
          return (
            <button
              key={sector.item.id}
              type="button"
              aria-label={sector.item.label}
              aria-pressed={isAct}
              data-radial-cat-btn={sector.item.id}
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                clearIntentTimer();
                activateAction(sector.item.defaultAction, sector.item.id);
              }}
              style={{
                left: `${SVG_RADIUS + sector.anchorX}px`,
                top: `${SVG_RADIUS + sector.anchorY}px`,
              }}
              className={`pointer-events-auto absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full transition-colors ${
                isHov || isAct ? 'text-accent-ink' : 'text-ink-2'
              }`}
            >
              <Icon name={sector.item.icon} size={17} strokeWidth={2} />
            </button>
          );
        })}

        {/* 第 2 / 3 圈图标与按钮层 */}
        {renderActionAnchors('ring2', ring2)}
        {ring3.length > 0 && renderActionAnchors('ring3', ring3)}

        {/* 中心死区关闭按钮 */}
        <button
          type="button"
          aria-label="关闭组件轮盘"
          data-radial-center=""
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          style={{
            left: `${SVG_RADIUS}px`,
            top: `${SVG_RADIUS}px`,
            width: `${RADIAL_RADII.center * 2 - 4}px`,
            height: `${RADIAL_RADII.center * 2 - 4}px`,
          }}
          className="spinth-glass pointer-events-auto absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border text-ink-2 transition-colors hover:bg-surface-glass-hover hover:text-ink"
        >
          <Icon name="close" size={14} strokeWidth={2} />
        </button>

        {/* 浮动名称与受限图元用法胶囊（rem 字号，不塞入扇区内部防 200% 放大裁切） */}
        <div
          data-radial-caption=""
          className={`spinth-glass pointer-events-none absolute left-1/2 flex w-max max-w-[18rem] -translate-x-1/2 flex-col items-center rounded-2xl border px-3 py-1 text-center ${
            center.captionPlacement === 'top' ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
        >
          <span className="text-xs font-semibold text-ink">{captionInfo.title}</span>
          {captionInfo.hint && (
            <span className="mt-0.5 text-2xs text-ink-2">{captionInfo.hint}</span>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
