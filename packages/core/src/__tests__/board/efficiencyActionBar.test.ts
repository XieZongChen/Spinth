import { describe, expect, it } from 'vitest';
import { decorateEfficiencyItems } from '../../board/api/efficiencyActionBar';
import type { IActionBarHost } from '../../board/api/boardHost';

/** ActionBar 格式刷动作图标单测：复制样式与取色吸管 / 粘贴刷明确区分。 */
function host(): IActionBarHost {
  return {
    engine: { getModelById: () => undefined },
    styleBrush: { hasStyleBrush: false },
  } as unknown as IActionBarHost;
}

describe('decorateEfficiencyItems · 复制样式图标', () => {
  it('单选非 LINE：copyStyle 使用 paint-roller 而非 pipette', () => {
    const out = decorateEfficiencyItems({ type: 'SHAPE', items: [] }, ['s1'], host());
    const copyStyle = out.items.find((item) => item.id === 'copyStyle');
    expect(copyStyle).toMatchObject({ kind: 'action', label: '复制样式', icon: 'paint-roller' });
    expect(out.items.find((item) => item.id === 'pasteStyle')).toBeUndefined();
  });

  it('LINE 不追加 copyStyle，但提供锁定入口', () => {
    const out = decorateEfficiencyItems({ type: 'LINE', items: [] }, ['l1'], host());
    expect(out.items.some((item) => item.id === 'copyStyle')).toBe(false);
    expect(out.items.find((item) => item.id === 'toggleLock')).toMatchObject({
      label: '锁定',
      shortcut: '⇧⌘L',
      icon: 'lock',
    });
  });

  it('锁定与全锁解锁均附带 ⇧⌘L 快捷键提示', () => {
    const unlocked = decorateEfficiencyItems({ type: 'SHAPE', items: [] }, ['s1'], host());
    expect(unlocked.items.find((item) => item.id === 'toggleLock')).toMatchObject({
      label: '锁定',
      shortcut: '⇧⌘L',
      icon: 'lock',
    });
    const lockedHost = {
      engine: { getModelById: () => ({ toJSON: () => ({ locked: true }) }) },
      styleBrush: { hasStyleBrush: false },
    } as unknown as IActionBarHost;
    const locked = decorateEfficiencyItems({ type: 'SHAPE', items: [] }, ['s1'], lockedHost);
    expect(locked.lockedOnly).toBe(true);
    expect(locked.items).toEqual([
      {
        id: 'toggleLock',
        kind: 'action',
        label: '解锁',
        shortcut: '⇧⌘L',
        icon: 'unlock',
        group: 'action',
      },
    ]);
  });

  it('混合选区（含锁定与未锁）：锁按钮显示「锁定全部」', () => {
    const mixedHost = {
      engine: {
        getModelById: (id: string) => ({ toJSON: () => ({ locked: id === 's1' }) }),
      },
      styleBrush: { hasStyleBrush: false },
    } as unknown as IActionBarHost;
    const out = decorateEfficiencyItems({ type: '*', items: [] }, ['s1', 's2'], mixedHost);
    expect(out.lockedOnly).toBeUndefined();
    expect(out.items.find((item) => item.id === 'toggleLock')).toMatchObject({
      label: '锁定全部',
      shortcut: '⇧⌘L',
      icon: 'lock',
    });
  });

  it('多选含编组/解组时：锁定紧随其后（编组在前、锁定在后）', () => {
    const schema = {
      type: '*',
      items: [
        {
          id: 'alignDistribute',
          kind: 'popover' as const,
          label: '对齐与分布',
          group: 'action' as const,
        },
        { id: 'group', kind: 'action' as const, label: '编组', group: 'action' as const },
        { id: 'color', kind: 'popover' as const, label: '填充色', group: 'style' as const },
      ],
    };
    const out = decorateEfficiencyItems(schema, ['s1', 's2'], host());
    expect(out.items.map((i) => i.id)).toEqual(['alignDistribute', 'group', 'toggleLock', 'color']);

    const ungroupOut = decorateEfficiencyItems(
      {
        ...schema,
        items: [
          schema.items[0]!,
          { id: 'ungroup', kind: 'action', label: '解组', group: 'action' },
          schema.items[2]!,
        ],
      },
      ['s1', 's2'],
      host(),
    );
    expect(ungroupOut.items.map((i) => i.id)).toEqual([
      'alignDistribute',
      'ungroup',
      'toggleLock',
      'color',
    ]);
  });
});
