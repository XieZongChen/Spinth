import { spinthCommands } from '../store/commands';
import { useSpinthStore } from '../store/spinthStore';
import { Icon } from './Icon';
import { Tooltip } from './feedback/Tooltip';

/** 左下角撤销/重做岛（docs/05-ui-and-platform/ui-layer.md）：与工具坞同族悬浮胶囊。
 *  只读或历史为空时禁用；快捷键与删除入口见对应组件。 */
export function HistoryControl() {
  const editable = useSpinthStore((s) => s.editable);
  const canUndo = useSpinthStore((s) => s.canUndo);
  const canRedo = useSpinthStore((s) => s.canRedo);

  return (
    <div
      role="group"
      aria-label="历史操作"
      data-spinth-history=""
      className="spinth-glass absolute bottom-4 left-4 z-10 flex items-center gap-1 rounded-2xl border p-1.5 text-ink-2 max-[760px]:bottom-3 max-[760px]:left-3 max-[640px]:bottom-[4.125rem]"
    >
      <Tooltip label="撤销" shortcut="Cmd+Z">
        <button
          type="button"
          aria-label="撤销 (Cmd+Z)"
          disabled={!editable || !canUndo}
          onClick={() => spinthCommands.undo()}
          className="flex h-8 w-8 items-center justify-center rounded-[10px] transition duration-150 hover:bg-surface-glass-hover hover:text-ink active:scale-95 disabled:pointer-events-none disabled:opacity-40"
        >
          <Icon name="undo" size={16} strokeWidth={2} />
        </button>
      </Tooltip>
      <Tooltip label="重做" shortcut="Shift+Cmd+Z">
        <button
          type="button"
          aria-label="重做 (Shift+Cmd+Z)"
          disabled={!editable || !canRedo}
          onClick={() => spinthCommands.redo()}
          className="flex h-8 w-8 items-center justify-center rounded-[10px] transition duration-150 hover:bg-surface-glass-hover hover:text-ink active:scale-95 disabled:pointer-events-none disabled:opacity-40"
        >
          <Icon name="redo" size={16} strokeWidth={2} />
        </button>
      </Tooltip>
    </div>
  );
}
