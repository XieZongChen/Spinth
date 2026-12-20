import { describe, expect, it } from 'vitest';
import { colorLabel } from '../../common/colorPalettes';
import {
  LINE_PALETTE,
  SHAPE_BORDER_PALETTE,
  SHAPE_PALETTE,
  TEXT_COLOR_PALETTE,
} from '../../widgets/base/actionBarOptions';
import { PEN_COLOR_PALETTE } from '../../widgets/pen/penService';
import { STICKY_COLOR_PALETTE } from '../../widgets/sticky/stickyVm';
import { BRANCH_COLORS } from '../../widgets/tree/kinds/mind/colors';

describe('中文色名单源', () => {
  it('所有内置色板无裸 hex label；关键色语义名正确', () => {
    const palettes = [
      SHAPE_PALETTE,
      STICKY_COLOR_PALETTE,
      SHAPE_BORDER_PALETTE,
      LINE_PALETTE,
      PEN_COLOR_PALETTE,
      TEXT_COLOR_PALETTE,
      BRANCH_COLORS,
    ];
    for (const palette of palettes) {
      for (const hex of palette) {
        expect(colorLabel(hex), hex).not.toBe(hex);
        expect(colorLabel(hex).length).toBeGreaterThan(0);
      }
    }
    expect(colorLabel('#fff3b0')).toBe('奶油黄');
    expect(colorLabel('#c9e3f7')).toBe('晴空蓝');
    expect(colorLabel('#ffffff')).toBe('纯白');
    expect(colorLabel('#000000')).toBe('纯黑');
    expect(colorLabel('#2563eb')).toBe('钴蓝');
    expect(colorLabel('#dc2626')).toBe('朱红');
    expect(colorLabel('#059669')).toBe('翠绿');
    expect(colorLabel('#FFFFFF')).toBe('纯白');
    expect(colorLabel('#FFF3B0')).toBe('奶油黄');
  });

  it('自定义色无映射回落 hex', () => {
    expect(colorLabel('#1a2b3c')).toBe('#1a2b3c');
  });
});
