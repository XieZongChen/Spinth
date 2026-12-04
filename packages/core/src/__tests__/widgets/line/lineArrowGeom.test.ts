// @vitest-environment jsdom
import { Graphics } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import {
  ARROW_LEN,
  arrowTailInset,
  computeLineArrow,
  drawLineArrow,
} from '../../../widgets/line/route/lineArrowGeom';
import { insetPathEndsAsym } from '../../../widgets/line/route/lineMath';
import type { IPt } from '../../../widgets/line/route/lineMathTypes';
import type { LineArrow } from '../../../types';

const dist = (a: IPt, b: IPt): number => Math.hypot(b.x - a.x, b.y - a.y);
const A: IPt = { x: 0, y: 0 };
const B: IPt = { x: 100, y: 0 };
const tipOf = (to: IPt = B): IPt => ({ ...to });

describe('arrowTailInset（线尾退让）', () => {
  const BASE_ARROWS: LineArrow[] = ['none', 'arrow', 'solid', 'diamond'];

  it('历史四态不退让', () => {
    for (const arrow of BASE_ARROWS) expect(arrowTailInset(arrow)).toBe(0);
  });

  it('空心族常量单源（ARROW_LEN=12）', () => {
    expect(ARROW_LEN).toBe(12);
  });
});

describe('computeLineArrow 历史几何逐值冻结', () => {
  it('none：无任何图元', () => {
    expect(computeLineArrow(A, B, 'none')).toEqual({
      fill: [],
      outline: [],
      polylines: [],
      circles: [],
    });
  });

  it('arrow：tip 在端点，两翼长 10、张开半角 π/7', () => {
    const g = computeLineArrow(A, B, 'arrow');
    expect(g.fill).toEqual([]);
    expect(g.outline).toEqual([]);
    const line = g.polylines[0]!;
    expect(line).toHaveLength(3);
    expect(line[1]).toEqual(tipOf());
    expect(dist(line[0]!, line[1]!)).toBeCloseTo(10, 6);
    expect(dist(line[2]!, line[1]!)).toBeCloseTo(10, 6);
    expect(dist(line[0]!, line[2]!)).toBeCloseTo(2 * 10 * Math.sin(Math.PI / 7), 6);
  });

  it('solid：实心三角，两翼长 10、顶点贴 tip', () => {
    const g = computeLineArrow(A, B, 'solid');
    expect(g.polylines).toEqual([]);
    const tri = g.fill[0]!;
    expect(tri[0]).toEqual(tipOf());
    expect(dist(tri[1]!, tri[0]!)).toBeCloseTo(10, 6);
    expect(dist(tri[2]!, tri[0]!)).toBeCloseTo(10, 6);
  });

  it('diamond：长轴 14、短轴 7、前顶点贴 tip（旧像素几何）', () => {
    const g = computeLineArrow(A, B, 'diamond');
    const quad = g.fill[0]!;
    expect(quad[0]).toEqual(tipOf());
    expect(quad[2]!.x).toBeCloseTo(86, 6); // 100 - 14
    expect(quad[1]!.x).toBeCloseTo(93, 6); // mid
    expect(quad[3]!.x).toBeCloseTo(93, 6);
    expect(Math.abs(quad[1]!.y - quad[3]!.y)).toBeCloseTo(7, 6);
    expect(quad[1]!.y).toBeCloseTo(3.5, 6);
    expect(quad[3]!.y).toBeCloseTo(-3.5, 6);
  });

  it('方向旋转：水平 / 竖直 / 斜线 / 反向——tip 恒等于 to，无 NaN', () => {
    const cases: Array<[IPt, IPt]> = [
      [A, B],
      [
        { x: 50, y: 50 },
        { x: 50, y: 150 },
      ],
      [
        { x: 0, y: 0 },
        { x: 60, y: 80 },
      ],
      [B, A],
    ];
    for (const [from, to] of cases) {
      const g = computeLineArrow(from, to, 'diamond');
      const quad = g.fill[0]!;
      expect(quad[0]).toEqual(to);
      for (const p of quad) {
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Number.isFinite(p.y)).toBe(true);
      }
      expect(quad[2]!.x).toBeCloseTo(to.x - ((to.x - from.x) / dist(from, to)) * 14, 6);
    }
  });

  it('纯函数不改入参', () => {
    const from = { x: 10, y: 20 };
    const to = { x: 110, y: 20 };
    const snap = [{ ...from }, { ...to }];
    computeLineArrow(from, to, 'arrow');
    expect([from, to]).toEqual(snap);
  });
});

describe('drawLineArrow（PIXI 绘制分支）', () => {
  it('实心箭头 fill；开箭头只 stroke', () => {
    const g = new Graphics();
    const fill = vi.spyOn(g, 'fill');
    const stroke = vi.spyOn(g, 'stroke');
    drawLineArrow(g, A, B, 'solid', 2, 0);
    expect(fill).toHaveBeenCalledTimes(1);
    fill.mockClear();
    stroke.mockClear();
    drawLineArrow(g, A, B, 'arrow', 2, 0);
    expect(fill).not.toHaveBeenCalled();
    expect(stroke).toHaveBeenCalledTimes(1);
  });
});

describe('insetPathEndsAsym（非对称端点收缩）', () => {
  it('双 gap 0：原样返回（新数组，旧箭头零像素变化）', () => {
    const pts = [A, B];
    const out = insetPathEndsAsym(pts, 0, 0);
    expect(out).toEqual(pts);
    expect(out).not.toBe(pts);
  });

  it('单段非对称：起点不动、终点退 12', () => {
    expect(insetPathEndsAsym([A, B], 0, 12)).toEqual([
      { x: 0, y: 0 },
      { x: 88, y: 0 },
    ]);
  });

  it('单段两端退让：12 / 16.8 → 12 / 83.2', () => {
    const [start, end] = [
      { x: 12, y: 0 },
      { x: 83.2, y: 0 },
    ];
    expect(insetPathEndsAsym([A, B], 12, 16.8)).toEqual([start, end]);
  });

  it('单段退让和吃满：返回空，不反转方向', () => {
    expect(insetPathEndsAsym([A, { x: 20, y: 0 }], 12, 16.8)).toEqual([]);
    expect(insetPathEndsAsym([A, { x: 20, y: 0 }], 20, 0)).toEqual([]);
  });

  it('多段：默认每端最多收到首/末段长，不越过拐点', () => {
    const pts: IPt[] = [
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 100, y: 0 },
    ];
    const out = insetPathEndsAsym(pts, 12, 0);
    expect(out).toEqual([
      { x: 5, y: 0 },
      { x: 100, y: 0 },
    ]);
  });

  it('多段两端同时收缩：首尾各按本段钳制', () => {
    const pts: IPt[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 20 },
    ];
    const out = insetPathEndsAsym(pts, 12, 12);
    expect(out[0]).toEqual({ x: 12, y: 0 });
    expect(out[2]).toEqual({ x: 100, y: 8 });
  });

  it('曲线模式：沿折线越过采样拐点退让', () => {
    const pts: IPt[] = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 100 },
    ];
    const out = insetPathEndsAsym(pts, 20, 0, true);
    expect(out[0]).toEqual({ x: 10, y: 10 });
    expect(out[out.length - 1]).toEqual({ x: 10, y: 100 });
  });

  it('曲线模式两端相遇：返回空', () => {
    const pts: IPt[] = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ];
    expect(insetPathEndsAsym(pts, 20, 20, true)).toEqual([]);
  });

  it('零长段在先：先去重再退让', () => {
    const pts: IPt[] = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    expect(insetPathEndsAsym(pts, 12, 0)).toEqual([
      { x: 12, y: 0 },
      { x: 100, y: 0 },
    ]);
  });
});
