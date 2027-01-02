import { describe, expect, it } from 'vitest';
import {
  resolveStickyColor,
  STICKY_COLOR_PALETTE,
  STICKY_DEFAULT_COLOR,
} from '../../../widgets/sticky/stickyVm';

describe('resolveStickyColor（数据模型统一 hex）', () => {
  it('合法 hex 直通', () => {
    expect(resolveStickyColor('#c8ecd0')).toBe('#c8ecd0');
    expect(resolveStickyColor('#ABCDEF')).toBe('#ABCDEF');
  });

  it('8 色板全覆盖直通', () => {
    expect(STICKY_COLOR_PALETTE).toHaveLength(8);
    expect(new Set(STICKY_COLOR_PALETTE).size).toBe(8);
    for (const hex of STICKY_COLOR_PALETTE) expect(resolveStickyColor(hex)).toBe(hex);
  });

  it('非法值与旧英文语义名均兜底默认色', () => {
    for (const value of ['whatever', 'yellow', 'green', 'blue', 'pink', '#fff', '']) {
      expect(resolveStickyColor(value)).toBe(STICKY_DEFAULT_COLOR);
    }
  });
});
