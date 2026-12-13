import type { IRect } from '../../../common/geometry';
import { JOIN_DIRS, NODE_MARGIN, segmentIntersectsRect } from './lineGeometry';
import type { IPt, JoinDir } from './lineMathTypes';
import { MIN_ANCHOR_APPROACH, mergeCollinear, strictInInterior } from './lineRoute';

/**
 * pinned 折线正交保形（docs/03-render-and-interaction/connectors-and-routing.md）：
 * 用户手滑段/拐点后 `pinned: true`，锚定宿主移动时**只沿用户通道轴滑动**首末拐点、
 * 中间通道坐标原样保留；任一保形前提被破坏（斜段 / 首末段反向刺入 / 进入段短于
 * MIN_ANCHOR_APPROACH / 穿过宿主内部）则交回自动路由（调用方写 `pinned: false`）。
 *
 * 为什么不是「中间拐点整段冻结」：冻结会让首末段从旧锚点斜连到旧世界坐标
 * （橡皮筋斜线 + 中间段僵死），也不再有正交语义。纯函数、零 PIXI/零状态。
 */

/** 近零轴对齐容差：锚点浮点噪声与历史落库的亚像素偏差按轴对齐处理；超出即斜段
 *  （正交折线不允许斜连 → 回退自动路由）。 */
const AXIS_EPS = 0.5;

export interface IPinnedRouteInput {
  /** 当前落库点列（用户手滑结果） */
  pts: readonly IPt[];
  startAnchor: IPt | null;
  endAnchor: IPt | null;
  /** 已按宿主旋转量化后的世界轴出线方向（null = 该端未锚定/无 join） */
  startJoin: JoinDir | null;
  endJoin: JoinDir | null;
  /** 两端宿主的世界保守 AABB（rotatedRectBounds）；null = 该端不判穿模 */
  startNode: IRect | null;
  endNode: IRect | null;
}

export interface IPinnedRouteResult {
  /** `unpin === false` 时为保形结果；`true` 时内容不可用（调用方改走自动路由） */
  points: IPt[];
  unpin: boolean;
}

type Axis = 'h' | 'v';

/** 段轴向；两个容差内都成立时按竖段处理（近零长段随后被 mergeCollinear 清掉） */
function axisOf(a: IPt, b: IPt): Axis | null {
  if (Math.abs(b.x - a.x) <= AXIS_EPS) return 'v';
  if (Math.abs(b.y - a.y) <= AXIS_EPS) return 'h';
  return null;
}

function axisOfJoin(join: JoinDir): Axis {
  return JOIN_DIRS[join].x !== 0 ? 'h' : 'v';
}

/** 近零轴对齐 + 去共线：相邻段轴严格交替后，索引与通道归属才稳定；含斜段返回 null */
function normalize(pts: readonly IPt[]): IPt[] | null {
  const out: IPt[] = [{ ...pts[0]! }];
  for (let i = 1; i < pts.length; i++) {
    const prev = out[out.length - 1]!;
    const cur = { ...pts[i]! };
    const axis = axisOf(prev, cur);
    if (!axis) return null;
    if (axis === 'v') cur.x = prev.x;
    else cur.y = prev.y;
    out.push(cur);
  }
  return mergeCollinear(out);
}

/** 起点侧前缀：只动 P0 与 P1（P1→P2 的通道坐标不动）。返回 null = 结构不可保形 */
function rebuildHead(pts: IPt[], a0: Axis, input: IPinnedRouteInput): IPt[] | null {
  const p1 = pts[1]!;
  if (!input.startAnchor) return [{ ...pts[0]! }, { ...p1 }];
  const s = input.startAnchor;
  const join = input.startJoin;
  const jAxis = join ? axisOfJoin(join) : a0;
  if (jAxis === a0) {
    // 首段与出线方向同轴：沿通道轴滑动 P1 即恢复首段正交（通道坐标不动）
    return [{ ...s }, a0 === 'h' ? { x: p1.x, y: s.y } : { x: s.x, y: p1.y }];
  }
  if (!join) return null; // 不可达（join 缺省时 jAxis === a0）
  // 宿主旋转 90° 等：先沿 join 法向伸出走廊 stub，再垂直接入通道
  const dir = JOIN_DIRS[join];
  const s1 = { x: s.x + dir.x * NODE_MARGIN, y: s.y + dir.y * NODE_MARGIN };
  const corner = a0 === 'h' ? { x: p1.x, y: s1.y } : { x: s1.x, y: p1.y };
  return [{ ...s }, s1, corner];
}

/** 终点侧后缀：只动 P_{n-2} 与 P_{n-1}（P_{n-3}→P_{n-2} 的通道坐标不动） */
function rebuildTail(pts: IPt[], input: IPinnedRouteInput): IPt[] | null {
  const n = pts.length;
  const prev = pts[n - 2]!;
  const tail = pts[n - 1]!;
  if (!input.endAnchor) return [{ ...prev }, { ...tail }];
  const e = input.endAnchor;
  const aL = axisOf(prev, tail);
  if (!aL) return null;
  const join = input.endJoin;
  const jAxis = join ? axisOfJoin(join) : aL;
  if (jAxis === aL) {
    return [aL === 'h' ? { x: prev.x, y: e.y } : { x: e.x, y: prev.y }, { ...e }];
  }
  if (!join) return null; // 不可达（join 缺省时 jAxis === aL）
  const dir = JOIN_DIRS[join];
  const e1 = { x: e.x + dir.x * NODE_MARGIN, y: e.y + dir.y * NODE_MARGIN };
  const corner = aL === 'h' ? { x: prev.x, y: e1.y } : { x: e1.x, y: prev.y };
  return [corner, e1, { ...e }];
}

/** 结构重排：n=2 端点直连、n=3 单拐角按轴序重算、n>=4 起终两侧各吃两点 */
function rebuild(pts: IPt[], input: IPinnedRouteInput): IPt[] | null {
  const n = pts.length;
  const s = input.startAnchor ?? pts[0]!;
  const e = input.endAnchor ?? pts[n - 1]!;
  if (n === 2) return [{ ...s }, { ...e }];
  if (n === 3) {
    const a0 = axisOf(pts[0]!, pts[1]!);
    const a1 = axisOf(pts[1]!, pts[2]!);
    if (a0 === 'h' && a1 === 'v') return [{ ...s }, { x: e.x, y: s.y }, { ...e }];
    if (a0 === 'v' && a1 === 'h') return [{ ...s }, { x: s.x, y: e.y }, { ...e }];
    return null;
  }
  const a0 = axisOf(pts[0]!, pts[1]!);
  const a1 = axisOf(pts[1]!, pts[2]!);
  if (!a0 || !a1 || a0 === a1) return null;
  const head = rebuildHead(pts, a0, input);
  const tail = rebuildTail(pts, input);
  if (!head || !tail) return null;
  // 起点只吃 0..1、终点只吃 n-2..n-1：中间用户通道 P2..P_{n-3} 逐字节保留
  return [...head, ...pts.slice(2, n - 2), ...tail];
}

/** 首段是否从锚点沿 join 法向离开（点积 > 0 且不短于最短进入段） */
function leavesAlong(a: IPt, b: IPt, join: JoinDir): boolean {
  const dir = JOIN_DIRS[join];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dx * dir.x + dy * dir.y > 0 && Math.hypot(dx, dy) >= MIN_ANCHOR_APPROACH;
}

/** 末段反向量（锚点 → 前一拐点）是否沿 join 法向（同一判据镜像） */
function approachesFrom(tail: IPt, prev: IPt, join: JoinDir): boolean {
  return leavesAlong(tail, prev, join);
}

/** 结果校验：正交 / 首末段沿 join 法向且不短于下限 / 不穿过两端宿主内部 */
function validate(points: IPt[], input: IPinnedRouteInput): IPinnedRouteResult {
  const pts = mergeCollinear(points);
  const last = pts.length - 1;
  if (pts.length < 2) return { points: pts, unpin: true };
  for (let i = 0; i + 1 < pts.length; i++) {
    if (!axisOf(pts[i]!, pts[i + 1]!)) return { points: pts, unpin: true };
  }
  if (input.startAnchor && input.startJoin && !leavesAlong(pts[0]!, pts[1]!, input.startJoin)) {
    return { points: pts, unpin: true };
  }
  if (
    input.endAnchor &&
    input.endJoin &&
    !approachesFrom(pts[last]!, pts[last - 1]!, input.endJoin)
  ) {
    return { points: pts, unpin: true };
  }
  // 穿模判定与走廊过滤同源：首/末段对各自节点在「锚点严格位于世界 AABB 内部」时
  // 豁免（旋转宿主的真实边中点落在保守外接矩形里）
  const bounds: Array<{ rect: IRect; first: boolean; last: boolean }> = [];
  if (input.startNode) bounds.push({ rect: input.startNode, first: true, last: false });
  if (input.endNode) bounds.push({ rect: input.endNode, first: false, last: true });
  for (const { rect, first, last: lastNode } of bounds) {
    const exemptFirst = first && strictInInterior(pts[0]!, rect);
    const exemptLast = lastNode && strictInInterior(pts[last]!, rect);
    for (let i = 0; i + 1 < pts.length; i++) {
      if (i === 0 && exemptFirst) continue;
      if (i + 1 === last && exemptLast) continue;
      if (segmentIntersectsRect(pts[i]!, pts[i + 1]!, rect)) return { points: pts, unpin: true };
    }
  }
  return { points: pts, unpin: false };
}

/**
 * pinned 折线正交保形求解（docs/03-render-and-interaction/connectors-and-routing.md）：
 * 成功 = 全段轴对齐、通道坐标保留、首末段沿 join 法向且不穿宿主；失败 = `unpin`，
 * 由调用方改走 `routeAnchoredElbow` 并在落库时同写 `pinned: false`。
 */
export function routePinnedElbow(input: IPinnedRouteInput): IPinnedRouteResult {
  const raw = input.pts.map((p) => ({ ...p }));
  if (raw.length < 2) return { points: raw, unpin: true };
  const normalized = normalize(raw);
  if (!normalized) return { points: raw, unpin: true };
  const rebuilt = rebuild(normalized, input);
  if (!rebuilt) return { points: normalized, unpin: true };
  return validate(rebuilt, input);
}
