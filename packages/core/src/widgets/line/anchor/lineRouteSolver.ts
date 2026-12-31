import { rectsIntersect, type IHostGeom, type IRect } from '../../../common/geometry';
import type { IDataEngineService, IVmEngineService } from '../../../types';
import type { ILineAnchorData } from '../draw/lineQuickAddService';
import {
  anchorOf,
  quantizeJoin,
  r2,
  routePinnedElbow,
  type IPt,
  type JoinDir,
} from '../route/lineMath';
import { routeAnchoredElbow } from '../route/lineRoute';
import { toPoints } from '../route/linePath';
import {
  isBranchNodeData,
  obstacleQueryBox,
  oppositeJoinFlip,
  passiveEligible,
  pinnedBarrierRect,
  shouldRecheckPassiveRoute,
} from '../route/lineFollowPolicy';
import type { ISelfLoopSpans } from '../route/lineSelfLoopSpan';
import { isAxisHost } from './lineAxisAnchor';
import { EMPTY_PORT_SLOTS, type IEdgePortSlots } from './linePortSpread';

/**
 * 单线重算（docs/03-render-and-interaction/connectors-and-routing.md）：pinned 正交保形、
 * 自动正交路由、对向锚边翻面与第三方障碍被动避障。无状态函数 + 显式依赖面
 * （引擎/VM 查询 + 探针回调），由 LineAnchorFollow 在预览与落库两条路径上共用；
 * 编排（何时重算、写不写模型、刷新探针）留在 Follow 类。
 */

/** 单线重算结果：points 之外还要带回「是否放弃 pinned 保形」与「宿主方位反转后的 join」 */
export interface ILineRouteOutcome {
  points: Array<[number, number]>;
  /** true = 本次落库同时复位 pinned（保形失败回退自动路由 / 切回折线）；预览期只换视觉 */
  unpin: boolean;
  /** 对向锚边方位反转 → 落库期同写 startJoin/endJoin；预览期只在内存用 */
  joins: { startJoin: JoinDir; endJoin: JoinDir } | null;
}

/** 移动中的第三方障碍：id + 当帧权威世界 AABB（预览几何 / 落库 geom，非 VM 滞后投影） */
export interface IMovingObstacle {
  readonly id: string;
  readonly rect: IRect;
}

export interface ILineRouteDeps {
  readonly engine: IDataEngineService;
  readonly vmEngine: IVmEngineService;
  /** ELBOWED 重路由的第三方避障集合（E2E 探针 recentObstacles） */
  readonly onObstacles: (obstacles: IRect[]) => void;
}

/** 落库/预览同口径：浮点噪声不落库 */
function toR2Points(pts: readonly IPt[]): Array<[number, number]> {
  return pts.map((p) => [r2(p.x), r2(p.y)] as [number, number]);
}

/** 端点锚点单源：vm.getAnchorPoint（ShapeVm 覆写为轮廓交点；预览感知）
 *  ——vm 缺失（桩/极端时序）回退 bbox anchorOf(geom)，t 缺省 0.5 = 边中点
 *  （docs/04-widgets-and-diagrams/flowchart.md 第 3 层：不再直接调 anchorOf） */
function anchorOfNode(
  deps: ILineRouteDeps,
  nodeId: string | null,
  geom: IHostGeom | null,
  join: JoinDir | null,
  t: number,
): IPt | null {
  if (!join) return null;
  if (!geom) return null;
  const vm = nodeId ? deps.vmEngine.getVmById(nodeId) : null;
  if (vm) return vm.getAnchorPoint(join, t, geom ?? undefined);
  return anchorOf(geom.rect, join, geom.rotation, t);
}

/** 分支节点判定（菱形 / BPMN 网关）：模型缺失按「是分支」保守处理（不翻面） */
function isBranchHost(deps: ILineRouteDeps, id: string): boolean {
  return isBranchNodeData(deps.engine.getModelById(id)?.toJSON());
}

/**
 * 对向锚边方位反转（docs/03-render-and-interaction/connectors-and-routing.md）：宿主互换
 * 左右/上下后旧 join 会绕一大圈。策略本体在 lineFollowPolicy；这里补宿主语义面——
 * 轴宿主（时序图消息）、分支节点（菱形 / BPMN 网关的出线方向是语义面）、显式 port。
 */
function flipJoins(
  deps: ILineRouteDeps,
  data: ILineAnchorData,
  startGeom: IHostGeom | null,
  endGeom: IHostGeom | null,
): { startJoin: JoinDir; endJoin: JoinDir } | null {
  let hostBlocked = data.startPort !== undefined || data.endPort !== undefined;
  if (!hostBlocked && data.startNodeId && data.endNodeId) {
    const startVm = deps.vmEngine.getVmById(data.startNodeId);
    const endVm = deps.vmEngine.getVmById(data.endNodeId);
    hostBlocked =
      !startVm ||
      !endVm ||
      isAxisHost(startVm) ||
      isAxisHost(endVm) ||
      isBranchHost(deps, data.startNodeId) ||
      isBranchHost(deps, data.endNodeId);
  }
  return oppositeJoinFlip(data, startGeom, endGeom, hostBlocked);
}

/** pinned 穿模屏障的 VM 查询面：pinnedBarrierRect 只关心 isRouteObstacle 探针 */
function pinnedBarrier(
  deps: ILineRouteDeps,
  nodeId: string | null,
  geom: IHostGeom | null,
): IRect | null {
  return pinnedBarrierRect(nodeId ? deps.vmEngine.getVmById(nodeId) : null, geom);
}

/**
 * 自动路由（ELBOWED 的非 pinned 分支 / pinned 保形回退 / 第三方障碍被动重算共用）：
 * 两端锚点 + 宿主避让（世界 AABB）+ 对向锚边翻面；extraObstacles = 调用方已知的当帧
 * 障碍（预览期空间索引格滞后，被拖动件要靠它补进避障集合）；obstacleOverrides =
 * 同一批件的 id → 权威 AABB 覆盖（索引里仍带着旧投影时按覆盖矩形判避让）。
 * passed* = 只对被跟随端重贴锚点时的宿主几何（另一端的旧点即它的当前锚点，不重算——
 * 避免 r2 落库值与锚点精确值之间的微差造成幻影写）；翻面时两端锚点都必须按新 join
 * 重取（另一端虽未移动，锚点落到了另一条边上）。
 */
function autoRoute(
  deps: ILineRouteDeps,
  data: ILineAnchorData & { id: string },
  geoms: {
    passedStart: IHostGeom | null;
    passedEnd: IHostGeom | null;
    start: IHostGeom | null;
    end: IHostGeom | null;
  },
  loops: ISelfLoopSpans,
  extraObstacles: IRect[] = [],
  obstacleOverrides?: ReadonlyMap<string, IRect | null>,
  portSlots: IEdgePortSlots = EMPTY_PORT_SLOTS,
): ILineRouteOutcome {
  const joins = flipJoins(deps, data, geoms.start, geoms.end);
  const startJoin = joins?.startJoin ?? data.startJoin;
  const endJoin = joins?.endJoin ?? data.endJoin;
  // 翻面后锚边已换到对侧，翻面前按旧 join 算出的动态槽位作废（显式 port 仍优先）
  const startT = data.startPort ?? (joins ? 0.5 : (portSlots.startPort.get(data.id) ?? 0.5));
  const endT = data.endPort ?? (joins ? 0.5 : (portSlots.endPort.get(data.id) ?? 0.5));
  const startAnchor = anchorOfNode(
    deps,
    data.startNodeId,
    geoms.passedStart ?? (joins ? geoms.start : null),
    startJoin,
    startT,
  );
  const endAnchor = anchorOfNode(
    deps,
    data.endNodeId,
    geoms.passedEnd ?? (joins ? geoms.end : null),
    endJoin,
    endT,
  );
  const pts = toPoints(data.points);
  const route = routeAnchoredElbow({
    vmEngine: deps.vmEngine,
    start: startAnchor ?? pts[0]!,
    startNodeId: data.startNodeId,
    startJoin,
    startGeom: geoms.start,
    end: endAnchor ?? pts[pts.length - 1]!,
    endNodeId: data.endNodeId,
    endJoin,
    endGeom: geoms.end,
    selfLoopSpan: () => loops.selfLoopSpan.get(data.id),
    extraObstacles,
    obstacleOverrides,
    onObstacles: deps.onObstacles,
  });
  return { points: toR2Points(route), unpin: data.pinned, joins };
}

/**
 * 单线重算单源（锚定跟随的预览与落库共用）：STRAIGHT 只换锚定端点；ELBOWED 先试
 * pinned 正交保形，保形前提被破坏（首末段反向刺入 / 进入段过短 / 穿模 / 原点列含斜段）
 * 则落回自动路由并带 `unpin`。startGeom/endGeom 传 null = 该端不重锚（保持现点）。
 */
export function computeLineRoute(
  deps: ILineRouteDeps,
  data: ILineAnchorData & { id: string },
  startGeom: IHostGeom | null,
  endGeom: IHostGeom | null,
  loops: ISelfLoopSpans,
  portSlots: IEdgePortSlots = EMPTY_PORT_SLOTS,
): ILineRouteOutcome | null {
  if (!startGeom && !endGeom) return null;
  // 有效沿边参数：显式 port 优先；其次同边自动分散槽位；缺省 0.5
  const startT = data.startPort ?? portSlots.startPort.get(data.id) ?? 0.5;
  const endT = data.endPort ?? portSlots.endPort.get(data.id) ?? 0.5;
  const pts = toPoints(data.points);

  if (data.lineType !== 'ELBOWED') {
    // STRAIGHT：只替换锚定端点（既有语义；θ 感知——锚点随边旋转）
    if (startGeom && data.startJoin) {
      const a = anchorOfNode(deps, data.startNodeId, startGeom, data.startJoin, startT);
      if (a) pts[0] = { x: a.x, y: a.y };
    }
    if (endGeom && data.endJoin) {
      const b = anchorOfNode(deps, data.endNodeId, endGeom, data.endJoin, endT);
      if (b) pts[pts.length - 1] = { x: b.x, y: b.y };
    }
    return { points: toR2Points(pts), unpin: false, joins: null };
  }

  // 两端几何：被跟随端用传入的预览/落库几何，另一端回退到 vm 当前值
  // （join 量化、避让、pinned 穿模判定都要两侧矩形）
  const resolveGeom = (id: string | null, fallback: IHostGeom | null): IHostGeom | null =>
    fallback ?? (id ? (deps.vmEngine.getVmById(id)?.getHostGeom() ?? null) : null);
  const startGeomR = resolveGeom(data.startNodeId, startGeom);
  const endGeomR = resolveGeom(data.endNodeId, endGeom);
  // 锚点只对被跟随端重贴（另一端的旧点已是它的当前锚点），与既有跟随口径一致
  const startAnchor = anchorOfNode(deps, data.startNodeId, startGeom, data.startJoin, startT);
  const endAnchor = anchorOfNode(deps, data.endNodeId, endGeom, data.endJoin, endT);

  if (data.pinned) {
    // 用户手滑段锁定（waypoint）：正交保形——两端重贴锚点、用户手滑的中间通道
    // 坐标逐字节不动；保形前提被破坏则落回自动路由，由调用方同写 pinned:false
    const pinned = routePinnedElbow({
      pts,
      startAnchor,
      endAnchor,
      startJoin:
        data.startJoin && startGeomR
          ? quantizeJoin(data.startJoin, startGeomR.rotation)
          : data.startJoin,
      endJoin:
        data.endJoin && endGeomR ? quantizeJoin(data.endJoin, endGeomR.rotation) : data.endJoin,
      startNode: pinnedBarrier(deps, data.startNodeId, startGeomR),
      endNode: pinnedBarrier(deps, data.endNodeId, endGeomR),
    });
    if (!pinned.unpin) return { points: toR2Points(pinned.points), unpin: false, joins: null };
  }

  // ELBOWED：全路径重路由（两端锚点 + 两端节点避让；对向锚边方位反转时翻面）
  return autoRoute(
    deps,
    data,
    { passedStart: startGeom, passedEnd: endGeom, start: startGeomR, end: endGeomR },
    loops,
    [],
    undefined,
    portSlots,
  );
}

/**
 * 第三方障碍被动避障（预览/落库同源）：移动件不是本线端点、但挡进避障查询盒时，
 * 把它的当帧 AABB 并入避障集合重算。查询盒与 collectRouteObstacles 同口径。
 * 移动件统一走 obstacleOverrides（id → 权威 AABB）：空间索引里可能还带着旧位置的
 * VM 投影，只靠 extraObstacles 会让「移开障碍」在急切相拉不直、微任务相再拉一次。
 */
export function computeObstacleRoute(
  deps: ILineRouteDeps,
  data: ILineAnchorData & { id: string },
  moving: readonly IMovingObstacle[],
  loops: ISelfLoopSpans,
): ILineRouteOutcome | null {
  if (!passiveEligible(data)) return null;
  const rects = moving.map((m) => m.rect);
  if (!shouldRecheckPassiveRoute(data.points, rects)) return null;
  const box = obstacleQueryBox(data.points);
  // 覆盖覆盖全部移动件（索引若仍返回旧位置候选，按覆盖矩形判避让）；
  // 补入只取真正进入查询盒的那些（索引格尚未包含新位置时由它兜底）
  const overrides = new Map<string, IRect | null>(moving.map((m) => [m.id, m.rect]));
  const extras = rects.filter((r) => rectsIntersect(r, box));
  // 端点都没动：锚点保持现点，但宿主几何仍要给出（join 量化 / 自环 / 穿模判定同源）
  const geomOf = (id: string | null): IHostGeom | null =>
    id ? (deps.vmEngine.getVmById(id)?.getHostGeom() ?? null) : null;
  return autoRoute(
    deps,
    data,
    {
      passedStart: null,
      passedEnd: null,
      start: geomOf(data.startNodeId),
      end: geomOf(data.endNodeId),
    },
    loops,
    extras,
    overrides,
  );
}
