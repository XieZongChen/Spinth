import {
  anchorDotCenter,
  capsuleAnchors,
  effectivePath,
  nearestSegBody,
  segmentBodyGrabbable,
  SEGMENT_BODY_TOLERANCE,
  type IPt,
  type JoinDir,
} from '../route/lineMath';

/** 连线悬停几何域（docs/03-render-and-interaction/connectors-and-routing.md）：外移点坐标/快照、最近外移点、
 *  连线端点/段身 hover 判定与光标方向。纯函数，只依赖锚点集合/points/
 *  lineType/knockout/world/scale——副作用（手柄显隐、setHoverCursor）归
 *  LineHoverOverlay。
 *  外移点族（dotCenter/dotSnapshots/nearestDot）收轮廓锚点数组（=
 *  lineGeometry.outlineAnchorsOf 单源，docs/04-widgets-and-diagrams/flowchart.md
 *  第 3 层）：非矩形形状快照/命中贴轮廓，与指示器绘制、抓取判定同源。 */

export const JOINS: readonly JoinDir[] = ['top', 'right', 'bottom', 'left'];

/** 视觉语义折线（effectivePath 折叠——overlay 的 hover 判定与手柄刷新共用，
 *  自 lineHoverOverlay 拆入，行铁律） */
export function effectiveLinePts(state: {
  points: Array<[number, number]>;
  lineType?: 'STRAIGHT' | 'ELBOWED' | 'CURVE' | null;
}): IPt[] {
  return effectivePath(
    state.points.map((p) => ({ x: p[0], y: p[1] })),
    state.lineType ?? 'ELBOWED',
  );
}

/** 线锚定标记（近形禁拖门控源）：锚定端相邻段不可抓/不出胶囊——
 *  overlay 的 hover/段手柄与抓取判定共用同一布尔对 */
export function lineAnchorFlags(state: { startNodeId: unknown; endNodeId: unknown }): {
  start: boolean;
  end: boolean;
} {
  return { start: Boolean(state.startNodeId), end: Boolean(state.endNodeId) };
}

/** 四向外移点坐标快照（快照供 E2E 探针 + hover 命中判定共用） */
export function dotSnapshots(
  anchors: readonly IPt[],
  rotation = 0,
  scale = 1,
): Array<{ x: number; y: number }> {
  return JOINS.map((j) => {
    const c = dotCenter(anchors, j, rotation, scale);
    return { x: c.x, y: c.y };
  });
}

/** 连接点外移点中心（轮廓锚点 + 法向 24px——与指示器绘制同源，避开边中点缩放手柄） */
export function dotCenter(anchors: readonly IPt[], j: JoinDir, rotation = 0, scale = 1): IPt {
  // 1.8③：外移量屏幕恒定（与抓取圆心同源）
  return anchorDotCenter(anchors[JOINS.indexOf(j)]!, j, rotation, scale);
}

/** 最近外移点（四向距离排序取最近——hover 命中与按下抓取同口径） */
export function nearestDot(
  anchors: readonly IPt[],
  world: IPt,
  scale: number,
  rotation = 0,
): { j: JoinDir; d: number } {
  return JOINS.map((j) => ({ j, c: dotCenter(anchors, j, rotation, scale) }))
    .map(({ j, c }) => ({ j, d: Math.hypot(c.x - world.x, c.y - world.y) }))
    .sort((p, q) => p.d - q.d)[0]!;
}

/** 幽灵预览包围盒调试串（E2E 探针 lineGhostBounds 消费）："x y w h vis=" / empty */
export function ghostBoundsOf(preview: {
  g?: { bounds: { rectangle: { x: number; y: number; width: number; height: number } } };
  visible: boolean;
}): string {
  const r = preview.g?.bounds.rectangle;
  return r
    ? `${[r.x, r.y, r.width, r.height].map((v) => v.toFixed(0))} vis=${preview.visible}`
    : 'empty';
}

/** 连线 hover 判定结果：端点命中（0=起点/1=终点）、胶囊索引、段号、光标方向 */
export interface ILineHoverHit {
  endpointActive: number | null;
  segmentActive: number | null;
  hoverSegIndex: number;
  hoverCursor: string | null;
}

/**
 * 连线端点/段身 hover 判定（纯几何）：
 * - 距端点 ≤12/scale → 该端点放大（拖拽重锚定光标 grab）；
 * - 否则 ELBOWED 线身任意点 ≤8/scale（SEGMENT_BODY_TOLERANCE）→ 段身命中，
 *   胶囊高亮与所见同源（有字 = 文字两侧双胶囊，无字 = 主段；短段无手柄 →
 *   capsuleAnchors 找不到对应索引则不亮）；CURVE/STRAIGHT 无段语义不参与；
 *   锚定端相邻段不可拖（近形禁拖）→ 不高亮不出光标（与抓取
 *   segmentBodyGrabbable 同源，防「光标说可拖但按下无反应」）；
 * - 光标 = 段身拖动方向（法向）的双向箭头——水平段上下拖 ↕ ns-resize /
 *   垂直段左右拖 ↔ ew-resize（与矩形缩放手柄同惯例：光标指拖向，
 *   定向）；端点 = grab；
 * - axisMessage（轴消息，docs/04-widgets-and-diagrams/sequence-diagram.md）：STRAIGHT 线身可上下平移——
 *   距两端 >12/scale 且距线身 ≤8/scale 出 ns-resize，不出胶囊（无段语义）；
 *   其余 STRAIGHT 线维持无光标。缺省 false = 现状。
 */
export function resolveLineHover(
  pts: IPt[],
  lineType: 'STRAIGHT' | 'ELBOWED' | 'CURVE',
  knockout: { x: number; y: number; width: number; height: number } | null,
  world: IPt,
  scale: number,
  anchored?: { start: boolean; end: boolean },
  axisMessage = false,
): ILineHoverHit {
  const grab = 12 / scale;
  const dS = Math.hypot(world.x - pts[0]!.x, world.y - pts[0]!.y);
  const dE = Math.hypot(world.x - pts[pts.length - 1]!.x, world.y - pts[pts.length - 1]!.y);
  const endpointActive = dS <= grab ? 0 : dE <= grab ? 1 : null;
  // 段身 hover（参考视频对齐）：距段线身 ≤8/scale 即命中
  // （线身任意点可拖），胶囊高亮仍限主段（短段无手柄）
  let segmentActive: number | null = null;
  let hoverSegIndex = -1;
  if (endpointActive === null && lineType === 'ELBOWED') {
    const seg = nearestSegBody(pts, world, SEGMENT_BODY_TOLERANCE / scale);
    if (
      seg &&
      segmentBodyGrabbable(anchored ?? { start: false, end: false }, pts, seg.index, world, scale)
    ) {
      hoverSegIndex = seg.index;
      // 胶囊高亮与所见同源（有字 = 文字两侧双胶囊，无字 = 主段）——findIndex
      // 必须在与渲染（lineSegmentHandles.show）相同的**过滤后**锚点数组上进行，
      // 否则锚定长首/末段被过滤后 activeIndex 指错位/不亮
      const k = capsuleAnchors(pts, scale, knockout, anchored).findIndex(
        ({ index }) => index === seg.index,
      );
      segmentActive = k >= 0 ? k : null;
    }
  }
  // cursor 反馈：端点 = grab（拖拽重锚定）、段身 = 拖动方向（法向）的双向箭头；
  // 离开恢复模式默认
  let hoverCursor: string | null = null;
  if (endpointActive !== null) {
    hoverCursor = 'grab';
  } else if (hoverSegIndex >= 0) {
    const a = pts[hoverSegIndex]!;
    const b = pts[hoverSegIndex + 1]!;
    hoverCursor = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? 'ns-resize' : 'ew-resize';
  } else if (
    axisMessage &&
    lineType !== 'ELBOWED' &&
    nearestSegBody(pts, world, SEGMENT_BODY_TOLERANCE / scale)
  ) {
    hoverCursor = 'ns-resize'; // 轴消息线身：只给光标，不亮胶囊
  }
  return { endpointActive, segmentActive, hoverSegIndex, hoverCursor };
}
