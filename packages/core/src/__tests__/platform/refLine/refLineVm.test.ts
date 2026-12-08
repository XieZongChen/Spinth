import { Container, Graphics } from 'pixi.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RefLineVm } from '../../../platform/refLine/refLineVm';

/**
 * 局部参考线视觉（docs/03-render-and-interaction/snapping-and-refline.md）：
 * 玫瑰红 1px 屏幕恒定、只画 [start-6/scale, end+6/scale]、两端垂直端标。
 */

describe('RefLineVm 局部线段', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('竖线画局部主线与两端端标，1px 玫瑰红', () => {
    const moveTo = vi.spyOn(Graphics.prototype, 'moveTo');
    const lineTo = vi.spyOn(Graphics.prototype, 'lineTo');
    const stroke = vi.spyOn(Graphics.prototype, 'stroke');
    const vm = new RefLineVm(new Container());
    vm.show([{ pos: 10, start: 100, end: 200 }], [], [], 1);

    expect(vm.root.visible).toBe(true);
    expect(moveTo.mock.calls).toEqual([
      [10, 94],
      [7, 94],
      [7, 206],
    ]);
    expect(lineTo.mock.calls).toEqual([
      [10, 206],
      [13, 94],
      [13, 206],
    ]);
    expect(stroke).toHaveBeenCalledWith({ width: 1, color: 0xf43f5e });
  });

  it('横线对称；scale=2 时线宽/外延/端标按屏幕恒定折算', () => {
    const moveTo = vi.spyOn(Graphics.prototype, 'moveTo');
    const lineTo = vi.spyOn(Graphics.prototype, 'lineTo');
    const stroke = vi.spyOn(Graphics.prototype, 'stroke');
    const vm = new RefLineVm(new Container());
    vm.show([], [{ pos: 20, start: 30, end: 40 }], [], 2);

    expect(moveTo.mock.calls).toEqual([
      [27, 20],
      [27, 18.5],
      [43, 18.5],
    ]);
    expect(lineTo.mock.calls).toEqual([
      [43, 20],
      [27, 21.5],
      [43, 21.5],
    ]);
    expect(stroke).toHaveBeenCalledWith({ width: 0.5, color: 0xf43f5e });
    vm.hide();
    expect(vm.root.visible).toBe(false);
  });
});
