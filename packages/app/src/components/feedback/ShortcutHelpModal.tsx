import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { DEFAULT_SHORTCUTS, type IShortcutDef } from '@spinth/core';
import { useDismissible } from '../../a11y/useDismissible';
import { useFocusTrap } from '../../a11y/useFocusTrap';
import { UI_MODAL_ATTR } from '../../a11y/uiModal';
import { Icon } from '../Icon';

const KEY_LABELS: Record<string, string> = {
  cmd: '⌘ / Ctrl',
  ctrl: 'Ctrl',
  shift: 'Shift',
  alt: 'Alt',
  esc: 'Esc',
  escape: 'Esc',
  tab: 'Tab',
  enter: 'Enter',
  space: 'Space',
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
  delete: 'Delete',
  backspace: 'Backspace',
  '=': '=',
  '-': '-',
  ']': ']',
  '[': '[',
  '.': '.',
  '0': '0',
};

function formatKeys(keys: string): string {
  const first = keys.split(',')[0] ?? keys;
  return first
    .split('+')
    .map((k) => KEY_LABELS[k] ?? (k.length === 1 ? k.toUpperCase() : k))
    .join(' + ');
}

function visibleShortcuts(): IShortcutDef[] {
  return DEFAULT_SHORTCUTS.filter((d) => !d.keys.startsWith('ctrl+'));
}

const UI_SHORTCUTS: IShortcutDef[] = [
  { id: 'ui.radial', keys: 'W+左键', description: '组件轮盘菜单' },
  { id: 'ui.library', keys: 'd', description: '图表库' },
  { id: 'ui.help', keys: '?', description: '快捷键速查' },
  { id: 'ui.minimap', keys: 'Shift+M', description: '小地图' },
  { id: 'ui.zoom.wheel', keys: '滚轮', description: '滚轮缩放画布' },
  { id: 'ui.pan.shift-wheel', keys: 'Shift+滚轮', description: '平移画布' },
];

interface Group {
  title: string;
  items: IShortcutDef[];
}

function groupsOf(all: IShortcutDef[]): Group[] {
  const tools: IShortcutDef[] = [];
  const edit: IShortcutDef[] = [];
  const view: IShortcutDef[] = [];
  const mind: IShortcutDef[] = [];
  for (const d of all) {
    if (d.id === 'ui.library' || d.id === 'ui.radial') tools.push(d);
    else if (d.id === 'ui.help') view.push(d);
    else if (d.id === 'ui.zoom.wheel' || d.id === 'ui.pan.shift-wheel') view.push(d);
    else if (d.id.startsWith('tool.')) tools.push(d);
    else if (d.id.startsWith('view.')) view.push(d);
    else if (d.id.startsWith('mind.') || d.id.startsWith('tree.') || d.id.startsWith('move.'))
      mind.push(d);
    else edit.push(d);
  }
  view.push(
    { id: 'ui.pan.space', keys: 'Space', description: '按住 Space 拖拽平移画布' },
    { id: 'ui.pan.middle', keys: '中键', description: '中键拖拽平移画布' },
  );
  return [
    { title: '工具切换', items: tools },
    { title: '编辑与选区', items: edit },
    { title: '视图与导航', items: view },
    { title: '脑图与微移', items: mind },
  ];
}

/** 快捷键速查（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：
 *  唯一事实源 DEFAULT_SHORTCUTS + UI 壳层键；模态期间快捷键闸门全静默。 */
export function ShortcutHelpModal({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, true);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);
  useDismissible({
    open: true,
    onEscape: (e) => {
      e.preventDefault();
      onClose();
    },
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== '?') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const groups = groupsOf([...visibleShortcuts(), ...UI_SHORTCUTS]);
  return createPortal(
    <div
      className="backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-backdrop p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="快捷键速查"
        data-spinth-shortcut-modal=""
        {...{ [UI_MODAL_ATTR]: '' }}
        className="bg-surface border-edge shadow-pop modal-in flex max-h-[calc(100dvh-4rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border p-5 text-ink"
      >
        <div className="mb-4 flex shrink-0 items-center justify-between gap-4">
          <div>
            <h2 className="text-md font-extrabold">快捷键速查</h2>
            <p className="mt-1 text-xs text-ink-3">画布聚焦时生效；输入框内不触发。</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label="关闭快捷键速查"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-ink-2 transition-colors hover:bg-surface-glass-hover hover:text-ink"
          >
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          <div className="grid gap-4 sm:grid-cols-2">
            {groups.map((g) => (
              <section key={g.title} aria-label={g.title}>
                <h3 className="mb-2 text-xs font-bold text-ink-2">{g.title}</h3>
                <dl className="space-y-1.5">
                  {g.items.map((d) => (
                    <div key={d.id} className="flex items-center justify-between gap-3">
                      <dt className="text-xs text-ink-2">{d.description}</dt>
                      <dd>
                        <kbd className="rounded-md border border-edge bg-surface-hover px-1.5 py-0.5 font-ui text-3xs font-bold text-ink-3">
                          {formatKeys(d.keys)}
                        </kbd>
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
