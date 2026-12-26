import { Suspense, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { spinthCommands } from '../store/commands';
import { OverlayErrorBoundary } from '../components/feedback/OverlayErrorBoundary';
import { lazyRetry } from '../components/lazyUi';
import { Tooltip } from '../components/feedback/Tooltip';
import { useDismissible } from '../a11y/useDismissible';
import { useSpinthStore } from '../store/spinthStore';
import { computeDropdownStyle } from '../components/menus/dropdownPlacement';

const StoragePanel = lazyRetry(() =>
  import('./StoragePanel').then((m) => ({ default: m.StoragePanel })),
);

/**
 * 顶栏保存状态入口（docs/02-data-and-storage/data-engine.md / docs/05-ui-and-platform/ui-layer.md）：已保存/保存中/保存失败三态 +
 * 点击打开本地存储面板。不新增顶栏控件位（D3）——替换原保存状态 span。
 * 面板 fixed 定位 + 视口 clamp（同 ProjectMenu）。
 */
export function StorageStatusButton({ onOpenProjectMenu }: { onOpenProjectMenu: () => void }) {
  const persistState = useSpinthStore((s) => s.persistState);
  const storageStatus = useSpinthStore((s) => s.storageStatus);
  const [open, setOpen] = useState(false);
  const [panelStyle, setPanelStyle] = useState<CSSProperties | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // 面板定位：fixed 右对齐锚点按钮、顶栏下方，钳制视口内；垂直方向 maxHeight 兜底滚动
  useLayoutEffect(() => {
    if (!open) return;
    const update = (): void => {
      const btn = buttonRef.current;
      const rect = btn?.getBoundingClientRect();
      if (!rect) return;
      const islandBottom =
        btn?.closest('[data-spinth-island]')?.getBoundingClientRect().bottom ?? rect.bottom;
      setPanelStyle(
        computeDropdownStyle(rect, {
          align: 'right',
          anchorBottom: islandBottom,
          maxHeightPad: 84,
        }),
      );
    };
    update();
    window.addEventListener('resize', update);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      vv?.removeEventListener('resize', update);
    };
  }, [open]);

  // 统一关闭：收面板 + 焦点回按钮（Escape 与「关闭」按钮同一条路径—— #1）
  const closePanel = (): void => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  useDismissible({
    open,
    containerRef: rootRef,
    onEscape: closePanel,
    onOutsideClick: () => setOpen(false),
  });

  // 懒加载面板挂载时聚焦；effect 在 chunk 到位前会跑空，改由 callback ref 兜底。
  const attachPanel = (node: HTMLDivElement | null): void => {
    panelRef.current = node;
    node?.focus();
  };

  // 刷新时机（D6：不轮询）：面板打开 / 窗口 focus / 页面重新可见 / 写失败
  useEffect(() => {
    if (open) spinthCommands.refreshStorageStatus();
  }, [open]);
  useEffect(() => {
    const onFocus = (): void => spinthCommands.refreshStorageStatus();
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') spinthCommands.refreshStorageStatus();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  useEffect(() => {
    if (persistState === 'failed') spinthCommands.refreshStorageStatus();
  }, [persistState]);

  const failed = persistState === 'failed';
  const saving = persistState === 'saving';
  const critical = storageStatus.pressure === 'critical';
  const warn = storageStatus.pressure === 'warn';
  const label = failed ? '保存失败' : saving ? '保存中…' : '已保存';
  // 压力态在可读文本中点名（低优 #4：warn 不只靠圆点颜色）
  const pressureHint = critical ? '空间不足' : warn ? '空间接近上限' : '';
  const ariaLabel = pressureHint ? `${label} · ${pressureHint}` : `${label} · 本地存储详情`;
  const dotClass =
    failed || critical
      ? 'bg-danger animate-pulse'
      : warn
        ? 'bg-warning'
        : saving
          ? 'bg-tool-shape animate-pulse'
          : 'bg-tool-pen';

  return (
    <div ref={rootRef} className="relative">
      <Tooltip label={pressureHint ? `本地存储详情（${pressureHint}）` : '本地存储详情'}>
        <button
          ref={buttonRef}
          type="button"
          aria-label={ariaLabel}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? 'spinth-storage-panel' : undefined}
          data-spinth-storage-button=""
          onClick={() => setOpen((v) => !v)}
          className={`flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[10px] px-2.5 text-xs font-semibold transition duration-100 active:scale-95 ${
            failed
              ? 'bg-danger-soft text-danger-ink hover:text-danger-ink'
              : 'text-ink-2 hover:bg-surface-glass-hover hover:text-ink'
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden />
          <span>{label}</span>
        </button>
      </Tooltip>

      {/* 先定位后挂载：面板首帧若为 static 会挤歪按钮位置（useLayoutEffect 量到负坐标）；
          panelStyle 就绪后挂载即 fixed，重开时旧样式亦是 fixed 不影响测量 */}
      {open && panelStyle !== null && (
        <OverlayErrorBoundary name="存储面板" onError={closePanel}>
          <Suspense fallback={null}>
            <StoragePanel
              status={storageStatus}
              persistState={persistState}
              onRetryPersist={() => spinthCommands.retryPersist()}
              onRequestPersist={() => spinthCommands.requestStoragePersist()}
              onOpenProjectMenu={() => {
                setOpen(false);
                onOpenProjectMenu();
              }}
              onClose={closePanel}
              panelRef={attachPanel}
              style={panelStyle}
            />
          </Suspense>
        </OverlayErrorBoundary>
      )}
    </div>
  );
}
