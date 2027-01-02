import type { Observable } from 'rxjs';
import { createKeyedSubMap, Disposable } from '../../../base/disposable';
import { type IHostGeom, type IRect } from '../../../common/geometry';
import {
  delegatedAnchorHostsOf,
  resolveAnchorFollowHosts,
} from '../../../traits/anchorDelegateTrait';
import { isAxisMessage, isConnector } from '../../../traits/connectorTrait';
import type {
  IBaseWidgetVm,
  IDataEngineService,
  IResizeCommit,
  IRotateCommit,
  ISelectorService,
  IVmEngineService,
} from '../../../types';
import type { LineVm } from '../lineVm';
import type { ILineAnchorData } from '../draw/lineQuickAddService';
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
import { rewirePortsAfterResize } from './lineAxisResize';
import { computeEdgePortSlots, type IEdgePortSlots } from './linePortSpread';

/** 触发锚定线重路由的节点几何变更键集合（含改变轮廓锚点的 shapeType） */
const GEOM_DIFF_KEYS = ['x', 'y', 'width', 'height', 'rotation', 'shapeType'] as const;

/** points 内容级同值判定（reattach 幂等守卫） */
function samePoints(a: unknown, b: unknown): boolean {
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  return (
    a.length === b.length &&
    a.every((p, i) => {
      const q = b[i];
      return Array.isArray(p) && Array.isArray(q) && p[0] === q[0] && p[1] === q[1];
    })
  );
}

function hostGeomOf(vmEngine: IVmEngineService, id: string | null): IHostGeom | null {
  return id ? (vmEngine.getVmById(id)?.getHostGeom() ?? null) : null;
}

function forEachLine(
  engine: IDataEngineService,
  vmEngine: IVmEngineService,
  fn: (vm: IBaseWidgetVm, model: { update(patch: never): void }, data: ILineAnchorData) => void,
  skip?: (id: string) => boolean,
): void {
  for (const vm of vmEngine.getAllVms()) {
    if (vm.type !== 'LINE' || skip?.(vm.id)) continue;
    const model = engine.getModelById(vm.id);
    if (model) fn(vm, model, model.toJSON() as unknown as ILineAnchorData);
  }
}

/** 单次 update 落库重算结果（points / pinned 复位 / join 翻面 同写；同值零写） */
function writeOutcome(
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

/** 手势预览汇聚接线所需的窄依赖（不依赖 board/ 内部类） */
export interface IGestureMoveWiringDeps {
  readonly outputs: { notifyGestureMove(): void };
  readonly selector: { readonly dragMove$: Observable<void> };
  readonly rectEditor: {
    readonly resizeMove$: Observable<void>;
    readonly isRotating: boolean;
    readonly rotatePreview$: Observable<void>;
  };
  readonly lineService: { previewFollow(): void; followQuickDots(): void } | null;
}

/** 手势预览汇聚接线（导出供单测直测三路来源；不进包入口/公开面） */
export function wireGestureMoveStreams({
  outputs,
  selector,
  rectEditor,
  lineService,
}: IGestureMoveWiringDeps): () => void {
  // 拖拽继续走原 selector.dragMove$；缩放松手/旋转只汇入 outputs，不回灌 selector（RectEditor 订阅它用于自身跟随）
  const dragSub = selector.dragMove$.subscribe(() => outputs.notifyGestureMove());
  const resizeSub = rectEditor.resizeMove$.subscribe(() => outputs.notifyGestureMove());
  const rotatePreviewSub = rectEditor.rotatePreview$.subscribe(() => {
    lineService?.previewFollow();
    lineService?.followQuickDots();
    if (rectEditor.isRotating) outputs.notifyGestureMove();
  });
  return () => {
    dragSub.unsubscribe();
    resizeSub.unsubscribe();
    rotatePreviewSub.unsubscribe();
  };
}

/** 锚定线跟随编排服务初始化依赖（组合根注入） */
export interface ILineAnchorFollowCoordinationDeps {
  readonly lineService: {
    reattach(nodeId: string, geom: IHostGeom): void;
    refreshLine(id: string): void;
    previewFollow(): void;
    followQuickDots(): void;
  };
  readonly rectEditor: {
    readonly resizeMove$: Observable<void>;
    readonly resizeCommitted$: Observable<IResizeCommit>;
    readonly rotateCommitted$: Observable<IRotateCommit>;
    readonly rotatePreview$: Observable<void>;
    readonly isRotating: boolean;
  };
  readonly outputs: { notifyGestureMove(): void };
}

/**
 * 连线锚定跟随与重路由编排服务（docs/03-render-and-interaction/connectors-and-routing.md）：
 * 「模型 → 路由」域——统一收口拖拽/缩放/旋转松手急切重路由、节点几何变更重路由、
 * 手势预览期视觉跟随（零模型写）与锚定节点删除解绑。
 * 单线路由的计算本体在 lineRouteSolver（pinned 保形 / 自动路由 / 翻面 / 被动避障），
 * 本服务只负责编排：何时重算、写不写模型、探针与生命周期清理。
 */
export class LineAnchorFollowService extends Disposable {
  /** 探针：最后一帧预览路由（E2E 断言拖动中跟随） */
  private lastPreviewFollow: Array<[number, number]> | null = null;

  /** 探针：最近一次 ELBOWED 重路由的第三方避障集合（docs/04-widgets-and-diagrams/flowchart.md
   *  §8.2/§14——E2E 断言避障真的生效；null = 未触发重路由）。 */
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
      engine,
      vmEngine,
      onObstacles: (obstacles) => {
        this.recentObstacles = obstacles.map((r) => ({ ...r }));
      },
    };
  }

  /** 启动手势预览跟随、三路手势提交重路由、节点几何变更重路由与删除解绑订阅 */
  initialize({ lineService, rectEditor, outputs }: ILineAnchorFollowCoordinationDeps): void {
    const { engine, vmEngine, selector } = this;
    const reattachHosts = (vm: IBaseWidgetVm): void => {
      for (const host of resolveAnchorFollowHosts(vm)) {
        const hostVm = host === vm.id ? vm : vmEngine.getVmById(host);
        if (hostVm) lineService.reattach(host, hostVm.getHostGeom());
      }
    };

    const subs = createKeyedSubMap();
    const watch = (vm: IBaseWidgetVm): void => {
      if (isConnector(vm)) return;
      subs.set(
        vm.id,
        vm.onStateChanged$.subscribe(({ diff }) => {
          if (GEOM_DIFF_KEYS.some((k) => k in diff)) reattachHosts(vm);
        }),
      );
    };
    // 先覆盖恢复期存量 VM 再订阅增量创建；线自身变化不触发 reattach（防自环）
    for (const vm of vmEngine.getAllVms()) watch(vm);

    this.addDisposable(
      wireGestureMoveStreams({ outputs, selector, rectEditor, lineService }),
      selector.dragMove$.subscribe(() => this.previewFollow()),
      rectEditor.resizeMove$.subscribe(() => {
        lineService.followQuickDots();
        if (selector.selected$.value.length >= 1) lineService.previewFollow();
      }),
      selector.dragCommitted$.subscribe(({ ids, dx, dy }) => {
        if (dx === 0 && dy === 0) return;
        for (const id of ids) {
          const vm = vmEngine.getVmById(id);
          if (!vm) continue;
          if (isConnector(vm)) {
            if (isAxisMessage(vm)) lineService.refreshLine(id);
            continue;
          }
          reattachHosts(vm);
        }
      }),
      rectEditor.resizeCommitted$.subscribe(({ id, next, start }) => {
        const vm = vmEngine.getVmById(id);
        const rotation = vm?.getRotation() ?? 0;
        // 轴宿主缩放后先重写锚定端端口保高度，再重路由
        rewirePortsAfterResize(
          id,
          { rect: start, rotation },
          { rect: next, rotation },
          { engine, vmEngine },
        );
        lineService.reattach(id, { rect: next, rotation });
        for (const host of delegatedAnchorHostsOf(vm)) {
          if (host === id) continue;
          const hostVm = vmEngine.getVmById(host);
          if (hostVm) lineService.reattach(host, hostVm.getHostGeom());
        }
      }),
      rectEditor.rotateCommitted$.subscribe(({ id, theta }) => {
        const vm = vmEngine.getVmById(id);
        if (!vm) return;
        // θ 用手势参数而非 vm.getRotation()——state 投影是微任务合批，transact 内同步读是旧值
        lineService.reattach(id, { rect: vm.getLocalRect(), rotation: theta });
      }),
      vmEngine.onVmCreated$.subscribe(watch),
      engine.onModelRemoved$.subscribe((ids) => {
        this.unbindFrom(ids);
        subs.deleteAll(ids);
      }),
      subs,
    );
  }

  get previewFollowDebug(): Array<[number, number]> | null {
    return this.lastPreviewFollow;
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
    forEachLine(
      this.engine,
      this.vmEngine,
      (vm, model, data) => {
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
      },
      (id) => removed.has(id),
    );
    this.respreadAll((id) => patched.has(id) || removed.has(id));
  }

  /** 节点移动时重算关联线。
   *  宿主几何 = IHostGeom（局部矩形 + θ，docs/03-render-and-interaction/selection-and-transform.md——旋转宿主锚点随边中点转）。
   *  被移动件不是本线端点时按第三方障碍做被动避障重算（挡进/让开避障查询盒）。 */
  reattach(nodeId: string, geom: IHostGeom): void {
    const { loops, portSlots } = this.buildRouteContext(undefined, (id) =>
      id === nodeId ? geom : hostGeomOf(this.vmEngine, id),
    );
    const movingVm = this.vmEngine.getVmById(nodeId);
    const movingRect = movingVm ? routeObstacleRect(movingVm, geom) : null;
    // 当帧权威 AABB（落库 geom，非 VM 滞后投影）：急切相与微任务相必须算出同一路由
    const movingObstacles: IMovingObstacle[] = movingRect ? [{ id: nodeId, rect: movingRect }] : [];
    let joinFlipped = false;
    forEachLine(this.engine, this.vmEngine, (_vm, model, data) => {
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
      if (outcome) {
        if (
          outcome.joins &&
          (data.startJoin !== outcome.joins.startJoin || data.endJoin !== outcome.joins.endJoin)
        ) {
          joinFlipped = true;
        }
        writeOutcome(model, data, outcome);
      }
    });
    // 任一线发生锚边翻面后，原边与目标边的端口分组拓扑变化：立即重算全量槽位（samePoints 同值零写）
    if (joinFlipped) this.respreadAll(() => false);
  }

  private routeAnchored(
    data: ILineAnchorData,
    loops: ISelfLoopSpans,
    portSlots: IEdgePortSlots,
  ): ILineRouteOutcome | null {
    return computeLineRoute(
      this.routeDeps,
      data,
      hostGeomOf(this.vmEngine, data.startNodeId),
      hostGeomOf(this.vmEngine, data.endNodeId),
      loops,
      portSlots,
    );
  }

  private respreadAll(skip: (id: string) => boolean): void {
    const { loops, portSlots } = this.buildRouteContext(skip);
    forEachLine(
      this.engine,
      this.vmEngine,
      (_vm, model, data) => {
        if (!data.startNodeId && !data.endNodeId) return; // 纯自由线无锚定语义
        const outcome = this.routeAnchored(data, loops, portSlots);
        if (outcome) writeOutcome(model, data, outcome);
      },
      skip,
    );
  }

  /** 拉线落定重排入口（LineDrawSession.onSettled → LineService）：settle 事务
   *  关闭前调用——重排写入并入创建事务 = 加线让位一步撤销 */
  reattachAll(): void {
    this.respreadAll(() => false);
  }

  /** 单线按锚点重算（轴消息平移后的兜底重算，docs/04-widgets-and-diagrams/sequence-diagram.md）。 */
  refreshLine(id: string): void {
    const model = this.engine.getModelById(id);
    if (!model) return;
    const data = model.toJSON() as unknown as ILineAnchorData & { id: string };
    if (!data.startNodeId && !data.endNodeId) return;
    const { loops, portSlots } = this.buildRouteContext();
    const outcome = this.routeAnchored(data, loops, portSlots);
    if (outcome) writeOutcome(model, data, outcome);
  }

  /**
   * 拖拽预览期的连线实时跟随（docs/03-render-and-interaction/connectors-and-routing.md）：
   * 仅视觉重绘不写模型；移动集合优先取 selector.previewIds，无拖拽会话时回退选区。
   */
  readonly previewFollow = (): void => {
    const seeds =
      this.selector.previewIds && this.selector.previewIds.length > 0
        ? this.selector.previewIds
        : this.selector.selected$.value;
    const moving = new Set(seeds);
    if (moving.size === 0) return;
    for (const id of moving) {
      for (const host of delegatedAnchorHostsOf(this.vmEngine.getVmById(id))) {
        moving.add(host);
      }
    }
    this.lastPreviewFollow = null;
    // 被动避障候选：移动中的实体障碍（当帧 AABB 取预览几何——索引格仍是旧位置）
    const movingObstacles: IMovingObstacle[] = [];
    for (const id of moving) {
      const vm = this.vmEngine.getVmById(id);
      const rect = vm ? routeObstacleRect(vm, vm.getHostGeom()) : null;
      if (rect) movingObstacles.push({ id, rect });
    }
    const { loops, portSlots } = this.buildRouteContext();
    forEachLine(this.engine, this.vmEngine, (lvm, _model, data) => {
      const startMoving = !!data.startNodeId && moving.has(data.startNodeId);
      const endMoving = !!data.endNodeId && moving.has(data.endNodeId);
      const outcome =
        !startMoving && !endMoving
          ? computeObstacleRoute(this.routeDeps, data, movingObstacles, loops)
          : computeLineRoute(
              this.routeDeps,
              data,
              startMoving ? hostGeomOf(this.vmEngine, data.startNodeId) : null,
              endMoving ? hostGeomOf(this.vmEngine, data.endNodeId) : null,
              loops,
              portSlots,
            );
      if (!outcome) return;
      (lvm as LineVm).previewRoute(outcome.points.map((p) => ({ x: p[0], y: p[1] })));
      this.lastPreviewFollow = outcome.points;
    });
  };

  private buildRouteContext(
    skip?: (id: string) => boolean,
    geomOf?: (nodeId: string) => IHostGeom | null,
  ): { loops: ISelfLoopSpans; portSlots: IEdgePortSlots } {
    const raw = collectLineDatas(this.engine, this.vmEngine);
    const lines = skip ? raw.filter((l) => !skip(l.id)) : raw;
    const resolveGeom = geomOf ?? ((id: string) => hostGeomOf(this.vmEngine, id));
    return {
      loops: computeSelfLoopSpans(lines),
      portSlots: computeEdgePortSlots(lines, resolveGeom, (id) =>
        isAxisHost(this.vmEngine.getVmById(id)),
      ),
    };
  }

  /**
   * lineType 切回 ELBOWED 时全路径重路由：STRAIGHT 期间锚定端点可能已漂移，切型后按当前
   * 两端锚点重算。自由线（无锚定）不路由——切型仅改渲染方式。
   * 由 updateSelectedStyle 在切型事务内同步调用（并入同一步撤销），带同值守卫。
   */
  rerouteLine(id: string): void {
    const vm = this.vmEngine.getVmById(id);
    const model = this.engine.getModelById(id);
    if (!vm || !model || vm.type !== 'LINE') return;
    const data = model.toJSON() as unknown as ILineAnchorData & { id: string };
    if (data.lineType !== 'ELBOWED') return;
    if (!data.startNodeId && !data.endNodeId) return;
    const { loops, portSlots } = this.buildRouteContext();
    const outcome = this.routeAnchored({ ...data, pinned: false }, loops, portSlots);
    if (!outcome) return;
    writeOutcome(model, data, { ...outcome, unpin: data.pinned });
  }
}
