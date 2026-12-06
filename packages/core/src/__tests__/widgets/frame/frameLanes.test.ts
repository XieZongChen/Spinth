import { describe, expect, it } from 'vitest';
import {
  FRAME_LANE_HEADER_WIDTH,
  FRAME_POOL_HEADER_WIDTH,
  frameHitTest,
  frameLaneLayout,
  frameLanesEqual,
  hitFrameLaneHeader,
  resizeFrameLanes,
} from '../../../widgets/frame/frameGeometry';

/** FRAME 多泳道纯几何（docs/04-widgets-and-diagrams/bpmn.md）：双列头、命中带、泳道数切换 */

describe('frameLaneLayout', () => {
  it('top / 无 lanes / 单道 → null（旧单列路径零变化）', () => {
    expect(frameLaneLayout(320, 220, 'top', ['A', 'B'])).toBeNull();
    expect(frameLaneLayout(320, 220, 'left', undefined)).toBeNull();
    expect(frameLaneLayout(320, 220, 'left', ['A'])).toBeNull();
  });

  it('两泳道：池 88 + 泳道 88，等分高度与标题矩形', () => {
    const layout = frameLaneLayout(320, 220, 'left', ['销售', '财务'])!;
    expect(FRAME_POOL_HEADER_WIDTH).toBe(88);
    expect(FRAME_LANE_HEADER_WIDTH).toBe(88);
    expect(layout.poolHeaderRect).toEqual({ x: 0, y: 0, width: 88, height: 220 });
    expect(layout.poolTitleRect).toEqual({ x: 10, y: 101, width: 68, height: 18 });
    expect(layout.laneHeaderX).toBe(88);
    expect(layout.laneHeaderWidth).toBe(88);
    expect(layout.dividerYs).toEqual([110]);
    expect(layout.laneRects).toHaveLength(2);
    expect(layout.laneRects[0]).toMatchObject({
      index: 0,
      title: '销售',
      headerRect: { x: 88, y: 0, width: 88, height: 110 },
      titleRect: { x: 98, y: 46, width: 68, height: 18 },
      bodyRect: { x: 176, y: 0, width: 144, height: 110 },
    });
    expect(layout.laneRects[1]).toMatchObject({
      index: 1,
      title: '财务',
      headerRect: { x: 88, y: 110, width: 88, height: 110 },
      titleRect: { x: 98, y: 156, width: 68, height: 18 },
      bodyRect: { x: 176, y: 110, width: 144, height: 110 },
    });
  });

  it('三/四道：dividerYs 与标题矩形等分', () => {
    const three = frameLaneLayout(300, 300, 'left', ['a', 'b', 'c'])!;
    expect(three.dividerYs).toEqual([100, 200]);
    expect(three.laneRects.map((r) => r.titleRect.y)).toEqual([41, 141, 241]);
    const four = frameLaneLayout(300, 300, 'left', ['a', 'b', 'c', 'd'])!;
    expect(four.dividerYs).toEqual([75, 150, 225]);
    expect(four.laneRects[3]!.headerRect.y).toBe(225);
  });

  it('窄宽钳制：池/泳道/正文不出负尺寸', () => {
    const narrow = frameLaneLayout(150, 220, 'left', ['A', 'B'])!;
    expect(narrow.poolHeaderRect.width).toBe(88);
    expect(narrow.laneHeaderWidth).toBe(62);
    expect(narrow.laneRects[0]!.titleRect.width).toBe(42);
    expect(narrow.laneRects[0]!.bodyRect.width).toBe(0);
    const tiny = frameLaneLayout(80, 220, 'left', ['A', 'B'])!;
    expect(tiny.poolHeaderRect.width).toBe(80);
    expect(tiny.laneHeaderX).toBe(80);
    expect(tiny.laneHeaderWidth).toBe(0);
    expect(tiny.laneRects[0]!.titleRect.width).toBe(0);
    expect(tiny.laneRects[0]!.bodyRect.width).toBe(0);
  });
});

describe('hitFrameLaneHeader', () => {
  const lanes = ['销售', '财务'];

  it('命中对应泳道表头索引；pool / body / top 返回 null', () => {
    expect(hitFrameLaneHeader({ x: 100, y: 50 }, 320, 220, 'left', lanes)).toBe(0);
    expect(hitFrameLaneHeader({ x: 100, y: 150 }, 320, 220, 'left', lanes)).toBe(1);
    expect(hitFrameLaneHeader({ x: 50, y: 100 }, 320, 220, 'left', lanes)).toBeNull();
    expect(hitFrameLaneHeader({ x: 200, y: 100 }, 320, 220, 'left', lanes)).toBeNull();
    expect(hitFrameLaneHeader({ x: 100, y: 100 }, 320, 220, 'top', lanes)).toBeNull();
  });

  it('相邻道边界归下一道（半开区间）', () => {
    expect(hitFrameLaneHeader({ x: 100, y: 110 }, 320, 220, 'left', lanes)).toBe(1);
    expect(hitFrameLaneHeader({ x: 100, y: 220 }, 320, 220, 'left', lanes)).toBe(1);
  });
});

describe('frameHitTest 多泳道命中', () => {
  const rect = { x: 100, y: 50, width: 320, height: 220 };
  const lanes = ['销售', '财务'];

  it('池表头与泳道表头均命中；泳道内部空白穿透', () => {
    expect(frameHitTest({ x: 150, y: 150 }, rect, 'left', 8, lanes)).toBe(true);
    expect(frameHitTest({ x: 250, y: 100 }, rect, 'left', 8, lanes)).toBe(true);
    expect(frameHitTest({ x: 350, y: 100 }, rect, 'left', 8, lanes)).toBe(false);
  });

  it('边框环仍命中；无 lanes 时原 112px 表头路径不变', () => {
    expect(frameHitTest({ x: 104, y: 150 }, rect, 'left', 8, lanes)).toBe(true);
    expect(frameHitTest({ x: 250, y: 100 }, rect, 'left', 8)).toBe(false); // 旧表头 112：x250 是空白
    expect(frameHitTest({ x: 150, y: 150 }, rect, 'left', 8)).toBe(true); // 旧表头内
  });

  it('top 容器带 lanes 仍走 top 标题带（泳道不生效）', () => {
    expect(frameHitTest({ x: 250, y: 60 }, rect, 'top', 8, lanes)).toBe(true);
    expect(frameHitTest({ x: 250, y: 100 }, rect, 'top', 8, lanes)).toBe(false);
  });
});

describe('resizeFrameLanes', () => {
  it('1 / 0 → undefined（退回单泳道池）', () => {
    expect(resizeFrameLanes(['销售', '财务'], 1)).toBeUndefined();
    expect(resizeFrameLanes(undefined, 0)).toBeUndefined();
    expect(resizeFrameLanes(undefined, -2)).toBeUndefined();
  });

  it('2..4：保留已有名称，缺省补「泳道 N」，缩减截断', () => {
    expect(resizeFrameLanes(undefined, 2)).toEqual(['泳道 1', '泳道 2']);
    expect(resizeFrameLanes(['销售', '财务'], 3)).toEqual(['销售', '财务', '泳道 3']);
    expect(resizeFrameLanes(['销售', '财务', '归档'], 2)).toEqual(['销售', '财务']);
  });

  it('钳到 8：9 道只保留前 8；非有限 count 原样复制', () => {
    const eight = resizeFrameLanes(undefined, 9)!;
    expect(eight).toHaveLength(8);
    expect(eight[7]).toBe('泳道 8');
    expect(resizeFrameLanes(['A', 'B'], Number.NaN)).toEqual(['A', 'B']);
  });
});

describe('frameLanesEqual', () => {
  it('undefined / 长度 / 逐项比较', () => {
    expect(frameLanesEqual(undefined, undefined)).toBe(true);
    expect(frameLanesEqual(undefined, ['A'])).toBe(false);
    expect(frameLanesEqual(['A'], ['A'])).toBe(true);
    expect(frameLanesEqual(['A', 'B'], ['A'])).toBe(false);
    expect(frameLanesEqual(['A', 'B'], ['A', 'C'])).toBe(false);
  });
});
