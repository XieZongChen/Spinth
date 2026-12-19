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

  it('LINE 不追加 copyStyle', () => {
    const out = decorateEfficiencyItems({ type: 'LINE', items: [] }, ['l1'], host());
    expect(out.items.some((item) => item.id === 'copyStyle')).toBe(false);
  });
});
