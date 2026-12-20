import type { IActionBarItem, IActionBarSchema } from '../../types';
import type { IActionBarHost } from './boardHost';
import {
  allLockedInSelection,
  filterUnlockedIds,
  hasLockedInSelection,
} from '../../platform/selector/lockOps';

/** ActionBar 效率动作追加（锁定/格式刷）：LINE 一级栏已接近 480px，走右键/快捷键。 */
export function decorateEfficiencyItems(
  schema: IActionBarSchema,
  ids: string[],
  host: IActionBarHost,
): IActionBarSchema {
  // 未组装/纯 schema 桩：不注入效率动作（真实 Board 在 assembleTools 建 styleBrush）。
  if (!host.styleBrush) return schema;
  const locked = allLockedInSelection(host.engine, ids);
  if (locked) {
    return {
      ...schema,
      lockedOnly: true,
      items: [
        {
          id: 'toggleLock',
          kind: 'action',
          label: '解锁',
          shortcut: '⇧⌘L',
          icon: 'unlock',
          group: 'action',
        },
      ],
    };
  }
  const items: IActionBarItem[] = [...schema.items];
  const line = schema.type === 'LINE';
  if (!line) {
    if (ids.length === 1) {
      items.push({
        id: 'copyStyle',
        kind: 'action',
        label: '复制样式',
        shortcut: '⌥⌘C',
        icon: 'paint-roller',
        group: 'action',
      });
    }
    if (host.styleBrush?.hasStyleBrush && filterUnlockedIds(host.engine, ids).length > 0) {
      items.push({
        id: 'pasteStyle',
        kind: 'action',
        label: '粘贴样式',
        shortcut: '⌥⌘V',
        icon: 'paintbrush',
        group: 'action',
      });
    }
    items.push({
      id: 'toggleLock',
      kind: 'action',
      label: hasLockedInSelection(host.engine, ids) ? '锁定全部' : '锁定',
      shortcut: '⇧⌘L',
      icon: 'lock',
      group: 'action',
    });
  }
  return { ...schema, items };
}
