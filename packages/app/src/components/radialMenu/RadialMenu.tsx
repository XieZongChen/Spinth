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
} from './radialMenuMath';
import { useRadialMenuInteraction } from './useRadialMenuInteraction';
import { RADIAL_MENU_ATTR } from './useRadialMenuTrigger';

export { HOVER_INTENT_MS } from './useRadialMenuInteraction';

interface RadialMenuProps {
  openX: number;
  openY: number;
  lastCategoryId: RadialCategoryId | null;
  onRememberCategory: (id: RadialCategoryId) => void;
  onClose: () => void;
}

const SVG_RADIUS = RADIAL_RADII.ring3Outer;
const SVG_SIZE = SVG_RADIUS * 2;

function sectorFill(isHovered: boolean, isActive: boolean): string {
  if (isActive) return 'var(--spinth-accent-soft)';
  if (isHovered) return 'var(--spinth-surface-hover)';
  return 'var(--spinth-surface)';
}

function sectorStroke(isHovered: boolean, isActive: boolean): string {
  if (isActive) return 'var(--spinth-accent)';
  if (isHovered) return 'var(--spinth-border-strong)';
  return 'var(--spinth-border)';
}

function sectorIconClass(isHovered: boolean, isActive: boolean): string {
  if (isActive) return 'text-accent-ink';
  if (isHovered) return 'text-ink';
  return 'text-ink-2';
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
  const dialogRef = useRef<HTMLDivElement>(null);

  // 打开时接管焦点便于键盘可达与读屏识别，关闭时归还画布宿主
  useEffect(() => {
    const dialogEl = dialogRef.current;
    dialogEl?.focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      if (!active || active === document.body || dialogEl?.contains(active)) {
        document.getElementById('stage-container')?.focus({ preventScroll: true });
      }
    };
  }, []);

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

  const activateAction = useCallback(
    (action: IRadialActionItem, catId: RadialCategoryId) => {
      onRememberCategory(catId);
      if (action.optionKey && action.optionId) {
        spinthCommands.setDefaultToolOption(action.mode, action.optionKey, action.optionId);
      }
      spinthCommands.setCursorMode(action.mode);
      // 延后到下一帧播报具体子图元名，避免被 Announcer 的 cursorMode 泛化播报覆盖
      const label = action.label;
      if (typeof requestAnimationFrame !== 'undefined') {
        requestAnimationFrame(() => announce(`已切换为${label}`));
      } else {
        announce(`已切换为${label}`);
      }
      onClose();
    },
    [onRememberCategory, onClose],
  );

  const { hovered, clearIntentTimer } = useRadialMenuInteraction({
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
  });

  const captionInfo = useMemo(() => {
    if (hovered?.ring === 'ring2') {
      const item = ring2[hovered.sectorIndex]?.item;
      if (item)
        return { title: `${activeCategory?.label ?? ''} · ${item.label}`, hint: item.usageHint };
    }
    if (hovered?.ring === 'ring3') {
      const item = ring3[hovered.sectorIndex]?.item;
      if (item)
        return { title: `${activeCategory?.label ?? ''} · ${item.label}`, hint: item.usageHint };
    }
    if (hovered?.ring === 'ring1') {
      const cat = ring1[hovered.sectorIndex]?.item;
      if (cat) return { title: `${cat.label}（点击激活默认）`, hint: undefined };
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
          className="pointer-events-auto cursor-pointer"
          onClick={(e) => {
            e.stopPropagation();
            clearIntentTimer();
            activateAction(sector.item, activeCatId);
          }}
        >
          <path
            d={sector.pathD}
            fill={sectorFill(isHov, isAct)}
            stroke={sectorStroke(isHov, isAct)}
            strokeWidth={isAct && isHov ? 2 : isAct ? 1.5 : 1}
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
            clearIntentTimer();
            activateAction(sector.item, activeCatId);
          }}
          style={{
            left: `${SVG_RADIUS + sector.anchorX}px`,
            top: `${SVG_RADIUS + sector.anchorY}px`,
          }}
          className={`pointer-events-auto absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full transition-colors ${sectorIconClass(isHov, isAct)}`}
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
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="组件轮盘菜单"
      {...{ [RADIAL_MENU_ATTR]: '', [UI_MODAL_ATTR]: '' }}
      className="fixed inset-0 z-40 select-none outline-none"
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) {
          e.stopPropagation();
          onClose();
          return;
        }
        if (e.target !== e.currentTarget) return;
        e.stopPropagation();
        // 与悬停高亮共享唯一极坐标命中真源：落在环间 4px 缝隙或扇区 1.6° 间隙时直接激活而非误关闭
        const hit = hitTestRadialPoint(e.clientX - center.x, e.clientY - center.y, {
          ring1,
          ring2,
          ring3,
        });
        if (hit.ring === 'ring1' && hit.sectorIndex >= 0) {
          const cat = ring1[hit.sectorIndex]?.item;
          if (cat) {
            clearIntentTimer();
            activateAction(cat.defaultAction, cat.id);
            return;
          }
        } else if (hit.ring === 'ring2' && hit.sectorIndex >= 0) {
          const item = ring2[hit.sectorIndex]?.item;
          if (item) {
            clearIntentTimer();
            activateAction(item, activeCatId);
            return;
          }
        } else if (hit.ring === 'ring3' && hit.sectorIndex >= 0) {
          const item = ring3[hit.sectorIndex]?.item;
          if (item) {
            clearIntentTimer();
            activateAction(item, activeCatId);
            return;
          }
        }
        onClose();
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
          className="spinth-radial-shadow pointer-events-none"
        >
          {ring1.map((sector, idx) => {
            const isHov = hovered?.ring === 'ring1' && hovered.sectorIndex === idx;
            const isAct = sector.item.id === activeCatId;
            return (
              <g
                key={sector.item.id}
                data-radial-ring="ring1"
                data-radial-category={sector.item.id}
                className="pointer-events-auto cursor-pointer"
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
                  strokeWidth={isAct && isHov ? 2 : isAct ? 1.5 : 1}
                />
              </g>
            );
          })}
          {renderActionSectors('ring2', ring2)}
          {ring3.length > 0 && renderActionSectors('ring3', ring3)}
        </svg>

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
              className={`pointer-events-auto absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full transition-colors ${sectorIconClass(isHov, isAct)}`}
            >
              <Icon name={sector.item.icon} size={17} strokeWidth={2} />
            </button>
          );
        })}

        {renderActionAnchors('ring2', ring2)}
        {ring3.length > 0 && renderActionAnchors('ring3', ring3)}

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
