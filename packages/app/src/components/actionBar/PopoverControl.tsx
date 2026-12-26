import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { IActionBarItem } from '@spinth/core';
import { useDismissible } from '../../a11y/useDismissible';
import { useRovingFocus } from '../../a11y/useRovingFocus';
import { Icon } from '../Icon';
import type { IconName } from '../Icon';
import { OverlayErrorBoundary } from '../feedback/OverlayErrorBoundary';
import { Tooltip } from '../feedback/Tooltip';
import { lazyRetry } from '../lazyUi';
import { FLYOUT_GAP } from '../menus/menuStyles';

/**
 * ActionBar 多级控件（docs/05-ui-and-platform/ui-layer.md，参考视频规格）：一级只占
 * 「当前值图标/色点 + ▾」单按钮位；点击展开二级面板（横向一排图标/色块，
 * 选中项描边圈），点选即应用并收起；Esc / 点击外部收起。
 * 开合受控（open/onOpenChange）：单源在 ActionBar 的 openPopoverId——
 * 多个 popover 天然互斥（Toolbar cursorMode 同款单源模式），本组件不持状态。
 * 面板仅展开时渲染 DOM（零闲置成本）；x 跟随触发钮居中并视口钳制
 * （useLayoutEffect 实测校正，绘制前完成——与 ActionBar 宽度实测同款手法）。
 */

function iconNameOf(raw: string | undefined): IconName {
  return (raw ?? '') as IconName; // Icon 内有 FALLBACK 占位（schema 配错不破布局）
}

const HEX6 = /^#[0-9a-fA-F]{6}$/;
/** ActionBar 外框厚度（p-1 4px + border 1px）与父子外框净距（8px）之和，驱动翻转阈值与视觉偏移同源 */
const POPOVER_TRIGGER_OFFSET = 5 + FLYOUT_GAP;
/** 自定义取色只在面板打开时加载，避免进入首屏主 chunk */
const CustomColorRow = lazyRetry(() =>
  import('./CustomColorRow').then((m) => ({ default: m.CustomColorRow })),
);

export function PopoverControl({
  item,
  onPick,
  open,
  onOpenChange,
  barPlacement = 'below',
}: {
  item: IActionBarItem;
  onPick: (id: string, value: string) => void;
  /** 开合单源在 ActionBar（互斥）；false 时不渲染面板 */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 所在 ActionBar 相对选区的方位：远离图元优先展开 */
  barPlacement?: 'above' | 'below';
}) {
  const [panelPos, setPanelPos] = useState<{
    left: number | null;
    placement: 'bottom' | 'top';
  }>({ left: null, placement: 'bottom' });
  const rootRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const current = typeof item.value === 'string' ? item.value : '';
  const curOpt = item.options?.find((o) => o.id === current);
  const currentSwatch =
    curOpt?.swatch ?? item.displaySwatch ?? (HEX6.test(current) ? current : undefined);

  // 关闭即回焦触发钮（docs/05-ui-and-platform/typography-and-a11y.md：选项/外点/Esc 三路一致——
  // 面板收起即卸载，焦点不落地会掉到 body）。
  // latest-ref：宿主 ActionBar 传的 onOpenChange 是每渲染重建的内联箭头，
  // 直接进 useCallback 依赖会让 Esc/outside-click 两个 window 监听随宿主
  // 重渲染（拖拽每帧）反复挂卸——回调经 ref 透传，closeAndRefocus 引用恒稳
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });
  const closeAndRefocus = useCallback((): void => {
    onOpenChangeRef.current(false);
    triggerRef.current?.focus();
  }, []);

  // roving（docs/05-ui-and-platform/typography-and-a11y.md）：面板 both 方向 + wrap；面板仅在 open
  // 时挂载，收起时容器为 null——hook 对空容器不做任何事
  const { onKeyDown, onFocus } = useRovingFocus({
    containerRef: panelRef,
    orientation: 'both',
    wrap: true,
  });

  // Esc / 外点收起（capture 相 + stopPropagation 独占：面板开着时 Esc 只收面板）
  useDismissible({
    open,
    onEscape: closeAndRefocus,
    onOutsideClick: closeAndRefocus,
    containerRef: rootRef,
  });

  // 面板 x 视口钳制：跟随触发钮居中，出界时夹回（两侧留 8px）。
  // useLayoutEffect 在绘制前完成校正（与 ActionBar 宽度实测同款手法）。
  // 先 min 上界再 max 下界：面板比视口-16 还宽时（390 色板），上界为负、
  // 旧顺序的 min(desired, 负) 会取到负坐标（实测 -272）——夹到下限 8，
  // 超宽由面板自身 max-w + flex-wrap 消化
  useLayoutEffect(() => {
    if (!open) return;
    const root = rootRef.current;
    const panel = panelRef.current;
    if (!root || !panel) return;
    const place = (): void => {
      const rb = root.getBoundingClientRect();
      const pw = panel.offsetWidth;
      const cxViewport = rb.left + rb.width / 2;
      const clamped = Math.max(8, Math.min(cxViewport - pw / 2, window.innerWidth - pw - 8));
      const panelRight = clamped + pw;
      // 扣除与面板水平重叠的顶部悬浮岛，避免向上展开时被 z-30 顶栏遮挡
      let topLimit = 8;
      for (const sel of ['[data-spinth-island="top-left"]', '[data-spinth-island="top-right"]']) {
        const island = document.querySelector<HTMLElement>(sel);
        if (!island) continue;
        const r = island.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && clamped < r.right + 8 && panelRight > r.left - 8) {
          topLimit = Math.max(topLimit, r.bottom + 8);
        }
      }
      const spaceBelow = window.innerHeight - rb.bottom - 8;
      const spaceAbove = Math.max(0, rb.top - topLimit);
      const ph = panel.offsetHeight;
      const placement: 'bottom' | 'top' =
        barPlacement === 'above'
          ? spaceAbove >= ph + POPOVER_TRIGGER_OFFSET || spaceAbove > spaceBelow
            ? 'top'
            : 'bottom'
          : spaceBelow >= ph + POPOVER_TRIGGER_OFFSET || spaceBelow >= spaceAbove
            ? 'bottom'
            : 'top';
      const left = clamped + pw / 2 - rb.left;
      setPanelPos((prev) =>
        prev.left === left && prev.placement === placement ? prev : { left, placement },
      );
    };
    place();
    window.addEventListener('resize', place);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null;
    ro?.observe(panel);
    return () => {
      window.removeEventListener('resize', place);
      ro?.disconnect();
    };
  }, [open, item.id, barPlacement]);
  // 收起时复位（下次展开先用 CSS 居中初值，避免闪旧位移）
  useEffect(() => {
    if (!open) {
      setPanelPos((prev) =>
        prev.left === null && prev.placement === 'bottom'
          ? prev
          : { left: null, placement: 'bottom' },
      );
    }
  }, [open]);

  const optCount = item.options?.length ?? 0;
  const useGrid = !item.allowCustomColor && optCount > 8;
  const colorGrid = item.allowCustomColor && optCount > 6;

  return (
    <div ref={rootRef} className="relative" data-spinth-popover={item.id}>
      <Tooltip label={item.label} disabled={open}>
        <button
          ref={triggerRef}
          type="button"
          aria-label={item.label}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-disabled={item.disabled === true}
          disabled={item.disabled === true}
          data-actionbar-item=""
          tabIndex={-1}
          onClick={() => onOpenChange(!open)}
          className={`flex h-7 items-center gap-0.5 rounded-lg px-1.5 transition duration-100 active:scale-95 disabled:pointer-events-none disabled:opacity-40 ${
            open
              ? 'bg-accent-soft text-accent-ink'
              : 'text-ink-2 hover:bg-surface-glass-hover hover:text-ink'
          }`}
        >
          {currentSwatch ? (
            <span
              className="h-3.5 w-3.5 rounded border border-ink/15"
              style={{ backgroundColor: currentSwatch }}
            />
          ) : curOpt?.text !== undefined ? (
            <span className="min-w-5 text-center text-xs font-semibold tabular-nums">
              {curOpt.text}
            </span>
          ) : (
            <Icon name={iconNameOf(curOpt?.icon ?? item.icon)} size={15} strokeWidth={2} />
          )}
          <Icon
            name="chevron-down"
            size={12}
            strokeWidth={2}
            className={`transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </Tooltip>

      {open && (
        <div
          ref={panelRef}
          role="menu"
          aria-label={item.label}
          data-spinth-popover-panel=""
          onKeyDown={(e) => {
            e.stopPropagation();
            onKeyDown(e);
          }}
          onFocus={onFocus}
          className={`spinth-glass pop-fade-in absolute left-1/2 z-50 w-max max-w-[calc(100vw-16px)] overflow-x-hidden rounded-xl border p-1.5 -translate-x-1/2 max-h-[calc(100dvh-5rem)] overflow-y-auto ${
            panelPos.placement === 'top' ? 'bottom-full mb-[13px]' : 'top-full mt-[13px]'
          } ${
            item.allowCustomColor
              ? 'flex flex-col gap-1.5'
              : useGrid
                ? 'grid grid-cols-5 justify-items-center gap-1'
                : 'flex flex-wrap items-center justify-center gap-1'
          }`}
          style={panelPos.left === null ? undefined : { left: panelPos.left }}
        >
          {(() => {
            const buttons = item.options?.map((opt) => {
              const active = opt.id === current;
              return (
                <Tooltip key={opt.id} label={opt.label}>
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    aria-disabled={opt.disabled === true}
                    aria-label={opt.label}
                    data-roving-item=""
                    tabIndex={-1}
                    disabled={opt.disabled === true}
                    onClick={() => {
                      if (opt.disabled === true) return;
                      onPick(item.id, opt.id);
                      // 打开编辑会话的选项：关闭面板但不回焦触发钮——回焦会
                      // blur 刚 focus 的 plain 编辑器，会话立即提交退出
                      if (opt.action === true) onOpenChange(false);
                      else closeAndRefocus();
                    }}
                    className={`flex h-7 min-w-7 items-center justify-center rounded-lg px-1.5 whitespace-nowrap transition-colors duration-100 disabled:pointer-events-none disabled:opacity-40 ${
                      active
                        ? 'bg-accent-soft text-accent-ink'
                        : 'text-ink-2 hover:bg-surface-glass-hover hover:text-ink'
                    }`}
                  >
                    {opt.swatch ? (
                      <span
                        className={`h-3.5 w-3.5 rounded border border-ink/15 ${
                          active ? 'ring-2 ring-accent' : ''
                        }`}
                        style={{ backgroundColor: opt.swatch }}
                      />
                    ) : opt.text !== undefined ? (
                      <span className="text-xs font-semibold tabular-nums">{opt.text}</span>
                    ) : (
                      <Icon name={iconNameOf(opt.icon)} size={16} strokeWidth={2} />
                    )}
                  </button>
                </Tooltip>
              );
            });
            return item.allowCustomColor ? (
              <div
                className={
                  colorGrid
                    ? 'grid grid-cols-6 justify-items-center gap-1'
                    : 'flex items-center justify-center gap-1'
                }
              >
                {buttons}
              </div>
            ) : (
              buttons
            );
          })()}
          {item.allowCustomColor && (
            <OverlayErrorBoundary name="自定义取色">
              <Suspense fallback={null}>
                <CustomColorRow
                  value={current}
                  onPreview={(hex) => onPick(item.id, hex)}
                  onCommit={(hex) => {
                    onPick(item.id, hex);
                    closeAndRefocus();
                  }}
                />
              </Suspense>
            </OverlayErrorBoundary>
          )}
        </div>
      )}
    </div>
  );
}
