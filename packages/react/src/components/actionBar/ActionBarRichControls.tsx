import type { IRichFormatState, RichMarkKind } from '@spinth/core';
import { spinthCommands } from '../../store/commands';
import { Icon } from '../Icon';
import type { IconName } from '../Icon';
import { Tooltip } from '../feedback/Tooltip';

/** 内联富文本格式组（docs/03-render-and-interaction/text-and-editing.md）：
 *  仅 html 编辑态出现；pointerdown/mousedown 双保险 preventDefault，保住 TipTap 选区。 */
const MARKS: Array<{ mark: RichMarkKind; label: string; icon: IconName; shortcut?: string }> = [
  { mark: 'bold', label: '加粗', icon: 'rich-bold', shortcut: 'Cmd+B' },
  { mark: 'italic', label: '斜体', icon: 'rich-italic', shortcut: 'Cmd+I' },
  { mark: 'underline', label: '下划线', icon: 'rich-underline', shortcut: 'Cmd+U' },
  { mark: 'strike', label: '删除线', icon: 'rich-strike' },
  { mark: 'bulletList', label: '无序列表', icon: 'rich-list' },
];

export function ActionBarRichControls({ state }: { state: IRichFormatState }) {
  return (
    <div className="flex items-center gap-0.5" data-spinth-rich-controls="">
      {MARKS.map((m) => {
        const active = state[m.mark];
        return (
          <Tooltip key={m.mark} label={m.label} shortcut={m.shortcut}>
            <button
              type="button"
              aria-label={m.label}
              aria-pressed={active}
              data-actionbar-item=""
              tabIndex={-1}
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => spinthCommands.toggleRichMark(m.mark)}
              className={`flex h-7 w-7 items-center justify-center rounded-md transition duration-100 active:scale-95 ${
                active
                  ? 'bg-accent-soft text-accent-ink'
                  : 'text-ink-2 hover:bg-surface-glass-hover hover:text-ink'
              }`}
            >
              <Icon name={m.icon} size={15} strokeWidth={2} />
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}
