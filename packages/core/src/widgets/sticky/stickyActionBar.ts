import type { IActionBarItem } from '../../types';
import { typoItems } from '../../traits/actionBarTrait';
import { STICKY_COLOR_OPTIONS } from './stickyVm';

/** STICKY 便签单选 ActionBar 项 */
export function stickyActionBarItems(data: Record<string, unknown>): IActionBarItem[] {
  return [
    {
      id: 'color',
      group: 'style',
      kind: 'popover',
      label: '便签色',
      value: String(data.color ?? '#fff3b0'),
      allowCustomColor: true,
      options: STICKY_COLOR_OPTIONS,
    },
    ...typoItems(data, { fontSize: 15, align: 'left', lineHeight: 1.45 }, true, true),
  ];
}
