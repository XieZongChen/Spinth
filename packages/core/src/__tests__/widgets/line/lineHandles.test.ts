import { describe, expect, it } from 'vitest';
import {
  slideSegment,
  majorSegments,
  capsuleAnchors,
  branchSlotOffset,
  mergeCollinear,
  segmentBodyGrabbable,
  type IPt,
} from '../../../widgets/line/route/lineMath';

describe('slideSegment 段滑移（docs/03-render-and-interaction/connectors-and-routing.md waypoint）', () => {
  it('水平中段沿法向平移：拐点更新、其余点不动', () => {
    const pts = [
      { x: 0, y: 100 },
      { x: 0, y: 50 },
      { x: 200, y: 50 },
      { x: 200, y: 100 },
    ];
    const next = slideSegment(pts, 1, 40);
    expect(next[0]).toEqual({ x: 0, y: 100 });
    expect(next[1]).toEqual({ x: 0, y: 90 });
    expect(next[2]).toEqual({ x: 200, y: 90 });
    expect(next[3]).toEqual({ x: 200, y: 100 });
  });

  it('垂直段平移：法向 = x 轴方向', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    const next = slideSegment(pts, 1, 30);
    expect(next[0]).toEqual({ x: 0, y: 0 });
    expect(next[1]).toEqual({ x: 70, y: 0 });
    expect(next[2]).toEqual({ x: 70, y: 100 });
    expect(next[3]).toEqual({ x: 0, y: 100 });
  });

  it('相邻段与被移段平行：退化取平移端点', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 150, y: 0 },
      { x: 250, y: 50 },
    ];
    const next = slideSegment(pts, 1, 20);
    expect(next[1]).toEqual({ x: 100, y: 20 }); // 前段平行 → a2
    expect(next[2]).toEqual({ x: 190, y: 20 }); // 后段斜线 ∩ 新段 y=20 → (190,20)
    expect(next[0]).toEqual({ x: 0, y: 0 });
    expect(next[3]).toEqual({ x: 250, y: 50 });
  });
});

describe('majorSegments 主段过滤（docs/03-render-and-interaction/connectors-and-routing.md——短段胶囊贴端点手柄）', () => {
  it('短段（<60/scale）与零长段一并过滤；index = 真实段号', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 0, y: 30 }, // 段 0：走廊 30px → 过滤
      { x: 0, y: 30 }, // 段 1：零长（重复点）→ 过滤
      { x: 300, y: 30 }, // 段 2：300px → 主段
      { x: 300, y: 400 }, // 段 3：370px → 主段
    ];
    const m = majorSegments(pts, 1);
    expect(m.map((x) => x.index)).toEqual([2, 3]);
    expect(m[0]!.geom.mid).toEqual({ x: 150, y: 30 });
  });

  it('scale 反补偿：zoom 0.5 下 100px 世界段屏显 50px 过滤、200px 段屏显 100px 保留', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 100, y: 0 }, // 世界 100 @ scale 0.5 → 屏显 50px → 过滤
      { x: 300, y: 0 }, // 世界 200 → 屏显 100px → 保留
    ];
    const m = majorSegments(pts, 0.5);
    expect(m.map((x) => x.index)).toEqual([1]);
  });
});

describe('capsuleAnchors 胶囊锚点（参考规格——有字连线两侧双胶囊）', () => {
  it('无字（knockout=null）= majorSegments 现状口径', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 0, y: 30 },
      { x: 300, y: 30 },
    ];
    const a = capsuleAnchors(pts, 1, null);
    const m = majorSegments(pts, 1);
    expect(a.map((x) => x.index)).toEqual(m.map((x) => x.index));
    expect(a[0]!.geom.mid).toEqual(m[0]!.geom.mid);
  });

  it('唯一段直线被文字矩形切两半：两侧各一锚点、段号都映射段 0', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
    ];
    // 文字矩形居中：x 180~220（宽 40）
    const a = capsuleAnchors(pts, 1, { x: 180, y: -20, width: 40, height: 40 });
    expect(a).toHaveLength(2);
    expect(a.map((x) => x.index)).toEqual([0, 0]);
    // 左侧可见 [0,180) 弧长中点 90；右侧 (220,400] 中点 310
    expect(a[0]!.geom.mid.x).toBeCloseTo(90, 5);
    expect(a[1]!.geom.mid.x).toBeCloseTo(310, 5);
    expect(a[0]!.geom.mid.y).toBe(0);
    expect(a[0]!.geom.angle).toBeCloseTo(0, 5); // 沿所在段方向
  });

  it('矩形不与路径相交 → 回退 majorSegments', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
    ];
    const a = capsuleAnchors(pts, 1, { x: 100, y: 50, width: 40, height: 40 });
    expect(a).toHaveLength(1);
    expect(a[0]!.geom.mid.x).toBe(200); // 段中点
  });

  it('贴端点的极短侧（屏显 <24px）不放锚点', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
    ];
    // 文字矩形几乎顶住起点：左侧可见仅 10px
    const a = capsuleAnchors(pts, 1, { x: 10, y: -20, width: 60, height: 40 });
    expect(a).toHaveLength(1);
    expect(a[0]!.geom.mid.x).toBeGreaterThan(70); // 右侧锚点在矩形右侧
  });

  it('折线：切出两条可见部分各一锚点（走廊并入左侧部分、完整长段并入右侧）', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 0, y: 30 }, // 走廊 30px
      { x: 400, y: 30 }, // 长水平段（被文字切）
      { x: 400, y: 300 }, // 长垂直段（完整）
    ];
    const a = capsuleAnchors(pts, 1, { x: 180, y: 10, width: 40, height: 40 });
    // 两部分 = [(0,0)→(180,30)] 弧长 210 与 [(220,30)→(400,300)] 弧长 450
    expect(a).toHaveLength(2);
    // 部分 1 中点：弧长 105 = 走廊 30 + 75 → 段 1 上 (75, 30)
    expect(a[0]!.index).toBe(1);
    expect(a[0]!.geom.mid).toEqual({ x: 75, y: 30 });
    expect(a[0]!.geom.angle).toBeCloseTo(0, 5);
    // 部分 2 中点：弧长 225 = 右半 180 + 45 → 段 2 上 (400, 75)
    expect(a[1]!.index).toBe(2);
    expect(a[1]!.geom.mid.x).toBe(400);
    expect(a[1]!.geom.mid.y).toBeCloseTo(75, 5);
    expect(a[1]!.geom.angle).toBeCloseTo(Math.PI / 2, 5);
  });
});

describe('slideSegment 首末段（两档：长段拆几字形保正交 / 短段斜连）', () => {
  const u: IPt[] = [
    { x: 100, y: 400 }, // 锚点端（左下）
    { x: 100, y: 100 }, // 左上拐
    { x: 400, y: 100 }, // 右上拐
    { x: 400, y: 400 }, // 末锚点
  ];

  it('首段长段（300 ≥ NODE_MARGIN）：拆几字形——锚点正交伸 stub、垂直连接被拖段、与后段求交', () => {
    const next = slideSegment(u, 0, 50); // 首段右移 50（法向 (1,0)）
    expect(next).toEqual([
      { x: 100, y: 400 }, // 锚点不动
      { x: 100, y: 370 }, // stub = min(30, 300/3) 沿原方向（竖）
      { x: 150, y: 370 }, // 垂直连接到被拖段
      { x: 150, y: 100 }, // 被拖段（平移 50）与后段（y=100 横线）求交
      { x: 400, y: 100 },
      { x: 400, y: 400 },
    ]); // 全程正交——锚点端不斜
  });

  it('末段长段：镜像拆几字形——与前段求交、垂直连接、末锚点正交伸 stub 保持', () => {
    const next = slideSegment(u, 2, 50); // 末段左移 50（法向 (−1,0)）
    expect(next).toEqual([
      { x: 100, y: 400 },
      { x: 100, y: 100 },
      { x: 350, y: 100 }, // 被拖段（平移 50）与前段（y=100）求交
      { x: 350, y: 370 }, // 垂直连接
      { x: 400, y: 370 }, // 末锚点侧 stub（竖）
      { x: 400, y: 400 }, // 末锚点不动
    ]);
  });

  it('首段短段（20 < NODE_MARGIN=30）：斜连退化——锚点保持、拐点平移求交', () => {
    const pts: IPt[] = [
      { x: 100, y: 400 },
      { x: 100, y: 380 }, // 首段长 20（走廊短段）
      { x: 400, y: 380 },
      { x: 400, y: 400 },
    ];
    const next = slideSegment(pts, 0, 50);
    expect(next).toEqual([
      { x: 100, y: 400 }, // 锚点不动
      { x: 150, y: 380 }, // 平移段 x=150 与后段 y=380 求交（与锚点成斜段）
      { x: 400, y: 380 },
      { x: 400, y: 400 },
    ]);
  });

  it('末段短段：镜像斜连退化', () => {
    const pts: IPt[] = [
      { x: 100, y: 400 },
      { x: 100, y: 100 },
      { x: 400, y: 100 },
      { x: 400, y: 120 }, // 末段长 20
    ];
    const next = slideSegment(pts, 2, 50); // 法向 (−1,0) 左移
    expect(next).toEqual([
      { x: 100, y: 400 },
      { x: 100, y: 100 },
      { x: 350, y: 100 }, // 与前段求交（与末锚点成斜段）
      { x: 400, y: 120 }, // 末锚点不动
    ]);
  });

  it('长段 offset=0：拆点共线——mergeCollinear 清回原形（幂等）', () => {
    const next = mergeCollinear(slideSegment(u, 0, 0));
    expect(next).toEqual(u);
  });

  it('唯一段（两点线）：两端保持 + 拆五点正交（参考视频——拖水平直连线成「几」形）', () => {
    const next = slideSegment(
      [
        { x: 0, y: 0 },
        { x: 300, y: 0 },
      ],
      0,
      -60,
    ); // 水平段上移 60：法向 (0,−1)（段方向 (1,0)）
    expect(next.length).toBe(6);
    expect(next[0]).toEqual({ x: 0, y: 0 }); // 两端锚点保持
    expect(next[5]).toEqual({ x: 300, y: 0 });
    expect(next[1]).toEqual({ x: 30, y: 0 }); // stub = min(30, 300/3) = 30
    expect(next[2]).toEqual({ x: 30, y: -60 }); // 被拖段平移
    expect(next[3]).toEqual({ x: 270, y: -60 });
    expect(next[4]).toEqual({ x: 270, y: 0 });
  });

  it('唯一段 offset=0：拆点共线——mergeCollinear 清回原形（幂等）', () => {
    const next = mergeCollinear(
      slideSegment(
        [
          { x: 0, y: 0 },
          { x: 300, y: 0 },
        ],
        0,
        0,
      ),
    );
    expect(next).toEqual([
      { x: 0, y: 0 },
      { x: 300, y: 0 },
    ]);
  });

  it('唯一段短段：stub 钳制 len/3（锚点连接段不越过中线）', () => {
    const next = slideSegment(
      [
        { x: 0, y: 0 },
        { x: 60, y: 0 },
      ],
      0,
      20,
    );
    expect(next[1]).toEqual({ x: 20, y: 0 }); // stub = 60/3
    expect(next[3]).toEqual({ x: 40, y: 20 });
  });
});

describe('branchSlotOffset 交替落位槽位（docs/03-render-and-interaction/connectors-and-routing.md，参考视频）', () => {
  it('槽位交替：n=1 → -1、n=2 → +1、n=3 → -2、n=4 → +2（负侧 = 水平上方/垂直左方）', () => {
    const perp = 200; // stride = 200 + 70 = 270（整卡位 + 净间隙）
    expect(branchSlotOffset(1, perp)).toBe(-270);
    expect(branchSlotOffset(2, perp)).toBe(270);
    expect(branchSlotOffset(3, perp)).toBe(-540);
    expect(branchSlotOffset(4, perp)).toBe(540);
  });

  it('stride = 垂直边长 + 净间隙 70——错开一整个卡位不重叠', () => {
    expect(branchSlotOffset(1, 100)).toBe(-170);
    expect(branchSlotOffset(1, 260)).toBe(-330); // 参考视频实测：260 高卡中心偏移 330 = 260 + 70
    expect(branchSlotOffset(1, 500)).toBe(-570);
  });

  it('n<1（方向空闲）无偏移，正对落位', () => {
    expect(branchSlotOffset(0, 200)).toBe(0);
    expect(branchSlotOffset(-1, 200)).toBe(0);
  });
});

describe('segmentBodyGrabbable 近形禁拖（距锚定端 30 屏显 px 内 + 短段整段）', () => {
  // U 形三段折线（各 100 长 ≥30 世界）：段 0（首/贴起点）、段 1（中）、段 2（末/贴终点）
  const U: IPt[] = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 200, y: 100 },
  ];
  const FREE = { start: false, end: false };
  const ANCH_S = { start: true, end: false };
  const ANCH_E = { start: false, end: true };
  const ANCH_BOTH = { start: true, end: true };
  const g = (a: { start: boolean; end: boolean }, pts: IPt[], i: number, grab: IPt, scale = 1) =>
    segmentBodyGrabbable(a, pts, i, grab, scale);

  it('中段恒可拖；自由端相邻段不受限（任意抓取点，含自由短段）', () => {
    expect(g(ANCH_BOTH, U, 1, { x: 100, y: 50 })).toBe(true);
    expect(g(ANCH_E, U, 0, { x: 20, y: 0 })).toBe(true); // start 自由 → 首段全程可拖
    expect(g(FREE, U, 0, { x: 5, y: 0 })).toBe(true); // 全自由线不受限
    // 全自由两点线长 20（<30）：短段兜底只限锚定侧，自由短段照常可拖
    const SHORT_FREE: IPt[] = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
    ];
    expect(g(FREE, SHORT_FREE, 0, { x: 10, y: 0 })).toBe(true);
    // start 锚定 + 末段自由 20 长（距唯一锚定端 200）：自由悬空尾段可拖
    const TAIL_FREE: IPt[] = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 220, y: 0 },
    ];
    expect(g(ANCH_S, TAIL_FREE, 2, { x: 210, y: 0 })).toBe(true);
  });

  it('锚定侧首/末段：抓取点距锚定端 ≤30 拒、>30 放行', () => {
    expect(g(ANCH_S, U, 0, { x: 25, y: 0 })).toBe(false); // 距起点 25
    expect(g(ANCH_S, U, 0, { x: 31, y: 0 })).toBe(true);
    expect(g(ANCH_E, U, 2, { x: 175, y: 100 })).toBe(false); // 距末点 (200,100) 25
    expect(g(ANCH_E, U, 2, { x: 168, y: 100 })).toBe(true); // 32
  });

  it('唯一段（两点直线）：中点距两端 >30 可拖（用户截图场景），近任一端拒', () => {
    const L: IPt[] = [
      { x: 0, y: 0 },
      { x: 140, y: 0 },
    ];
    expect(g(ANCH_BOTH, L, 0, { x: 20, y: 0 })).toBe(false); // 近起端
    expect(g(ANCH_BOTH, L, 0, { x: 120, y: 0 })).toBe(false); // 近末端
    expect(g(ANCH_BOTH, L, 0, { x: 70, y: 0 })).toBe(true); // 中点距两端各 70
    expect(g(FREE, L, 0, { x: 5, y: 0 })).toBe(true); // 全自由不受限
  });

  it('段长 <30 世界 px 整段近形（缩放兜底：放大后屏显超过 30 仍拒，杜绝短段斜连）', () => {
    const S: IPt[] = [
      { x: 0, y: 0 },
      { x: 25, y: 0 },
      { x: 125, y: 0 },
    ];
    expect(g(ANCH_S, S, 0, { x: 24, y: 0 })).toBe(false);
    expect(g(ANCH_S, S, 0, { x: 20, y: 0 }, 2)).toBe(false); // 200% 下屏显 40 >30 仍按段长拒
  });

  it('capsuleAnchors 同源过滤：长段中点（远端）照常出胶囊、短段无胶囊（缺省不过滤）', () => {
    expect(capsuleAnchors(U, 1, null).map((c) => c.index)).toEqual([0, 1, 2]); // 缺省全出
    // 锚定侧长首/末段：胶囊中点距锚定端 50/50 >30 → 照常出（所见即可拖）
    expect(capsuleAnchors(U, 1, null, ANCH_BOTH).map((c) => c.index)).toEqual([0, 1, 2]);
    // 60 边际主段（中点恰 30 ≤30 近形带内）不出；62 起（中点 31 >30）出
    const M: IPt[] = [
      { x: 0, y: 0 },
      { x: 60, y: 0 },
      { x: 160, y: 0 },
    ];
    expect(capsuleAnchors(M, 1, null, ANCH_S).map((c) => c.index)).toEqual([1]);
    const N: IPt[] = [
      { x: 0, y: 0 },
      { x: 62, y: 0 },
      { x: 162, y: 0 },
    ];
    expect(capsuleAnchors(N, 1, null, ANCH_S).map((c) => c.index)).toEqual([0, 1]);
  });
});
