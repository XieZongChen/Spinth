// @vitest-environment jsdom
import { Graphics } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import {
  ARROW_LEN,
  ER_ZERO_MANY_INSET,
  ER_ZERO_ONE_INSET,
  HOLLOW_CIRCLE_INSET,
  HOLLOW_CIRCLE_RADIUS,
  HOLLOW_DIAMOND_LEN,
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

const LEGACY_ARROWS: LineArrow[] = ['none', 'arrow', 'solid', 'diamond'];
const NEW_ARROWS: LineArrow[] = [
  'hollow-triangle',
  'hollow-diamond',
  'er-one',
  'er-zero-one',
  'er-many',
  'er-zero-many',
  'hollow-circle',
];

describe('arrowTailInset（线尾退让）', () => {
  it('历史四态不退让', () => {
    for (const arrow of LEGACY_ARROWS) expect(arrowTailInset(arrow)).toBe(0);
  });

  it('空心族：三角 12、菱形 16.8；ER 无圆 0、零或一 20、零或多 18', () => {
    expect(ARROW_LEN).toBe(12);
    expect(HOLLOW_DIAMOND_LEN).toBeCloseTo(16.8, 6);
    expect(ER_ZERO_ONE_INSET).toBe(20);
    expect(ER_ZERO_MANY_INSET).toBe(18);
    expect(arrowTailInset('hollow-triangle')).toBe(12);
    expect(arrowTailInset('hollow-diamond')).toBeCloseTo(16.8, 6);
    expect(arrowTailInset('er-one')).toBe(0);
    expect(arrowTailInset('er-many')).toBe(0);
    expect(arrowTailInset('er-zero-one')).toBe(20);
    expect(arrowTailInset('er-zero-many')).toBe(18);
    // BPMN 消息流起点：圆心距 4 + R4，线身停在圆后缘
    expect(HOLLOW_CIRCLE_RADIUS).toBe(4);
    expect(HOLLOW_CIRCLE_INSET).toBe(8);
    expect(arrowTailInset('hollow-circle')).toBe(8);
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

describe('computeLineArrow 空心族与 ER（4.6）', () => {
  it('hollow-triangle：闭合三角、长 12、半宽 6、无 fill', () => {
    const g = computeLineArrow(A, B, 'hollow-triangle');
    expect(g.fill).toEqual([]);
    expect(g.polylines).toEqual([]);
    const tri = g.outline[0]!;
    expect(tri[0]).toEqual(tipOf());
    expect(tri).toHaveLength(3);
    expect(dist(tri[1]!, tipOf())).toBeCloseTo(Math.hypot(12, 6), 6);
    expect(dist(tri[2]!, tipOf())).toBeCloseTo(Math.hypot(12, 6), 6);
    expect(tri[1]!.x).toBeCloseTo(88, 6);
    expect(tri[1]!.y).toBeCloseTo(6, 6);
    expect(tri[2]!.y).toBeCloseTo(-6, 6);
  });

  it('hollow-diamond：长 16.8、宽 8.4、无 fill', () => {
    const g = computeLineArrow(A, B, 'hollow-diamond');
    expect(g.fill).toEqual([]);
    const quad = g.outline[0]!;
    expect(quad).toHaveLength(4);
    expect(quad[0]).toEqual(tipOf());
    expect(quad[2]!.x).toBeCloseTo(83.2, 6);
    expect(quad[1]!.x).toBeCloseTo(91.6, 6);
    expect(quad[1]!.y).toBeCloseTo(4.2, 6);
    expect(quad[3]!.y).toBeCloseTo(-4.2, 6);
  });

  it('er-one：两条垂直短杠（距 tip 4 / 10，半长 5）', () => {
    const g = computeLineArrow(A, B, 'er-one');
    expect(g.fill).toEqual([]);
    expect(g.outline).toEqual([]);
    expect(g.circles).toEqual([]);
    expect(g.polylines).toHaveLength(2);
    const [near, far] = g.polylines as [IPt[], IPt[]];
    expect(near[0]!.x).toBeCloseTo(96, 6);
    expect(far[0]!.x).toBeCloseTo(90, 6);
    for (const bar of [near, far]) {
      expect(bar[0]!.y).toBeCloseTo(5, 6);
      expect(bar[1]!.y).toBeCloseTo(-5, 6);
      expect(bar[0]!.x).toBeCloseTo(bar[1]!.x, 6);
    }
  });

  it('er-zero-one：短杠 + tip→圆前缘轴线 + 空心圆，退让到圆后缘', () => {
    const g = computeLineArrow(A, B, 'er-zero-one');
    expect(g.fill).toEqual([]);
    expect(g.polylines).toHaveLength(2);
    expect(g.circles).toHaveLength(1);
    const [bar, link] = g.polylines as [IPt[], IPt[]];
    expect(bar[0]!.x).toBeCloseTo(96, 6); // 短杠距 tip 4
    expect(link).toEqual([tipOf(), { x: 88, y: 0 }]); // tip → 圆前缘 12
    const circle = g.circles[0]!;
    expect(circle.center.x).toBeCloseTo(84, 6);
    expect(circle.radius).toBe(4);
    const front = dist(circle.center, tipOf()) - circle.radius;
    const back = dist(circle.center, tipOf()) + circle.radius;
    expect(front).toBeCloseTo(12, 6);
    expect(link[1]!.x).toBeCloseTo(B.x - front, 6);
    expect(back).toBeCloseTo(ER_ZERO_ONE_INSET, 6);
  });

  it('hollow-circle：R4 圆心距 tip 4，前缘贴 tip、后缘距 tip 8，无 fill', () => {
    const g = computeLineArrow(A, B, 'hollow-circle');
    expect(g.fill).toEqual([]);
    expect(g.outline).toEqual([]);
    expect(g.polylines).toEqual([]);
    expect(g.circles).toHaveLength(1);
    const circle = g.circles[0]!;
    expect(circle.radius).toBe(4);
    expect(circle.center.x).toBeCloseTo(96, 6);
    expect(circle.center.y).toBeCloseTo(0, 6);
    expect(dist(circle.center, tipOf()) - circle.radius).toBeCloseTo(0, 6);
    expect(dist(circle.center, tipOf()) + circle.radius).toBeCloseTo(HOLLOW_CIRCLE_INSET, 6);
  });

  it('er-many：鸦爪爪尖贴实体端、向后汇聚 + 鸦爪后短杠', () => {
    const g = computeLineArrow(A, B, 'er-many');
    expect(g.fill).toEqual([]);
    expect(g.circles).toEqual([]);
    expect(g.polylines).toHaveLength(4);
    const crow = g.polylines.slice(0, 3);
    for (const leg of crow) expect(leg[1]).toEqual({ x: 90, y: 0 }); // 汇聚点距 tip 10
    expect(crow[0]![0]).toEqual({ x: 100, y: 5 });
    expect(crow[1]![0]).toEqual(tipOf());
    expect(crow[2]![0]).toEqual({ x: 100, y: -5 });
    const bar = g.polylines[3]!;
    expect(bar[0]!.x).toBeCloseTo(86, 6); // 后短杠距 tip 14
    expect(bar[0]!.y).toBeCloseTo(5, 6);
  });

  it('er-zero-many：鸦爪汇聚点贴圆前缘 + 靠线身空心圆', () => {
    const g = computeLineArrow(A, B, 'er-zero-many');
    expect(g.fill).toEqual([]);
    expect(g.polylines).toHaveLength(3);
    expect(g.circles).toHaveLength(1);
    const crow = g.polylines;
    for (const leg of crow) expect(leg[1]).toEqual({ x: 90, y: 0 });
    expect(crow[0]![0]).toEqual({ x: 100, y: 5 });
    expect(crow[1]![0]).toEqual(tipOf());
    expect(crow[2]![0]).toEqual({ x: 100, y: -5 });
    const circle = g.circles[0]!;
    expect(circle.center.x).toBeCloseTo(86, 6);
    expect(circle.radius).toBe(4);
    expect(dist(circle.center, tipOf()) - circle.radius).toBeCloseTo(10, 6); // 圆前缘 = 鸦爪汇聚点
    expect(dist(circle.center, tipOf()) + circle.radius).toBeCloseTo(ER_ZERO_MANY_INSET, 6);
  });

  it('新箭头方向旋转：竖直/斜线/反向均无 NaN 且图元数量稳定', () => {
    const cases: Array<[IPt, IPt]> = [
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
      for (const arrow of NEW_ARROWS) {
        const g = computeLineArrow(from, to, arrow);
        const all = [...g.fill.flat(), ...g.outline.flat(), ...g.polylines.flat()];
        // hollow-circle 只有 circles（无顶点），图元总数按顶点 + 圆计
        expect(all.length + g.circles.length, arrow).toBeGreaterThan(0);
        for (const p of all) {
          expect(Number.isFinite(p.x), arrow).toBe(true);
          expect(Number.isFinite(p.y), arrow).toBe(true);
        }
        for (const c of g.circles) {
          expect(Number.isFinite(c.center.x), arrow).toBe(true);
          expect(Number.isFinite(c.center.y), arrow).toBe(true);
        }
      }
    }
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

  it('空心/ER 只 stroke 不 fill（真正透底）', () => {
    const g = new Graphics();
    const fill = vi.spyOn(g, 'fill');
    const stroke = vi.spyOn(g, 'stroke');
    for (const arrow of NEW_ARROWS) {
      fill.mockClear();
      stroke.mockClear();
      drawLineArrow(g, A, B, arrow, 2, 0);
      expect(fill, arrow).not.toHaveBeenCalled();
      expect(stroke, arrow).toHaveBeenCalled();
    }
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
