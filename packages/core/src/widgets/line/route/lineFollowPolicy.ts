import {
  rectsIntersect,
  rotatedRectBounds,
  type IHostGeom,
  type IRect,
} from '../../../common/geometry';
import type { IWidgetData } from '../../../types';
import { isRouteObstacle } from '../../../traits/connectionPolicyTrait';
import { flipOppositeJoins } from './lineJoinFlip';
import { OBSTACLE_PAD } from './lineRoute';
import type { JoinDir } from './lineMathTypes';
import { normalizeLinePoints } from '../linePoints';

/**
 * 锚定跟随的路由策略（docs/03-render-and-interaction/connectors-and-routing.md）：对向锚边
 * 翻面资格、pinned 穿模屏障、第三方障碍被动避障的查询口径。纯函数（宿主语义面由调用方
 * 以 blocked 布尔外置），与 LineAnchorFollow 的编排分开，便于单测与体积控制。
 */

/** 连线锚定字段的窄面（与 ILineAnchorData 结构相容，route 域不依赖 draw 域） */
export interface ILineFollowData {
  lineType: string;
  pinned: boolean;
  startNodeId: string | null;
  endNodeId: string | null;
  startJoin: JoinDir | null;
  endJoin: JoinDir | null;
  startPort?: number;
  endPort?: number;
}

/**
 * 对向锚边方位反转的翻面结果：仅在「ELBOWED ∧ 非 pinned ∧ 双端锚定且不同节点 ∧
 * 无显式 port ∧ 两端宿主都不是轴宿主/分支节点」时翻面（hostBlocked 由调用方按
 * 宿主类型语义算好）。返回 null = 维持原 join。
 */
export function oppositeJoinFlip(
  data: ILineFollowData,
  startGeom: IHostGeom | null,
  endGeom: IHostGeom | null,
  hostBlocked: boolean,
): { startJoin: JoinDir; endJoin: JoinDir } | null {
  if (hostBlocked) return null;
  if (data.lineType !== 'ELBOWED' || data.pinned) return null;
  if (!data.startNodeId || !data.endNodeId || data.startNodeId === data.endNodeId) return null;
  if (!data.startJoin || !data.endJoin) return null;
  if (data.startPort !== undefined || data.endPort !== undefined) return null;
  if (!startGeom || !endGeom) return null;
  return flipOppositeJoins(
    rotatedRectBounds(startGeom.rect, startGeom.rotation),
    rotatedRectBounds(endGeom.rect, endGeom.rotation),
    data.startJoin,
    data.endJoin,
  );
}

/** 分支节点（菱形 / BPMN 网关）：自动翻面会改写出线方向、破坏条件分支语义。
 *  模型缺失按「是分支」保守处理（不翻面）。 */
export function isBranchNodeData(data: IWidgetData | undefined): boolean {
  if (!data) return true;
  if (data.type === 'SHAPE') return data.shapeType === 'diamond';
  if (data.type === 'SYMBOL') return data.symbol.startsWith('bpmn-gateway-');
  return false;
}

/** pinned 穿模判定的宿主屏障矩形：声明 isRouteObstacle() === false 的件（轴宿主 /
 *  无填充标注）包围盒不是实体，自消息环本就绕轴走——不参与判穿模。 */
export function pinnedBarrierRect(
  vm: object | null | undefined,
  geom: IHostGeom | null,
): IRect | null {
  if (!geom) return null;
  if (vm && !isRouteObstacle(vm)) return null;
  return rotatedRectBounds(geom.rect, geom.rotation);
}

/** 被动避障资格：非 pinned 的已锚定 ELBOWED 折线（自环/自由线无第三方绕行语义） */
export function passiveEligible(data: ILineFollowData): boolean {
  if (data.lineType !== 'ELBOWED' || data.pinned) return false;
  if (!data.startNodeId && !data.endNodeId) return false;
  return data.startNodeId !== data.endNodeId;
}

/** 移动件作为第三方障碍的当帧 AABB；null = 不参与（无 VM / 线笔 / 无填充标注等豁免件） */
export function routeObstacleRect(
  vm: { readonly type: string },
  geom: IHostGeom | null,
): IRect | null {
  if (vm.type === 'LINE' || vm.type === 'PEN') return null;
  if (!isRouteObstacle(vm)) return null;
  if (!geom) return null;
  return rotatedRectBounds(geom.rect, geom.rotation);
}

/** 避障查询盒（与 collectRouteObstacles 同口径）：折线两端点外扩 OBSTACLE_PAD */
export function obstacleQueryBox(points: ReadonlyArray<[number, number]>): IRect {
  const safe = normalizeLinePoints(points);
  const a = safe[0];
  const b = safe[safe.length - 1];
  if (!a || !b) return { x: 0, y: 0, width: 0, height: 0 };
  return {
    x: Math.min(a[0], b[0]) - OBSTACLE_PAD,
    y: Math.min(a[1], b[1]) - OBSTACLE_PAD,
    width: Math.abs(b[0] - a[0]) + OBSTACLE_PAD * 2,
    height: Math.abs(b[1] - a[1]) + OBSTACLE_PAD * 2,
  };
}

/** 与查询盒相交的移动障碍（被动避障要并入当帧避障集合的那些） */
export function hitMovingObstacles(box: IRect, moving: readonly IRect[]): IRect[] {
  return moving.filter((r) => rectsIntersect(r, box));
}

/**
 * 被动避障是否需要重算（便宜预筛）：
 * - 已是多点绕行形态（> 2 点）→ 必须重算：挡路件可能刚让开，只有重算才能恢复直通；
 * - 直线形态 → 仅当移动件进入端点外扩查询盒才可能改变路由（否则零成本跳过）。
 * 直线本身也判一遍的成本远低于一次 routeElbow（并保证「移开恢复直通」不被漏掉）。
 */
export function shouldRecheckPassiveRoute(
  points: ReadonlyArray<[number, number]>,
  movingObstacles: readonly IRect[],
): boolean {
  if (movingObstacles.length === 0) return false;
  const safe = normalizeLinePoints(points);
  if (safe.length === 0) return false;
  if (safe.length > 2) return true;
  return hitMovingObstacles(obstacleQueryBox(safe), movingObstacles).length > 0;
}
