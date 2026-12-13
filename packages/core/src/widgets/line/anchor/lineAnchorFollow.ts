import { Disposable } from '../../../base/disposable';
import { rotatedRectBounds, type IHostGeom, type IRect } from '../../../common/geometry';
import type { IDataEngineService, ISelectorService, IVmEngineService } from '../../../types';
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
import type { LineVm } from '../lineVm';
import type { ILineAnchorData } from '../draw/lineQuickAdd';
import {
  collectLineDatas,
  computeSelfLoopSpans,
  type ISelfLoopSpans,
} from '../route/lineSelfLoopSpan';

/** points 内容级同值判定（reattach 幂等守卫） */
function samePoints(a: Array<[number, number]>, b: Array<[number, number]>): boolean {
  return a.length === b.length && a.every((p, i) => p[0] === b[i]![0] && p[1] === b[i]![1]);
}

/** 单线重算结果：points 之外还要带回「是否放弃 pinned 保形」与「宿主方位反转后的 join」 */
interface IRouteOutcome {
  points: Array<[number, number]>;
  /** true = 本次落库同时复位 pinned（保形失败回退自动路由 / 切回折线）；预览期只换视觉 */
  unpin: boolean;
  /** 对向锚边方位反转 → 落库期同写 startJoin/endJoin；预览期只在内存用 */
  joins: { startJoin: JoinDir; endJoin: JoinDir } | null;
}

/** 落库/预览同口径：浮点噪声不落库 */
function toR2Points(pts: readonly IPt[]): Array<[number, number]> {
  return pts.map((p) => [r2(p.x), r2(p.y)] as [number, number]);
}

/**
 * 连线锚定跟随协作者（自 lineService 拆出）：
 * 「模型 → 路由」域——锚定节点变化时线的重算（写模型 reattach / 切型重路由
 * rerouteLine）、拖拽预览期视觉跟随（previewFollow 零模型写）、锚定形状被删
 * 的解绑（unbindFrom）。无手势会话状态，依赖全注入，无 host 回调。
 */

export class LineAnchorFollow extends Disposable {
  /** 探针：最后一帧预览路由（E2E 断言拖动中跟随） */
  private previewFollowLast: Array<[number, number]> | null = null;

  /** 探针：最近一次 ELBOWED 重路由的第三方避障集合（docs/04-widgets-and-diagrams/flowchart.md
   *  §8.2/§14——E2E 断言避障真的生效；null = 未触发重路由）。字段名走中性
   *  recentObstacles——探针路径名（debugSnapshot 的 lastRouteObstacles 键）
   *  只允许存在于 dev 入口，生产产物零残留（check-debug-bundle 扫描） */
  private recentObstacles: IRect[] | null = null;

  constructor(
    private readonly engine: IDataEngineService,
    private readonly vmEngine: IVmEngineService,
    private readonly selector: ISelectorService,
  ) {
    super();
  }

  get previewFollowDebug(): Array<[number, number]> | null {
    return this.previewFollowLast;
  }

  get routeObstaclesProbe(): IRect[] | null {
    return this.recentObstacles;
  }

  /** 解绑：线的 startNodeId/endNodeId 指向被删形状 → 置 null（points 不动）。
   *  删线（非删形状）时全量重排（B 后无端口让位；samePoints 零写）——刚解绑的
   *  悬空线跳过（「解绑保持原位」契约，lineEndpoint E2E 锁 points 逐字节不变） */
  unbindFrom(ids: string[]): void {
    const removed = new Set(ids);
    const patched = new Set<string>();
    for (const vm of this.vmEngine.getAllVms()) {
      if (vm.type !== 'LINE' || removed.has(vm.id)) continue;
      const model = this.engine.getModelById(vm.id);
      if (!model) continue;
      const data = model.toJSON() as unknown as ILineAnchorData;
      const patch: Record<string, unknown> = {};
      if (data.startNodeId && removed.has(data.startNodeId)) {
        patch.startNodeId = null;
        patch.startJoin = null;
      }
      if (data.endNodeId && removed.has(data.endNodeId)) {
        patch.endNodeId = null;
        patch.endJoin = null;
      }
      if (Object.keys(patch).length > 0) {
        model.update(patch as never);
        patched.add(vm.id);
      }
    }
    this.respreadLines((id) => patched.has(id) || removed.has(id));
  }

  /** 节点移动时重算关联线（由组合根在 vm onStateChanged$ 上调用）。
   *  宿主几何 = IHostGeom（局部矩形 + θ，docs/03-render-and-interaction/selection-and-transform.md——旋转宿主锚点随边中点转） */
  reattach(nodeId: string, geom: IHostGeom): void {
    // 同边多线已改单点引出（B）；这里只算自环嵌套档
    const loops = this.selfLoopSpans();
    for (const vm of this.vmEngine.getAllVms()) {
      if (vm.type !== 'LINE') continue;
      const model = this.engine.getModelById(vm.id);
      if (!model) continue;
      const data = model.toJSON() as unknown as ILineAnchorData;
      const outcome = this.routeLinePoints(
        data,
        data.startNodeId === nodeId ? geom : null,
        data.endNodeId === nodeId ? geom : null,
        loops,
      );
      // points 同值跳过（内容级——数组引用永不相等，Object.is 跳过失效）：
      // 几何命令（对齐/分布）在事务后急切 reattach，onStateChanged$ 微任务相
      // 会以相同输入重入——不拦会写出幻影事务（视觉无变化却多吃一步 undo）
      if (outcome) this.writeOutcome(model, data, outcome);
    }
  }

  /**
   * 线集合拓扑变化后的全量重排：新建落定（settle → onSettled）与删线
   * （unbindFrom 尾）时对所有仍在锚定的线按单源路由（避障/自环/pinned）重算。
   * 同边多线已改默认 0.5 单点（B），这里不再有端口让位；samePoints
   * 守卫保证无位移的线零写入（无幻影事务）。skip = 不参与者（刚解绑的悬空线等）。
   */
  private respreadLines(skip: (id: string) => boolean): void {
    const loops = this.selfLoopSpans();
    for (const vm of this.vmEngine.getAllVms()) {
      if (vm.type !== 'LINE' || skip(vm.id)) continue;
      const model = this.engine.getModelById(vm.id);
      if (!model) continue;
      const data = model.toJSON() as unknown as ILineAnchorData;
      if (!data.startNodeId && !data.endNodeId) continue; // 纯自由线无锚定语义
      const startGeom = data.startNodeId
        ? (this.vmEngine.getVmById(data.startNodeId)?.getHostGeom() ?? null)
        : null;
      const endGeom = data.endNodeId
        ? (this.vmEngine.getVmById(data.endNodeId)?.getHostGeom() ?? null)
        : null;
      const outcome = this.routeLinePoints(data, startGeom, endGeom, loops);
      if (outcome) this.writeOutcome(model, data, outcome);
    }
  }

  /** 拉线落定重排入口（LineDrawSession.onSettled → LineService）：settle 事务
   *  关闭前调用——重排写入并入创建事务 = 加线让位一步撤销 */
  reattachAll(): void {
    this.respreadLines(() => false);
  }

  /** 单线按锚点重算（轴消息平移后的兜底重算，docs/04-widgets-and-diagrams/sequence-diagram.md——
   *  激活条的条边让位接入后由它生效；samePoints 守卫 = 无变化零写入）。宿主几何
   *  取 vm 当前值（respreadLines 同式）；未锚定的线不算 */
  refreshLine(id: string): void {
    const model = this.engine.getModelById(id);
    if (!model) return;
    const data = model.toJSON() as unknown as ILineAnchorData & { id: string };
    if (!data.startNodeId && !data.endNodeId) return;
    const geomOf = (nodeId: string | null): IHostGeom | null =>
      nodeId ? (this.vmEngine.getVmById(nodeId)?.getHostGeom() ?? null) : null;
    const outcome = this.routeLinePoints(
      data,
      geomOf(data.startNodeId),
      geomOf(data.endNodeId),
      this.selfLoopSpans(),
    );
    if (outcome) this.writeOutcome(model, data, outcome);
  }

  /**
   * 拖拽预览期的连线实时跟随（docs/03-render-and-interaction/connectors-and-routing.md；用户实测「拖动中连线掉在原地、
   * 松手才跳」）：对锚定于被拖控件的线按**预览宿主几何**（getHostGeom
   * 对预览位置/旋转敏感）重算路由，仅视觉重绘不写模型（docs/01-architecture/overview.md 铁律 4——手势期零
   * Yjs 写）；松手落库触发既有 reattach 写真值并覆盖预览。
   * 移动集合 = `selector.previewIds`（拖拽会话的级联展开全集）——拖容器时子元素
   * 的连线必须跟着预览，只看 selected$ 会只拿到容器本身、子元素连线掉在原地；
   * 旋转/缩放等无拖拽会话的通道 previewIds 为空，回退选区。
   * 每帧 O(线数) toJSON——线多时换邻接线反查表（docs/03-render-and-interaction/performance.md 预留）。
   */
  readonly previewFollow = (): void => {
    const seeds =
      this.selector.previewIds && this.selector.previewIds.length > 0
        ? this.selector.previewIds
        : this.selector.selected$.value;
    const moving = new Set(seeds);
    if (moving.size === 0) return;
    // 激活条拖动 = 其生命线的锚点在变（条边让位，§4.1 宿主探针）：把探针给出的宿主
    // 并入「移动宿主集」——锚定其上的消息按条边预览。缺省探针（无）= 既有行为
    for (const id of moving) {
      for (const host of this.vmEngine.getVmById(id)?.anchorFollowHosts?.() ?? []) {
        moving.add(host);
      }
    }
    this.previewFollowLast = null;
    const loops = this.selfLoopSpans();
    for (const lvm of this.vmEngine.getAllVms()) {
      if (lvm.type !== 'LINE') continue;
      const model = this.engine.getModelById(lvm.id);
      if (!model) continue;
      const data = model.toJSON() as unknown as ILineAnchorData;
      const startMoving = !!data.startNodeId && moving.has(data.startNodeId);
      const endMoving = !!data.endNodeId && moving.has(data.endNodeId);
      if (!startMoving && !endMoving) continue;
      const startGeom = startMoving
        ? (this.vmEngine.getVmById(data.startNodeId!)?.getHostGeom() ?? null)
        : null;
      const endGeom = endMoving
        ? (this.vmEngine.getVmById(data.endNodeId!)?.getHostGeom() ?? null)
        : null;
      const outcome = this.routeLinePoints(data, startGeom, endGeom, loops);
      if (outcome) {
        (lvm as LineVm).previewRoute(outcome.points.map((p) => ({ x: p[0], y: p[1] })));
        this.previewFollowLast = outcome.points; // 探针：最后一帧预览路由（E2E 断言拖动中跟随）
      }
    }
  };

  /**
   * 按两端锚定状态重算折线（reattach 写模型 / previewFollow 走视觉的共用核心）。
   * startGeom/endGeom 传 null = 该端不重锚（保持现点）；避让节点用世界 AABB
   * （rotatedRectBounds——旋转宿主保守外接，docs/03-render-and-interaction/selection-and-transform.md 降级口径）。未锚定返回 null。
   */
  /** 端点锚点单源：vm.getAnchorPoint（ShapeVm 覆写为轮廓交点，G-04；预览感知）
   *  ——vm 缺失（桩/极端时序）回退 bbox anchorOf(geom)，t 缺省 0.5 = 边中点
   *  （docs/04-widgets-and-diagrams/flowchart.md 第 3 层：不再直接调 anchorOf） */
  private anchorOfNode(
    nodeId: string | null,
    geom: IHostGeom | null,
    join: JoinDir | null,
    t: number,
  ): IPt | null {
    if (!join) return null;
    if (!geom) return null;
    const vm = nodeId ? this.vmEngine.getVmById(nodeId) : null;
    if (vm) return vm.getAnchorPoint(join, t, geom ?? undefined);
    return anchorOf(geom.rect, join, geom.rotation, t);
  }

  /**
   * 同边自环嵌套档（docs/04-widgets-and-diagrams/flowchart.md）——算法本体在
   * lineSelfLoopSpan（§23 <400 铁律；纯函数域供绘制/端点预览共享同源分配，
   * 预览不传自环档会出现「拖拽中内环、松手跳外环」）。同边多线
   * 自动错开已取消（决策 B：默认 0.5 单点，显式 port 手动分开）。
   */
  private selfLoopSpans(): ISelfLoopSpans {
    return computeSelfLoopSpans(collectLineDatas(this.engine, this.vmEngine));
  }

  private routeLinePoints(
    data: ILineAnchorData & { id: string },
    startGeom: IHostGeom | null,
    endGeom: IHostGeom | null,
    loops: ISelfLoopSpans,
  ): IRouteOutcome | null {
    if (!startGeom && !endGeom) return null;
    // 有效沿边参数：显式 port 优先；缺省 0.5（单点引出， B）
    const startT = data.startPort ?? 0.5;
    const endT = data.endPort ?? 0.5;
    const pts = toPoints(data.points);

    if (data.lineType !== 'ELBOWED') {
      // STRAIGHT：只替换锚定端点（既有语义；θ 感知——锚点随边旋转）
      if (startGeom && data.startJoin) {
        const a = this.anchorOfNode(data.startNodeId, startGeom, data.startJoin, startT);
        if (a) pts[0] = { x: a.x, y: a.y };
      }
      if (endGeom && data.endJoin) {
        const b = this.anchorOfNode(data.endNodeId, endGeom, data.endJoin, endT);
        if (b) pts[pts.length - 1] = { x: b.x, y: b.y };
      }
      return { points: toR2Points(pts), unpin: false, joins: null };
    }

    // 两端几何：被跟随端用传入的预览/落库几何，另一端回退到 vm 当前值
    // （join 量化、避让、pinned 穿模判定都要两侧矩形）
    const resolveGeom = (id: string | null, fallback: IHostGeom | null): IHostGeom | null =>
      fallback ?? (id ? (this.vmEngine.getVmById(id)?.getHostGeom() ?? null) : null);
    const startGeomR = resolveGeom(data.startNodeId, startGeom);
    const endGeomR = resolveGeom(data.endNodeId, endGeom);
    // 锚点只对被跟随端重贴（另一端的旧点已是它的当前锚点），与既有跟随口径一致
    const startAnchor = this.anchorOfNode(data.startNodeId, startGeom, data.startJoin, startT);
    const endAnchor = this.anchorOfNode(data.endNodeId, endGeom, data.endJoin, endT);

    if (data.pinned) {
      // 用户手滑段锁定（waypoint，docs/03-render-and-interaction/connectors-and-routing.md）：
      // 正交保形——两端重贴锚点、用户手滑的中间通道坐标逐字节不动；保形前提被
      // 破坏（首末段反向刺入 / 进入段过短 / 穿模 / 原点列含斜段）则落回自动路由，
      // 由调用方在同一 update 里写 pinned:false（预览期只换视觉）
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
        startNode: this.pinnedBarrier(data.startNodeId, startGeomR),
        endNode: this.pinnedBarrier(data.endNodeId, endGeomR),
      });
      if (!pinned.unpin) return { points: toR2Points(pinned.points), unpin: false, joins: null };
    }

    // ELBOWED：全路径重路由（两端锚点 + 两端节点避让——避让用世界 AABB）
    const startPoint = startAnchor ?? pts[0]!;
    const endPoint = endAnchor ?? pts[pts.length - 1]!;
    const route = routeAnchoredElbow({
      vmEngine: this.vmEngine,
      start: startPoint,
      startNodeId: data.startNodeId,
      startJoin: data.startJoin,
      startGeom: startGeomR,
      end: endPoint,
      endNodeId: data.endNodeId,
      endJoin: data.endJoin,
      endGeom: endGeomR,
      selfLoopSpan: () => loops.selfLoopSpan.get(data.id),
      onObstacles: (obstacles) => {
        this.recentObstacles = obstacles.map((r) => ({ ...r }));
      },
    });
    return { points: toR2Points(route), unpin: data.pinned, joins: null };
  }

  /** pinned 穿模判定的宿主屏障矩形：声明 isRouteObstacle() === false 的件（轴宿主 /
   *  无填充标注）包围盒不是实体，自消息环本就绕轴走——不参与判穿模 */
  private pinnedBarrier(nodeId: string | null, geom: IHostGeom | null): IRect | null {
    if (!geom) return null;
    const vm = nodeId ? this.vmEngine.getVmById(nodeId) : null;
    if (vm?.isRouteObstacle?.() === false) return null;
    return rotatedRectBounds(geom.rect, geom.rotation);
  }

  /** 单次 update 落库重算结果（points / pinned 复位 / join 翻面 同写；同值零写） */
  private writeOutcome(
    model: { update(patch: never): void },
    data: ILineAnchorData,
    outcome: IRouteOutcome,
  ): void {
    const patch: Record<string, unknown> = {};
    if (!samePoints(data.points, outcome.points)) patch.points = outcome.points;
    if (outcome.unpin) patch.pinned = false;
    const joins = outcome.joins;
    if (joins && (data.startJoin !== joins.startJoin || data.endJoin !== joins.endJoin)) {
      patch.startJoin = joins.startJoin;
      patch.endJoin = joins.endJoin;
    }
    if (Object.keys(patch).length > 0) model.update(patch as never);
  }

  /**
   * lineType 切回 ELBOWED 时全路径重路由：STRAIGHT 期间锚定端点可能已漂移
   * （拖拽锚定节点时 STRAIGHT 只替换端点，不维护正交走廊），切型后按当前
   * 两端锚点重算。自由线（无锚定）不路由——切型仅改渲染方式。
   * 由 updateSelectedStyle 在切型事务内同步调用（并入同一步撤销）；不走 vm 的
   * lineType diff——微任务相写入晚于 stopCapturing，且 undo·redo 落回 ELBOWED
   * 时会覆盖恢复出的历史路由。写回 points 不含 lineType，天然收敛。
   * 路由走 routeLinePoints 单源（自环 / 嵌套跨度 / 避障与锚定跟随一致），带
   * 同值守卫。
   */
  rerouteLine(id: string): void {
    const vm = this.vmEngine.getVmById(id);
    const model = this.engine.getModelById(id);
    if (!vm || !model || vm.type !== 'LINE') return;
    const data = model.toJSON() as unknown as ILineAnchorData & { id: string };
    if (data.lineType !== 'ELBOWED') return;
    if (!data.startNodeId && !data.endNodeId) return;
    const startGeom = data.startNodeId
      ? (this.vmEngine.getVmById(data.startNodeId)?.getHostGeom() ?? null)
      : null;
    const endGeom = data.endNodeId
      ? (this.vmEngine.getVmById(data.endNodeId)?.getHostGeom() ?? null)
      : null;
    // 路由与锚定跟随同源（routeLinePoints）：自环分支与同边多自环嵌套跨度一并
    // 生效。此前这里直接调 routeElbow——同边自环两端锚点重合，被压成两个重合点。
    // 按 pinned:false 计算：切回 ELBOWED = 自动路由接管（docs/03-render-and-interaction/connectors-and-routing.md）
    const outcome = this.routeLinePoints(
      { ...data, pinned: false },
      startGeom,
      endGeom,
      this.selfLoopSpans(),
    );
    if (!outcome) return;
    // 同值守卫（reattach 同款）：两端没漂移时路由不变，writeOutcome 零写；
    // pinned / join 复位与 points 同一次 update（一步撤销）
    this.writeOutcome(model, data, { ...outcome, unpin: data.pinned });
  }
}
