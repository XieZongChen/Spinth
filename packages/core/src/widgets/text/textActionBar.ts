import type { IActionBarItem } from '../../types';
import { typoItems } from '../../traits/actionBarTrait';

/** TEXT 文本控件单选 ActionBar 项（docs/03-render-and-interaction/text-and-editing.md） */
export function textActionBarItems(data: Record<string, unknown>): IActionBarItem[] {
  return typoItems(data, { fontSize: 16, align: 'left', lineHeight: 1.5 }, true, true);
}
