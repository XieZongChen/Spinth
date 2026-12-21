import { useRef } from 'react';
import { useRovingFocus } from '../../a11y/useRovingFocus';
import { UI_MODAL_ATTR } from '../../a11y/uiModal';
import { Icon } from '../Icon';

export interface ZoomMenuProps {
  gridSnap: boolean;
  minimapOpen: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onSetPageScale: (scale: number) => void;
  onZoomToFit: () => void;
  onToggleGridSnap: () => void;
  onToggleMinimap: () => void;
}

/** 缩放预设菜单（按需 lazy 加载）：菜单打开后才挂载，roving focus 与 modal 标记随菜单本体。 */
export function ZoomMenu({
  gridSnap,
  minimapOpen,
  onZoomIn,
  onZoomOut,
  onSetPageScale,
  onZoomToFit,
  onToggleGridSnap,
  onToggleMinimap,
}: ZoomMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const { onKeyDown, onFocus } = useRovingFocus({
    containerRef: menuRef,
    orientation: 'vertical',
    autoFocus: 'first',
  });

  return (
    <div
      ref={menuRef}
      id="spinth-zoom-menu"
      role="menu"
      aria-label="缩放预设"
      data-spinth-zoom-menu=""
      {...{ [UI_MODAL_ATTR]: '' }}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      className="spinth-glass pop-fade-in absolute bottom-full right-0 z-20 mb-2 w-48 rounded-xl border p-1.5 text-ink"
    >
      <MenuItem label="放大" shortcut="Cmd+=" onClick={onZoomIn} />
      <MenuItem label="缩小" shortcut="Cmd+-" onClick={onZoomOut} />
      <div className="my-1 h-px bg-edge" aria-hidden />
      {[50, 100, 200].map((p) => (
        <MenuItem key={p} label={`${p}%`} onClick={() => onSetPageScale(p / 100)} />
      ))}
      <MenuItem label="适应屏幕" shortcut="F" onClick={onZoomToFit} />
      <div className="my-1 h-px bg-edge" aria-hidden />
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={gridSnap}
        data-roving-item=""
        tabIndex={-1}
        onClick={onToggleGridSnap}
        className="flex min-h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-semibold text-ink transition-colors hover:bg-surface-glass-hover"
      >
        <Icon name="grid" size={15} />
        <span className="flex-1">网格吸附</span>
        <span aria-hidden className="flex h-4 w-4 items-center justify-center text-accent-ink">
          {gridSnap ? <Icon name="check" size={14} strokeWidth={2.4} /> : null}
        </span>
      </button>
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={minimapOpen}
        data-roving-item=""
        tabIndex={-1}
        onClick={onToggleMinimap}
        className="flex min-h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-semibold text-ink transition-colors hover:bg-surface-glass-hover"
      >
        <Icon name="map" size={15} />
        <span className="flex-1">小地图</span>
        <kbd className="text-3xs font-bold text-ink-3">Shift+M</kbd>
        <span aria-hidden className="flex h-4 w-4 items-center justify-center text-accent-ink">
          {minimapOpen ? <Icon name="check" size={14} strokeWidth={2.4} /> : null}
        </span>
      </button>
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
