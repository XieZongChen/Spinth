import { describe, expect, it } from 'vitest';
import {
  findLargestContentBounds,
  hasVisibleContent,
} from '../../../platform/viewport/viewportContentFocus';

describe('hasVisibleContent 视口内容可见性判定', () => {
  const vp = { x: 0, y: 0, width: 1440, height: 900 };

  it('视口内有交集（含部分露出与水平/垂直零厚度直线）返回 true', () => {
    expect(hasVisibleContent([{ x: 1400, y: 850, width: 100, height: 100 }], vp)).toBe(true);
    expect(hasVisibleContent([{ x: 100, y: 200, width: 300, height: 0 }], vp)).toBe(true);
    expect(hasVisibleContent([{ x: 200, y: 100, width: 0, height: 300 }], vp)).toBe(true);
  });

  it('全部元素都在视口外或无效几何返回 false', () => {
    expect(hasVisibleContent([{ x: 2000, y: 2000, width: 200, height: 120 }], vp)).toBe(false);
    expect(hasVisibleContent([{ x: -500, y: 100, width: 100, height: 100 }], vp)).toBe(false);
    expect(hasVisibleContent([{ x: 100, y: 100, width: 0, height: 0 }], vp)).toBe(false);
    expect(hasVisibleContent([], vp)).toBe(false);
  });
});

describe('findLargestContentBounds 最大内容簇定位', () => {
  it('多个分散孤立元素选面积最大者', () => {
    const small = { x: 0, y: 0, width: 120, height: 80 };
    const large = { x: 3000, y: 2000, width: 600, height: 400 };
    expect(findLargestContentBounds([small, large])).toEqual(large);
  });

  it('邻近多节点组成的流程图簇（总面积更大）胜过远处单个大便签', () => {
    const straySticky = { x: 4000, y: 4000, width: 200, height: 200 }; // 面积 40,000
    const flowNodes = [
      { x: 100, y: 100, width: 120, height: 60 },
      { x: 280, y: 100, width: 120, height: 60 },
      { x: 460, y: 100, width: 120, height: 60 },
      { x: 460, y: 240, width: 120, height: 60 },
    ]; // 合并簇 100..580 × 100..300 = 480×200 = 96,000
    expect(findLargestContentBounds([straySticky, ...flowNodes])).toEqual({
      x: 100,
      y: 100,
      width: 480,
      height: 200,
    });
  });

  it('纯 0 高度水平直线按最长边打破平局', () => {
    const shortLine = { x: 0, y: 0, width: 100, height: 0 };
    const longLine = { x: 2000, y: 2000, width: 500, height: 0 };
    expect(findLargestContentBounds([shortLine, longLine])).toEqual(longLine);
  });

  it('空列表或全无效矩形返回 null', () => {
    expect(findLargestContentBounds([])).toBeNull();
    expect(findLargestContentBounds([{ x: 0, y: 0, width: 0, height: 0 }])).toBeNull();
  });
});
