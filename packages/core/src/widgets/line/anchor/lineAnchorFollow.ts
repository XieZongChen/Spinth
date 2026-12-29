import { Disposable } from '../../../base/disposable';
import { type IHostGeom, type IRect } from '../../../common/geometry';
import { delegatedAnchorHostsOf } from '../../../traits/anchorDelegateTrait';
import type { IDataEngineService, ISelectorService, IVmEngineService } from '../../../types';
import type { LineVm } from '../lineVm';
import type { ILineAnchorData } from '../draw/lineQuickAdd';
import { routeObstacleRect } from '../route/lineFollowPolicy';
import {
  collectLineDatas,
  computeSelfLoopSpans,
  type ISelfLoopSpans,
} from '../route/lineSelfLoopSpan';
import {
  computeLineRoute,
  computeObstacleRoute,
  type ILineRouteDeps,
  type ILineRouteOutcome,
  type IMovingObstacle,
} from './lineRouteSolver';
import { isAxisHost } from './lineAxisAnchor';
import { computeEdgePortSlots, type IEdgePortSlots } from './linePortSpread';

/** points 内容级同值判定（reattach 幂等守卫） */
function samePoints(a: Array<[number, number]>, b: Array<[number, number]>): boolean {
  return a.length === b.length && a.every((p, i) => p[0] === b[i]![0] && p[1] === b[i]![1]);
}

/**
 * 连线锚定跟随协作者（自 lineService 拆出）：
 * 「模型 → 路由」域——锚定节点变化时线的重算（写模型 reattach / 切型重路由
 * rerouteLine）、拖拽预览期视觉跟随（previewFollow 零模型写）、锚定形状被删
 * 的解绑（unbindFrom）。无手势会话状态，依赖全注入，无 host 回调。
 * 单线路由的计算本体在 lineRouteSolver（pinned 保形 / 自动路由 / 翻面 / 被动避障），
 * 本类只负责编排：何时重算、写不写模型、探针与撤销收口。
 */

export class LineAnchorFollow extends Disposable {
  /** 探针：最后一帧预览路由（E2E 断言拖动中跟随） */
  private previewFollowLast: Array<[number, number]> | null = null;

  /** 探针：最近一次 ELBOWED 重路由的第三方避障集合（docs/04-widgets-and-diagrams/flowchart.md
   *  §8.2/§14——E2E 断言避障真的生效；null = 未触发重路由）。字段名走中性
   *  recentObstacles——探针路径名（debugSnapshot 的 lastRouteObstacles 键）
   *  只允许存在于 dev 入口，生产产物零残留（check-debug-bundle 扫描） */
  private recentObstacles: IRect[] | null = null;

  /** 单线重算的显式依赖面（构造后固定） */
  private readonly routeDeps: ILineRouteDeps;

  constructor(
    private readonly engine: IDataEngineService,
    private readonly vmEngine: IVmEngineService,
    private readonly selector: ISelectorService,
  ) {
    super();
    this.routeDeps = {
      engine: this.engine,
      vmEngine: this.vmEngine,
      onObstacles: (obstacles) => {
        this.recentObstacles = obstacles.map((r) => ({ ...r }));
      },
    };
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
   *  宿主几何 = IHostGeom（局部矩形 + θ，docs/03-render-and-interaction/selection-and-transform.md——旋转宿主锚点随边中点转）。
   *  被移动件不是本线端点时按第三方障碍做被动避障重算（挡进/让开避障查询盒）。 */
  reattach(nodeId: string, geom: IHostGeom): void {
    const { loops, portSlots } = this.routeContext(undefined, (id) =>
      id === nodeId ? geom : (this.vmEngine.getVmById(id)?.getHostGeom() ?? null),
    );
    const movingVm = this.vmEngine.getVmById(nodeId);
    const movingRect = movingVm ? routeObstacleRect(movingVm, geom) : null;
    // 当帧权威 AABB（落库 geom，非 VM 滞后投影）：急切相与微任务相必须算出同一路由
    const movingObstacles: IMovingObstacle[] = movingRect ? [{ id: nodeId, rect: movingRect }] : [];
    let joinFlipped = false;
    for (const vm of this.vmEngine.getAllVms()) {
      if (vm.type !== 'LINE') continue;
      const model = this.engine.getModelById(vm.id);
      if (!model) continue;
      const data = model.toJSON() as unknown as ILineAnchorData;
      const involved = data.startNodeId === nodeId || data.endNodeId === nodeId;
      const outcome = involved
        ? computeLineRoute(
            this.routeDeps,
            data,
            data.startNodeId === nodeId ? geom : null,
            data.endNodeId === nodeId ? geom : null,
            loops,
            portSlots,
          )
        : computeObstacleRoute(this.routeDeps, data, movingObstacles, loops);
      // points 同值跳过（内容级——数组引用永不相等，Object.is 跳过失效）：
      // 几何命令（对齐/分布）在事务后急切 reattach，onStateChanged$ 微任务相
      // 会以相同输入重入——不拦会写出幻影事务（视觉无变化却多吃一步 undo）
      if (outcome) {
        if (
          outcome.joins &&
          (data.startJoin !== outcome.joins.startJoin || data.endJoin !== outcome.joins.endJoin)
        ) {
          joinFlipped = true;
        }
        this.writeOutcome(model, data, outcome);
      }
    }
    // 任一线发生锚边翻面后，原边与目标边的端口分组拓扑变化：立即重算全量槽位（samePoints 同值零写）
    if (joinFlipped) this.respreadLines(() => false);
  }

  /**
   * 线集合拓扑变化后的全量重排：新建落定（settle → onSettled）与删线
   * （unbindFrom 尾）时对所有仍在锚定的线按单源路由（避障/自环/pinned）重算。
   * 同边多线已改默认 0.5 单点（B），这里不再有端口让位；samePoints
   * 守卫保证无位移的线零写入（无幻影事务）。skip = 不参与者（刚解绑的悬空线等）。
   */
  private respreadLines(skip: (id: string) => boolean): void {
    const { loops, portSlots } = this.routeContext(skip);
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
      const outcome = computeLineRoute(this.routeDeps, data, startGeom, endGeom, loops, portSlots);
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
    const { loops, portSlots } = this.routeContext();
    const outcome = computeLineRoute(
      this.routeDeps,
      data,
      geomOf(data.startNodeId),
      geomOf(data.endNodeId),
      loops,
      portSlots,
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
      for (const host of delegatedAnchorHostsOf(this.vmEngine.getVmById(id))) {
        moving.add(host);
      }
    }
    this.previewFollowLast = null;
    // 被动避障候选：移动中的实体障碍（当帧 AABB 取预览几何——索引格仍是旧位置）
    const movingObstacles: IMovingObstacle[] = [];
    for (const id of moving) {
      const vm = this.vmEngine.getVmById(id);
      const rect = vm ? routeObstacleRect(vm, vm.getHostGeom()) : null;
      if (rect) movingObstacles.push({ id, rect });
    }
    const { loops, portSlots } = this.routeContext();
    for (const lvm of this.vmEngine.getAllVms()) {
      if (lvm.type !== 'LINE') continue;
      const model = this.engine.getModelById(lvm.id);
      if (!model) continue;
      const data = model.toJSON() as unknown as ILineAnchorData;
      const startMoving = !!data.startNodeId && moving.has(data.startNodeId);
      const endMoving = !!data.endNodeId && moving.has(data.endNodeId);
      let outcome: ILineRouteOutcome | null;
      if (!startMoving && !endMoving) {
        // 被动避障：移动件不是端点，但挡进避障查询盒 → 绕行候选随之变
        outcome = computeObstacleRoute(this.routeDeps, data, movingObstacles, loops);
        if (!outcome) continue;
      } else {
        const startGeom = startMoving
          ? (this.vmEngine.getVmById(data.startNodeId!)?.getHostGeom() ?? null)
          : null;
        const endGeom = endMoving
          ? (this.vmEngine.getVmById(data.endNodeId!)?.getHostGeom() ?? null)
          : null;
        outcome = computeLineRoute(this.routeDeps, data, startGeom, endGeom, loops, portSlots);
        if (!outcome) continue;
      }
      (lvm as LineVm).previewRoute(outcome.points.map((p) => ({ x: p[0], y: p[1] })));
      this.previewFollowLast = outcome.points; // 探针：最后一帧预览路由（E2E 断言拖动中跟随）
    }
  };

  private routeContext(
    skip?: (id: string) => boolean,
    geomOf?: (nodeId: string) => IHostGeom | null,
  ): { loops: ISelfLoopSpans; portSlots: IEdgePortSlots } {
    const raw = collectLineDatas(this.engine, this.vmEngine);
    const lines = skip ? raw.filter((l) => !skip(l.id)) : raw;
    const resolveGeom =
      geomOf ?? ((id: string) => this.vmEngine.getVmById(id)?.getHostGeom() ?? null);
    return {
      loops: computeSelfLoopSpans(lines),
      portSlots: computeEdgePortSlots(lines, resolveGeom, (id) =>
        isAxisHost(this.vmEngine.getVmById(id)),
      ),
    };
  }

  /** 单次 update 落库重算结果（points / pinned 复位 / join 翻面 同写；同值零写） */
  private writeOutcome(
    model: { update(patch: never): void },
    data: ILineAnchorData,
    outcome: ILineRouteOutcome,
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
   * 路由走 computeLineRoute 单源（自环 / 嵌套跨度 / 避障与锚定跟随一致），带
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
    // 路由与锚定跟随同源（computeLineRoute）：自环分支与同边多自环嵌套跨度一并
    // 生效。按 pinned:false 计算：切回 ELBOWED = 自动路由接管
    // （docs/03-render-and-interaction/connectors-and-routing.md）
    const { loops, portSlots } = this.routeContext();
    const outcome = computeLineRoute(
      this.routeDeps,
      { ...data, pinned: false },
      startGeom,
      endGeom,
      loops,
      portSlots,
    );
    if (!outcome) return;
    // 同值守卫（reattach 同款）：两端没漂移时路由不变，writeOutcome 零写；
    // pinned / join 复位与 points 同一次 update（一步撤销）
    this.writeOutcome(model, data, { ...outcome, unpin: data.pinned });
  }
}
