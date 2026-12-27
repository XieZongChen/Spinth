import { Suspense, useEffect, useRef, useState } from 'react';
import { canTriggerShellShortcut } from '../../a11y/shellShortcutGate';
import { useDismissible } from '../../a11y/useDismissible';
import { spinthCommands } from '../../store/commands';
import { useSpinthStore } from '../../store/spinthStore';
import { Icon } from '../Icon';
import { OverlayErrorBoundary } from '../feedback/OverlayErrorBoundary';
import { lazyRetry } from '../lazyUi';
import { Tooltip } from '../feedback/Tooltip';

const ZoomMenu = lazyRetry(() => import('./ZoomMenu').then((m) => ({ default: m.ZoomMenu })));
const ShortcutHelpModal = lazyRetry(() =>
  import('../feedback/ShortcutHelpModal').then((m) => ({ default: m.ShortcutHelpModal })),
);
const Minimap = lazyRetry(() => import('../minimap/Minimap').then((m) => ({ default: m.Minimap })));

/** 右下缩放岛（docs/05-ui-and-platform/ui-layer.md）：− / 百分比预设菜单 / + / ? 快捷键速查。
 *  菜单挂 UI_MODAL_ATTR（打开即阻断画布热键），百分比按钮只负责展开，不再直接 fit。 */
export function ZoomControl() {
  const pageScale = useSpinthStore((s) => s.pageScale);
  const gridSnap = useSpinthStore((s) => s.gridSnap);
  const percent = Math.round(pageScale * 100);
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [minimapOpen, setMinimapOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const percentRef = useRef<HTMLButtonElement>(null);
  const helpRef = useRef<HTMLButtonElement>(null);

  const closeMenu = (focus = true): void => {
    setMenuOpen(false);
    if (focus) percentRef.current?.focus();
  };
  const closeHelp = (): void => {
    setHelpOpen(false);
    helpRef.current?.focus();
  };

  useDismissible({
    open: menuOpen,
    onEscape: (e) => {
      e.preventDefault();
      closeMenu();
    },
    onOutsideClick: () => setMenuOpen(false),
    containerRef: rootRef,
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== '?') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (helpOpen) {
        if (!canTriggerShellShortcut(e.target, { allowWhenModalOpen: true })) return;
        e.preventDefault();
        closeHelp();
        return;
      }
      if (!canTriggerShellShortcut(e.target)) return;
      e.preventDefault();
      setHelpOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [helpOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key.toLowerCase() !== 'm' || !e.shiftKey) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!canTriggerShellShortcut(e.target)) return;
      e.preventDefault();
      setMinimapOpen((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const act = (fn: () => void): void => {
    fn();
    closeMenu();
  };

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label="缩放"
      data-spinth-zoom=""
      className="spinth-glass-host absolute bottom-4 right-4 z-10 flex items-center gap-1 rounded-2xl border p-1.5 text-ink-2 max-[760px]:bottom-3 max-[760px]:right-3 max-[640px]:bottom-[4.125rem]"
    >
      <Tooltip label="缩小" shortcut="Cmd+-">
        <button
          type="button"
          aria-label="缩小"
          onClick={() => spinthCommands.zoomOut()}
          className="flex h-8 w-8 items-center justify-center rounded-[10px] transition duration-150 hover:bg-surface-glass-hover hover:text-ink active:scale-95"
        >
          <Icon name="zoom-out" size={16} strokeWidth={2.2} />
        </button>
      </Tooltip>
      <button
        ref={percentRef}
        type="button"
        aria-label={`缩放预设（当前 ${percent}%）`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-controls={menuOpen ? 'spinth-zoom-menu' : undefined}
        onClick={() => setMenuOpen((v) => !v)}
        className="h-8 min-w-14 rounded-[10px] px-1.5 text-xs font-bold tabular-nums transition duration-150 hover:bg-surface-glass-hover hover:text-ink active:scale-95"
      >
        {percent}%
      </button>
      <Tooltip label="放大" shortcut="Cmd+=">
        <button
          type="button"
          aria-label="放大"
          onClick={() => spinthCommands.zoomIn()}
          className="flex h-8 w-8 items-center justify-center rounded-[10px] transition duration-150 hover:bg-surface-glass-hover hover:text-ink active:scale-95"
        >
          <Icon name="zoom-in" size={16} strokeWidth={2.2} />
        </button>
      </Tooltip>
      <div className="mx-0.5 h-4 w-px bg-edge" aria-hidden />
      <Tooltip label="快捷键帮助" shortcut="?">
        <button
          ref={helpRef}
          type="button"
          aria-label="快捷键帮助"
          data-spinth-help-toggle=""
          aria-expanded={helpOpen}
          onClick={() => {
            setMenuOpen(false);
            setHelpOpen((v) => !v);
          }}
          className="flex h-8 w-8 items-center justify-center rounded-[10px] transition duration-150 hover:bg-surface-glass-hover hover:text-ink active:scale-95"
        >
          <Icon name="help" size={16} strokeWidth={2} />
        </button>
      </Tooltip>

      {menuOpen && (
        <OverlayErrorBoundary name="缩放菜单" onError={() => closeMenu(false)}>
          <Suspense fallback={null}>
            <ZoomMenu
              gridSnap={gridSnap}
              minimapOpen={minimapOpen}
              onZoomIn={() => act(() => spinthCommands.zoomIn())}
              onZoomOut={() => act(() => spinthCommands.zoomOut())}
              onSetPageScale={(scale) => act(() => spinthCommands.setPageScale(scale))}
              onZoomToFit={() => act(() => spinthCommands.zoomToFit())}
              onToggleGridSnap={() => spinthCommands.setGridSnap(!gridSnap)}
              onToggleMinimap={() => act(() => setMinimapOpen((v) => !v))}
            />
          </Suspense>
        </OverlayErrorBoundary>
      )}

      {minimapOpen && (
        <OverlayErrorBoundary name="小地图" onError={() => setMinimapOpen(false)}>
          <Suspense fallback={null}>
            <Minimap shifted={menuOpen} onClose={() => setMinimapOpen(false)} />
          </Suspense>
        </OverlayErrorBoundary>
      )}

      {helpOpen && (
        <OverlayErrorBoundary name="快捷键速查" onError={closeHelp}>
          <Suspense fallback={null}>
            <ShortcutHelpModal onClose={closeHelp} />
          </Suspense>
        </OverlayErrorBoundary>
      )}
    </div>
  );
}
