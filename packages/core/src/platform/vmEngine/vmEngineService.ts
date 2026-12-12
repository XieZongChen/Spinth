import type { Point, Rectangle } from 'pixi.js';
import { Subject } from 'rxjs';
import { Disposable } from '../../base/disposable';
import { markRender } from '../../common/render';
import type { SpatialIndex } from '../spatial/spatialIndex';
import type { ServiceRegistry, Token } from '../registry/serviceRegistry';
import type {
  IBaseModel,
  IBaseWidgetVm,
  IDataEngineService,
  IViewportService,
  IVmEngineService,
  IWidgetData,
} from '../../types';
import { isTreeWidgetType } from '../../types';

/** onStateChanged$ diff 中标志几何变化的键（rect 四键 + points 型几何）。
 *  rotation 在列：世界 AABB 随 θ 变化（docs/03-render-and-interaction/selection-and-transform.md）——索引须重算 */
const GEOMETRY_KEYS = ['x', 'y', 'width', 'height', 'points', 'rotation'];

/**
 * VM 引擎（docs/04-widgets-and-diagrams/widget-system.md）：订阅 onModelCreated$/onModelRemoved$，
 * 工厂建 VM → setModel → 挂 widgetLayer。本地与远端同一条路径。
 * 空间索引（docs/03-render-and-interaction/performance.md，4.8）：增删/几何变化增量维护，命中与框选走格查询。
 */
export class VmEngineService extends Disposable implements IVmEngineService {
  private vmMapping = new Map<string, IBaseWidgetVm>();
  /** 树形图 vm 集：查询豁免索引用（树增长不走 widget 几何 diff，索引恒过期——
   *  与 culling 的树豁免同因，docs/01-architecture/roadmap.md 决策记录；数量级小，粗筛并入代价可忽略）。
   *  判定走 family（isTreeWidgetType）——新增树种类自动覆盖，引擎零改动 */
  private readonly treeVmIds = new Set<string>();
  /** VM 创建完成（含恢复）事件流——连线跟随等横切订阅入口 */
  readonly onVmCreated$ = new Subject<IBaseWidgetVm>();

  constructor(
    private engine: IDataEngineService,
    private registry: ServiceRegistry,
    private vmTokens: Map<string, Token<IBaseWidgetVm>>,
    private viewport: Pick<IViewportService, 'addWidget' | 'removeWidget' | 'setZOrder'>,
    private spatial: SpatialIndex,
  ) {
    super();
  }

  initialize(): void {
    this.addDisposable(
      this.engine.onModelCreated$.subscribe((model) => this.onModelCreated(model)),
      this.engine.onModelRemoved$.subscribe((ids) => this.onModelRemoved(ids)),
    );
  }

  private onModelCreated(model: IBaseModel<IWidgetData>): void {
    try {
      const data = model.toJSON();
      const cached = this.vmMapping.get(data.id);
      if (cached) {
        return; // 本地已建（无此场景，防御）
      }
      const t = this.vmTokens.get(data.type);
      if (!t) throw new Error(`[VmEngine] 未注册 VM 类型: ${data.type}`);
      const vm = this.registry.resolve(t);
      vm.setModel(model);
      this.vmMapping.set(data.id, vm);
      if (isTreeWidgetType(vm.type)) this.treeVmIds.add(data.id);
      this.viewport.addWidget(vm.root, data.zOrder);
      // 首帧尚未渲染（setState 微任务未跑）时 vm.getBounds 还是构造占位几何，
      // 会把新建件登记到 (0,0,0,0) —— 远端平移后先被 culling 误剔。矩形型控件
      // 直接读模型权威几何；points 型等首帧状态广播后由 GEOMETRY_KEYS 自愈。
      const geo = data as unknown as {
        x?: unknown;
        y?: unknown;
        width?: unknown;
        height?: unknown;
      };
      const rect =
        typeof geo.x === 'number' &&
        Number.isFinite(geo.x) &&
        typeof geo.y === 'number' &&
        Number.isFinite(geo.y) &&
        typeof geo.width === 'number' &&
        Number.isFinite(geo.width) &&
        typeof geo.height === 'number' &&
        Number.isFinite(geo.height)
          ? { x: geo.x, y: geo.y, width: geo.width, height: geo.height }
          : vm.getBounds();
      this.spatial.update(vm.id, rect);
      // zOrder 数据变化（图层操作/远端）→ 重排序；几何变化 → 索引更新
      // （onStateChanged$ 在渲染完成后广播——getBounds 已是新帧）
      this.addDisposable(
        vm.onStateChanged$.subscribe(({ diff }) => {
          const z = diff['zOrder'];
          if (typeof z === 'string') {
            this.viewport.setZOrder(vm.root, z);
          }
          if (GEOMETRY_KEYS.some((k) => k in diff)) {
            this.spatial.update(vm.id, vm.getBounds());
          }
        }),
      );
      markRender();
      this.onVmCreated$.next(vm);
    } catch (err) {
      console.error('[VmEngine] onModelCreated 失败', err);
    }
  }

  private onModelRemoved(ids: string[]): void {
    for (const id of ids) {
      const vm = this.vmMapping.get(id);
      if (vm) {
        this.vmMapping.delete(id);
        this.treeVmIds.delete(id);
        this.viewport.removeWidget(vm.root);
        this.spatial.remove(id);
        vm.dispose();
      }
    }
    markRender();
  }

  /** 卸载期逐 VM dispose：VM 的异步回调链（图片加载会话/重试计时器、编辑
   *  会话 flush）必须先于纹理缓存与 renderer 销毁收口——否则 SDK dispose
   *  后迟到回调仍会触达已销毁的 PIXI 对象（teardown 噪声/潜在 pageerror）。
   *  先取快照并清 map 再逐个 dispose：单个 VM 销毁异常不阻断其余，也不与
   *  onModelRemoved 双调（map 已空）。 */
  override dispose(): void {
    const vms = Array.from(this.vmMapping.values());
    this.vmMapping.clear();
    this.treeVmIds.clear();
    for (const vm of vms) {
      try {
        vm.dispose();
      } catch (err) {
        console.warn('[VmEngine] 卸载期 vm dispose 异常（忽略）', err);
      }
    }
    super.dispose();
  }

  getVmById(id: string): IBaseWidgetVm | undefined {
    return this.vmMapping.get(id);
  }

  getAllVms(): IBaseWidgetVm[] {
    return Array.from(this.vmMapping.values());
  }

  /** 主题切换等环境级变化的强制重画（docs/03-render-and-interaction/text-and-editing.md C2——各 Vm 以内部守卫自行判定，
   *  textVm 的主题版本守卫使「纯平移」判定失效从而全量重建） */
  refreshAll(): void {
    for (const vm of this.vmMapping.values()) {
      try {
        vm.refresh();
      } catch {
        // 单个 vm 重画失败不阻断其余（与 onModelCreated 的容错口径一致）
      }
    }
  }

  /** 候选 = 索引格内 + 全部树形图（树对索引豁免，见 treeVmIds 注释） */
  private queryCandidates(r: {
    x: number;
    y: number;
    width: number;
    height: number;
  }): Iterable<string> {
    const ids = this.spatial.queryIds(r);
    for (const id of this.treeVmIds) ids.add(id);
    return ids;
  }

  /** 顶层优先（zOrder 字典序降序）；候选来自格索引（O(格内)），
   *  仍逐个 hitTestPoint 精判——索引只过滤明显不相交者 */
  getVmByPoint(p: Point): IBaseWidgetVm[] {
    const candidates = this.queryCandidates({ x: p.x, y: p.y, width: 0, height: 0 });
    const vms: IBaseWidgetVm[] = [];
    for (const id of candidates) {
      const vm = this.vmMapping.get(id);
      if (vm && vm.hitTestPoint(p)) vms.push(vm);
    }
    return sortByZOrderDesc(vms);
  }

  getVmByRect(r: Rectangle): IBaseWidgetVm[] {
    const candidates = this.queryCandidates({ x: r.x, y: r.y, width: r.width, height: r.height });
    const vms: IBaseWidgetVm[] = [];
    for (const id of candidates) {
      const vm = this.vmMapping.get(id);
      if (vm && vm.hitTestRect(r)) vms.push(vm);
    }
    return sortByZOrderDesc(vms);
  }

  /** 矩形内候选（粗筛：索引候选 + getBounds 相交；吸附参照物收集用） */
  getVmsInRect(r: { x: number; y: number; width: number; height: number }): IBaseWidgetVm[] {
    const candidates = this.queryCandidates(r);
    const vms: IBaseWidgetVm[] = [];
    for (const id of candidates) {
      const vm = this.vmMapping.get(id);
      if (!vm) continue;
      const b = vm.getBounds();
      if (
        b.x + b.width >= r.x &&
        b.x <= r.x + r.width &&
        b.y + b.height >= r.y &&
        b.y <= r.y + r.height
      ) {
        vms.push(vm);
      }
    }
    return vms;
  }
}

function sortByZOrderDesc(vms: IBaseWidgetVm[]): IBaseWidgetVm[] {
  return vms.sort((a, b) => ((a.root.zOrder ?? '') < (b.root.zOrder ?? '') ? 1 : -1));
}
