// @vitest-environment jsdom
import { Point, type Text } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import {
  END_LABEL_ALONG,
  END_LABEL_OFFSET,
  END_LABEL_RATIO_CAP,
  LINE_END_LABEL_LINE_HEIGHT,
  endLabelAnchorOf,
  endLabelEditRect,
} from '../../../widgets/line/text/lineEndLabel';
import { hitTestLineEndLabel } from '../../../widgets/line/lineVmHit';
import { LineSchema } from '../../../types';
import type { IPt } from '../../../widgets/line/route/lineMathTypes';

const near = (a: number, b: number): void => expect(a).toBeCloseTo(b, 6);
const H = 13; // 视觉盒高：off = 13/2 + 6 = 12.5
const OFF = H / 2 + END_LABEL_OFFSET;

describe('endLabelAnchorOf（docs/08 §6.1）', () => {
  it('水平左→右：起点 22/终点 78，两端都在视觉上方', () => {
    const pts: IPt[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    expect(endLabelAnchorOf(pts, 'start', H)).toEqual({ x: 22, y: -OFF });
    expect(endLabelAnchorOf(pts, 'end', H)).toEqual({ x: 78, y: -OFF });
  });

  it('水平右→左：dir.x < 0 翻转——两端仍在视觉上方', () => {
    const pts: IPt[] = [
      { x: 100, y: 0 },
      { x: 0, y: 0 },
    ];
    expect(endLabelAnchorOf(pts, 'start', H)).toEqual({ x: 78, y: -OFF });
    expect(endLabelAnchorOf(pts, 'end', H)).toEqual({ x: 22, y: -OFF });
  });

  it('竖直向下：起点在右侧、终点（反向）在左侧——竖直线退化为沿线一侧', () => {
    const pts: IPt[] = [
      { x: 0, y: 0 },
      { x: 0, y: 100 },
    ];
    expect(endLabelAnchorOf(pts, 'start', H)).toEqual({ x: OFF, y: 22 });
    expect(endLabelAnchorOf(pts, 'end', H)).toEqual({ x: -OFF, y: 78 });
  });

  it('斜线：沿法向偏移 OFF，且与切向垂直', () => {
    const pts: IPt[] = [
      { x: 0, y: 0 },
      { x: 100, y: 100 },
    ];
    const c = endLabelAnchorOf(pts, 'start', H);
    const along = Math.min(END_LABEL_ALONG, Math.hypot(100, 100) * END_LABEL_RATIO_CAP);
    const t = along / Math.hypot(100, 100);
    const basePoint = { x: 100 * t, y: 100 * t };
    const off = Math.hypot(c.x - basePoint.x, c.y - basePoint.y);
    expect(off).toBeCloseTo(OFF, 6);
    // 切向 (1,1)/√2 与偏移向量点积 0
    const dot = (c.x - basePoint.x) * (1 / Math.SQRT2) + (c.y - basePoint.y) * (1 / Math.SQRT2);
    expect(dot).toBeCloseTo(0, 6);
  });

  it('ELBOWED：起点走首段 + 次段 24，终点反向同理', () => {
    const pts: IPt[] = [
      { x: 0, y: 0 },
      { x: 0, y: 10 },
      { x: 100, y: 10 },
    ];
    const start = endLabelAnchorOf(pts, 'start', H);
    const end = endLabelAnchorOf(pts, 'end', H);
    near(start.x, 14);
    near(start.y, 10 - OFF);
    near(end.x, 76);
    near(end.y, 10 - OFF);
  });

  it('超短线：取 totalLen * 22%，两端不重叠', () => {
    const pts: IPt[] = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
    ];
    const d = 20 * END_LABEL_RATIO_CAP;
    const a = endLabelAnchorOf(pts, 'start', H);
    const b = endLabelAnchorOf(pts, 'end', H);
    near(a.x, d);
    near(b.x, 20 - d);
    expect(b.x).toBeGreaterThan(a.x);
  });

  it('零长度 / 单点：端点 + 默认法向偏移，无 NaN', () => {
    const zero: IPt[] = [
      { x: 5, y: 5 },
      { x: 5, y: 5 },
    ];
    const one: IPt[] = [{ x: 7, y: 3 }];
    for (const pts of [zero, one]) {
      const a = endLabelAnchorOf(pts, 'start', H);
      const b = endLabelAnchorOf(pts, 'end', H);
      for (const p of [a, b]) {
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Number.isFinite(p.y)).toBe(true);
      }
    }
    expect(endLabelAnchorOf(zero, 'start', H)).toEqual({ x: 5, y: 5 - OFF });
    expect(endLabelAnchorOf(zero, 'end', H)).toEqual({ x: 5, y: 5 - OFF });
  });

  it('空路径安全返回 (0, -OFF)', () => {
    expect(endLabelAnchorOf([], 'start', H)).toEqual({ x: 0, y: -OFF });
  });
});

describe('endLabelEditRect', () => {
  it('以锚点为中心、行高 11、宽度 56~240 钳制', () => {
    const pts: IPt[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    const r = endLabelEditRect(pts, 'start', '1');
    const c = endLabelAnchorOf(pts, 'start', LINE_END_LABEL_LINE_HEIGHT);
    expect(r.width).toBe(56);
    expect(r.height).toBe(LINE_END_LABEL_LINE_HEIGHT);
    expect(r.x).toBeCloseTo(c.x - 28, 6);
    expect(r.y).toBeCloseTo(c.y - LINE_END_LABEL_LINE_HEIGHT / 2, 6);
    expect(endLabelEditRect(pts, 'end', 'x'.repeat(64)).width).toBe(240);
  });
});

describe('hitTestLineEndLabel', () => {
  const state = LineSchema.parse({
    id: 'l1',
    type: 'LINE',
    zOrder: 'a0',
    points: [
      [0, 0],
      [100, 0],
    ],
    startLabel: '1',
    endLabel: '0..*',
  });
  const root = { x: 10, y: 20 } as import('pixi.js').Container;

  // 只读 hitTest 消费的三个字段；避免 jsdom 无 canvas 时真实 Text 量高失败
  function sprite(width: number, height: number, visible = true): Text {
    return { width, height, visible } as unknown as Text;
  }
  function sprites(): { start: Text; end: Text } {
    return { start: sprite(10, 13), end: sprite(30, 13) };
  }

  it('起点 / 终点命中；root 偏移计入；隐藏不命中', () => {
    const { start, end } = sprites();
    const pts = state.points.map((p) => ({ x: p[0]!, y: p[1]! }));
    const a = endLabelAnchorOf(pts, 'start', LINE_END_LABEL_LINE_HEIGHT);
    const b = endLabelAnchorOf(pts, 'end', LINE_END_LABEL_LINE_HEIGHT);
    expect(
      hitTestLineEndLabel(new Point(a.x + root.x, a.y + root.y), root, state, start, end),
    ).toBe('start');
    expect(
      hitTestLineEndLabel(new Point(b.x + root.x, b.y + root.y), root, state, start, end),
    ).toBe('end');
    start.visible = false;
    expect(
      hitTestLineEndLabel(new Point(a.x + root.x, a.y + root.y), root, state, start, end),
    ).toBeNull();
  });

  it('不在盒内 / sprite 缺失返回 null', () => {
    const { start, end } = sprites();
    expect(hitTestLineEndLabel(new Point(999, 999), root, state, start, end)).toBeNull();
    expect(hitTestLineEndLabel(new Point(0, 0), root, state, null, null)).toBeNull();
  });
});
