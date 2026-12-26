// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computeDropdownStyle } from '../components/menus/dropdownPlacement';

const originalWidth = window.innerWidth;

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1440 });
});

afterEach(() => {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: originalWidth,
  });
});

function rect(left = 30, right = 90, bottom = 48): DOMRect {
  return {
    x: left,
    y: 16,
    left,
    right,
    top: 16,
    bottom,
    width: right - left,
    height: bottom - 16,
    toJSON: () => ({}),
  } as DOMRect;
}

describe('computeDropdownStyle 宽度约束', () => {
  it('默认宽 320，投影菜单 240 生效', () => {
    expect(computeDropdownStyle(rect(), { align: 'left' }).width).toBe('320px');
    expect(computeDropdownStyle(rect(), { align: 'left', maxWidth: 240 }).width).toBe('240px');
  });

  it('窄视口按 vw-16 夹取宽度，左对齐不越界', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 200 });
    const style = computeDropdownStyle(rect(160, 180), { align: 'left', maxWidth: 240 });
    expect(style.width).toBe('184px');
    expect(style.left).toBe(8);
  });

  it('垂直净间距固定为 8px，且优先以父悬浮岛底边 anchorBottom 为锚点', () => {
    expect(computeDropdownStyle(rect(30, 90, 48), { align: 'left' }).top).toBe(56);
    expect(computeDropdownStyle(rect(30, 90, 48), { align: 'left', anchorBottom: 55 }).top).toBe(
      63,
    );
  });
});
