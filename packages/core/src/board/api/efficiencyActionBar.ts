import type { IActionBarItem, IActionBarSchema } from '../../types';
import { supportsActionBarStyleBrush } from '../../traits/styleableTrait';
import type { IActionBarHost } from './boardHost';
import {
  allLockedInSelection,
  filterUnlockedIds,
  hasLockedInSelection,
} from '../../platform/selector/lockOps';

/** ActionBar 效率动作追加（锁定/格式刷）：LINE 省略格式刷保持栏宽紧凑，锁定入口全类型统一提供。 */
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
  if (supportsActionBarStyleBrush(schema.type)) {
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
  }
  const lockItem: IActionBarItem = {
    id: 'toggleLock',
    kind: 'action',
    label: hasLockedInSelection(host.engine, ids) ? '锁定全部' : '锁定',
    shortcut: '⇧⌘L',
    icon: 'lock',
    group: 'action',
  };
  // 多选含编组/解组按钮时，锁定紧随其后（编组在前、锁定在后）
  const groupIdx = items.findIndex((i) => i.id === 'group' || i.id === 'ungroup');
  if (groupIdx >= 0) items.splice(groupIdx + 1, 0, lockItem);
  else items.push(lockItem);
  return { ...schema, items };
}
