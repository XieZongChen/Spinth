import type { IActionBarItem } from '../../types';
import { LINE_PALETTE, swatches } from '../../traits/actionBarTrait';
import { PEN_WIDTH_OPTIONS } from './penService';

/** PEN 画笔笔迹单选 ActionBar 项 */
export function penActionBarItems(data: Record<string, unknown>): IActionBarItem[] {
  return [
    {
      id: 'strokeWidth',
      group: 'style',
      kind: 'popover',
      label: '笔宽',
      value: String(data.strokeWidth ?? 4),
      options: PEN_WIDTH_OPTIONS,
    },
    {
      id: 'color',
      group: 'style',
      kind: 'popover',
      label: '颜色',
      value: String(data.color ?? ''),
      allowCustomColor: true,
      options: swatches(LINE_PALETTE),
    },
  ];
}
