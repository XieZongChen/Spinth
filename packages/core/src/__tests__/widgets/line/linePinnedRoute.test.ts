import { describe, expect, it } from 'vitest';
import { routePinnedElbow } from '../../../widgets/line/route/lineMath';
import type { IPt, JoinDir } from '../../../widgets/line/route/lineMath';
import type { IRect } from '../../../common/geometry';

/**
 * pinned 正交保形（docs/03-render-and-interaction/connectors-and-routing.md）：
 * 起点/终点小幅移动时全段保持轴对齐、用户手滑的中间通道坐标逐字节保留；
 * 反向刺入 / 进入段过短 / 穿模 / 斜段一律回退自动路由（unpin）。
 */

const rect = (x: number, y: number, width: number, height: number): IRect => ({
  x,
  y,
  width,
  height,
});

function expectOrthogonal(pts: IPt[]): void {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const aligned = Math.abs(b.x - a.x) <= 0.5 || Math.abs(b.y - a.y) <= 0.5;
    expect(aligned, `段 ${i} 应轴对齐: ${JSON.stringify(pts)}`).toBe(true);
  }
}

const base = (over: Partial<Parameters<typeof routePinnedElbow>[0]> = {}) =>
  routePinnedElbow({
    pts: [
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 200, y: 200 },
      { x: 300, y: 200 },
    ],
    startAnchor: null,
    endAnchor: null,
    startJoin: null,
    endJoin: null,
    startNode: null,
    endNode: null,
    ...over,
  });

describe('routePinnedElbow 4 点折线（竖向通道 x = 200）', () => {
  it('起点小幅平移：只滑 P1、通道 x 不变、全段正交', () => {
    const out = base({
      startAnchor: { x: 110, y: 120 },
      startJoin: 'right',
      startNode: rect(50, 80, 60, 80),
    });
    expect(out.unpin).toBe(false);
    expect(out.points[0]).toEqual({ x: 110, y: 120 });
    expect(out.points[1]).toEqual({ x: 200, y: 120 });
    expect(out.points[2]).toEqual({ x: 200, y: 200 });
    expect(out.points[3]).toEqual({ x: 300, y: 200 });
    expectOrthogonal(out.points);
  });

  it('终点小幅平移：只滑 P2、通道 x 不变、全段正交', () => {
    const out = base({
      endAnchor: { x: 310, y: 220 },
      endJoin: 'left',
      endNode: rect(310, 180, 60, 80),
    });
    expect(out.unpin).toBe(false);
    expect(out.points).toEqual([
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 200, y: 220 },
      { x: 310, y: 220 },
    ]);
  });

  it('两端同时平移：通道整段稳固，首末段都重贴', () => {
    const out = base({
      startAnchor: { x: 120, y: 140 },
      endAnchor: { x: 320, y: 240 },
      startJoin: 'right',
      endJoin: 'left',
      startNode: rect(60, 100, 60, 80),
      endNode: rect(320, 200, 60, 80),
    });
    expect(out.unpin).toBe(false);
    expect(out.points).toEqual([
      { x: 120, y: 140 },
      { x: 200, y: 140 },
      { x: 200, y: 240 },
      { x: 320, y: 240 },
    ]);
  });
});

describe('routePinnedElbow 5 点折线（用户通道 y = 300 / x = 250）', () => {
  const PTS: IPt[] = [
    { x: 100, y: 100 },
    { x: 100, y: 300 },
    { x: 250, y: 300 },
    { x: 250, y: 500 },
    { x: 300, y: 500 },
  ];

  it('起点沿通道轴滑动：y = 300 与 x = 250 两段通道坐标不动', () => {
    const out = base({
      pts: PTS,
      startAnchor: { x: 140, y: 100 },
      startJoin: 'bottom',
      startNode: rect(120, 40, 120, 60),
    });
    expect(out.unpin).toBe(false);
    expect(out.points).toEqual([
      { x: 140, y: 100 },
      { x: 140, y: 300 },
      { x: 250, y: 300 },
      { x: 250, y: 500 },
      { x: 300, y: 500 },
    ]);
  });

  it('出线方向与首段异轴（宿主旋转 90°）：伸 NODE_MARGIN stub 后接入通道', () => {
    const out = base({
      pts: PTS,
      startAnchor: { x: 200, y: 200 },
      startJoin: 'right',
      startNode: rect(140, 160, 60, 80),
    });
    expect(out.unpin).toBe(false);
    expect(out.points[0]).toEqual({ x: 200, y: 200 });
    expect(out.points[1]).toEqual({ x: 230, y: 200 });
    // 通道 y = 300 稳固：stub 后垂直接入通道，再沿通道到 P2
    expect(out.points).toEqual([
      { x: 200, y: 200 },
      { x: 230, y: 200 },
      { x: 230, y: 300 },
      { x: 250, y: 300 },
      { x: 250, y: 500 },
      { x: 300, y: 500 },
    ]);
    expectOrthogonal(out.points);
  });
});

describe('routePinnedElbow 越界穿模自动回退（unpin）', () => {
  it('起点越过中间通道 → 首段反向刺入图形', () => {
    const out = base({
      startAnchor: { x: 250, y: 100 },
      startJoin: 'right',
      startNode: rect(190, 60, 60, 80),
    });
    expect(out.unpin).toBe(true);
  });

  it('首段短于最短进入段（20）→ 回退', () => {
    const out = base({ startAnchor: { x: 190, y: 100 }, startJoin: 'right' });
    expect(out.unpin).toBe(true);
  });

  it('中间拐点滑进锚定宿主内部 → 回退', () => {
    const out = base({
      pts: [
        { x: 150, y: 100 },
        { x: 150, y: 60 },
        { x: 60, y: 60 },
        { x: 60, y: 200 },
        { x: 180, y: 200 },
        { x: 180, y: 80 },
        { x: 250, y: 80 },
      ],
      startAnchor: { x: 150, y: 100 },
      startJoin: 'top',
      endAnchor: { x: 250, y: 80 },
      endJoin: 'left',
      startNode: rect(100, 100, 100, 100),
      endNode: rect(250, 50, 60, 60),
    });
    expect(out.unpin).toBe(true);
  });

  it('旋转宿主：锚点落在世界 AABB 内部时首末段豁免穿模', () => {
    const out = base({
      pts: [
        { x: 140, y: 100 },
        { x: 140, y: 40 },
        { x: 300, y: 40 },
        { x: 300, y: 200 },
      ],
      startAnchor: { x: 140, y: 100 },
      startJoin: 'top',
      startNode: rect(100, 60, 80, 160),
      endNode: rect(300, 160, 60, 80),
      endAnchor: { x: 300, y: 200 },
      endJoin: 'left',
    });
    expect(out.unpin).toBe(false);
  });

  it('原路径含斜段 → 直接回退（不做任何保形）', () => {
    const out = base({
      pts: [
        { x: 0, y: 0 },
        { x: 100, y: 100 },
        { x: 200, y: 100 },
      ],
    });
    expect(out.unpin).toBe(true);
  });
});

describe('routePinnedElbow 两点 / 三点与自由端', () => {
  it('两点同轴且方向正向 → 保留；斜连 → 回退', () => {
    const two: IPt[] = [
      { x: 100, y: 100 },
      { x: 300, y: 100 },
    ];
    const keep = base({
      pts: two,
      startAnchor: { x: 100, y: 100 },
      startJoin: 'right',
      endAnchor: { x: 300, y: 100 },
      endJoin: 'left',
    });
    expect(keep.unpin).toBe(false);
    expect(keep.points).toEqual(two);
    const diag = base({ pts: two, startAnchor: { x: 100, y: 140 }, startJoin: 'right' });
    expect(diag.unpin).toBe(true);
  });

  it('三点 L 拐角：按原轴序重算唯一拐点', () => {
    const out = base({
      pts: [
        { x: 100, y: 100 },
        { x: 100, y: 200 },
        { x: 300, y: 200 },
      ],
      startAnchor: { x: 110, y: 100 },
      startJoin: 'bottom',
    });
    expect(out.unpin).toBe(false);
    expect(out.points).toEqual([
      { x: 110, y: 100 },
      { x: 110, y: 200 },
      { x: 300, y: 200 },
    ]);
  });

  it('自由端（锚点为 null）保持原点不动', () => {
    const out = base({});
    expect(out.unpin).toBe(false);
    expect(out.points).toEqual(base({}).points);
    expect(out.points[0]).toEqual({ x: 100, y: 100 });
  });
});

describe('routePinnedElbow 时序图自消息（pinned）沿轴平移', () => {
  const LOOP: IPt[] = [
    { x: 295, y: 418 },
    { x: 325, y: 418 },
    { x: 325, y: 528 },
    { x: 275, y: 528 },
    { x: 275, y: 478 },
    { x: 305, y: 478 },
  ];

  it('整体平移 dy = 40：自环点列逐字节保持（端口同移后的落库形态）', () => {
    const out = base({
      pts: LOOP.map((p) => ({ x: p.x, y: p.y + 40 })),
      startAnchor: { x: 295, y: 458 },
      endAnchor: { x: 305, y: 518 },
      startJoin: 'right' as JoinDir,
      endJoin: 'left' as JoinDir,
      // 生命线（轴宿主）自身不是实体屏障：isRouteObstacle() === false，调用方传 null
      startNode: null,
      endNode: null,
    });
    expect(out.unpin).toBe(false);
    expect(out.points).toEqual(LOOP.map((p) => ({ x: p.x, y: p.y + 40 })));
  });
});
