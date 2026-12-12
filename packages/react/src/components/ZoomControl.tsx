import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { isEditableTarget } from '@spinth/core';
import { useRovingFocus } from '../a11y/useRovingFocus';
import { UI_MODAL_ATTR, isHostUiModalOpen } from '../a11y/uiModal';
import { spinthCommands } from '../store/commands';
import { useSpinthStore } from '../store/spinthStore';
import { Icon } from './Icon';
import { Tooltip } from './Tooltip';

const ShortcutHelpModal = lazy(() =>
  import('./ShortcutHelpModal').then((m) => ({ default: m.ShortcutHelpModal })),
);
const Minimap = lazy(() => import('./Minimap').then((m) => ({ default: m.Minimap })));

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
  const menuRef = useRef<HTMLDivElement>(null);
  const percentRef = useRef<HTMLButtonElement>(null);
  const helpRef = useRef<HTMLButtonElement>(null);
  const { onKeyDown, onFocus } = useRovingFocus({
    containerRef: menuRef,
    orientation: 'vertical',
    autoFocus: menuOpen ? 'first' : false,
  });

  const closeMenu = (focus = true): void => {
    setMenuOpen(false);
    if (focus) percentRef.current?.focus();
  };
  const closeHelp = (): void => {
    setHelpOpen(false);
    helpRef.current?.focus();
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent): void => {
      if (!rootRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu();
      }
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [menuOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== '?') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      if (helpOpen) {
        e.preventDefault();
        closeHelp();
        return;
      }
      if (isHostUiModalOpen()) return;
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
      if (isEditableTarget(e.target)) return;
      if (isHostUiModalOpen()) return;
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
      className="spinth-glass-host absolute bottom-5 right-5 z-10 flex items-center gap-0.5 rounded-full border p-1 text-ink-2"
    >
      <Tooltip label="缩小" shortcut="Cmd+-">
        <button
          type="button"
          aria-label="缩小"
          onClick={() => spinthCommands.zoomOut()}
          className="flex h-8 w-8 items-center justify-center rounded-full transition-colors duration-150 hover:bg-surface-glass-hover hover:text-ink"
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
        className="h-8 min-w-14 rounded-full px-1 text-xs font-bold tabular-nums transition-colors duration-150 hover:bg-surface-glass-hover hover:text-ink"
      >
        {percent}%
      </button>
      <Tooltip label="放大" shortcut="Cmd+=">
        <button
          type="button"
          aria-label="放大"
          onClick={() => spinthCommands.zoomIn()}
          className="flex h-8 w-8 items-center justify-center rounded-full transition-colors duration-150 hover:bg-surface-glass-hover hover:text-ink"
        >
          <Icon name="zoom-in" size={16} strokeWidth={2.2} />
        </button>
      </Tooltip>
      <div className="mx-0.5 h-5 w-px bg-edge" aria-hidden />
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
          className="flex h-8 w-8 items-center justify-center rounded-full transition-colors duration-150 hover:bg-surface-glass-hover hover:text-ink"
        >
          <Icon name="help" size={16} strokeWidth={2} />
        </button>
      </Tooltip>

      {menuOpen && (
        <div
          ref={menuRef}
          id="spinth-zoom-menu"
          role="menu"
          aria-label="缩放预设"
          data-spinth-zoom-menu=""
          {...{ [UI_MODAL_ATTR]: '' }}
          onKeyDown={onKeyDown}
          onFocus={onFocus}
          className="spinth-glass absolute bottom-full right-0 z-20 mb-2 w-48 rounded-xl border p-1.5 text-ink"
        >
          <MenuItem
            label="放大"
            shortcut="Cmd+="
            onClick={() => act(() => spinthCommands.zoomIn())}
          />
          <MenuItem
            label="缩小"
            shortcut="Cmd+-"
            onClick={() => act(() => spinthCommands.zoomOut())}
          />
          <div className="my-1 h-px bg-edge" aria-hidden />
          {[50, 100, 200].map((p) => (
            <MenuItem
              key={p}
              label={`${p}%`}
              onClick={() => act(() => spinthCommands.setPageScale(p / 100))}
            />
          ))}
          <MenuItem
            label="适应屏幕"
            shortcut="F"
            onClick={() => act(() => spinthCommands.zoomToFit())}
          />
          <div className="my-1 h-px bg-edge" aria-hidden />
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={gridSnap}
            data-roving-item=""
            tabIndex={-1}
            onClick={() => act(() => spinthCommands.setGridSnap(!gridSnap))}
            className="flex min-h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-semibold text-ink transition-colors hover:bg-surface-glass-hover"
          >
            <Icon name="grid" size={15} />
            <span className="flex-1">网格吸附</span>
            <span aria-hidden className="text-2xs font-bold text-ink-3">
              {gridSnap ? '开' : '关'}
            </span>
          </button>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={minimapOpen}
            data-roving-item=""
            tabIndex={-1}
            onClick={() => act(() => setMinimapOpen((v) => !v))}
            className="flex min-h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-semibold text-ink transition-colors hover:bg-surface-glass-hover"
          >
            <Icon name="map" size={15} />
            <span className="flex-1">小地图</span>
            <span aria-hidden className="text-2xs font-bold text-ink-3">
              {minimapOpen ? '开' : '关'}
            </span>
            <kbd className="text-3xs font-bold text-ink-3">Shift+M</kbd>
          </button>
        </div>
      )}

      {minimapOpen && (
        <Suspense fallback={null}>
          <Minimap />
        </Suspense>
      )}

      {helpOpen && (
        <Suspense fallback={null}>
          <ShortcutHelpModal onClose={closeHelp} />
        </Suspense>
      )}
    </div>
  );
}

function MenuItem({
  label,
  shortcut,
  onClick,
}: {
  label: string;
  shortcut?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      data-roving-item=""
      tabIndex={-1}
      onClick={onClick}
      className="flex min-h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-semibold text-ink transition-colors hover:bg-surface-glass-hover"
    >
      <span className="flex-1">{label}</span>
      {shortcut && <kbd className="text-3xs font-bold text-ink-3">{shortcut}</kbd>}
    </button>
  );
}
