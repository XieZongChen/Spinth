import { DragCreateTrait } from '../../traits/dragCreateTrait';
import {
  canBeFrameChild,
  canReconcileContainment,
  isContainerType,
} from '../../traits/containableTrait';
import { genId } from '../../common/id';
import { isWidgetLocked } from '../../platform/selector/lockOps';
import {
  GESTURE_PRIORITY,
  type FrameData,
  type IDataEngineService,
  type IEditRouterRegistrar,
  type IEditingService,
  type IFrameLookup,
  type IGestureArbiterRegistrar,
  type IHistoryService,
  type IInteractionStateReader,
  type ISelectorService,
  type IVmEngineService,
  type IViewportService,
} from '../../types';
import type { IPoint, IRect } from '../../common/geometry';
import { computeLayerChanges, type ILayerItem } from '../../platform/layer/layerOps';
import { FRAME_DEFAULT_COLOR, FRAME_DEFAULT_SIZE, FRAME_MIN_SIZE } from './frameGeometry';
import { FrameLaneCommands } from './frameLaneCommands';
import { FrameLaneOverlay } from './frameLaneOverlay';
import {
  clampFrameZOrder,
  expandContainers,
  isAutoAdoptableType,
  mergeFramesIntoSelection,
  resolveParentUpdate,
} from './frameOps';
import { FrameTitleEditor } from './frameTitleEditor';

/** model.toJSON() 的宽松读取形状（几何摊平 + 归属/锚定字段；Record 兜其余键） */
type FrameWidgetSnapshot = {
  id: string;
  type: string;
  zOrder: string;
  parentId?: string;
  startNodeId?: string | null;
  endNodeId?: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
} & Record<string, unknown>;

/**
 * 容器工具与归属服务（docs/04-widgets-and-diagrams/containers-and-frames.md）：
 * - 创建：DragCreateTrait 模板（单击默认尺寸按下点居中/拖拽跟手/网格吸附），
 *   不收养既有元素（§0.2 拍板）；
 * - 归属（I5 唯一写入口）：自动归属的落点判定 adoptByLanding——创建即归属
 *   （onModelCreated$ 订阅：只服务工具在事务外新建的件）与粘贴收尾（ClipboardService
 *   在粘贴批之后调用）共用同一套参与资格；拖放/微移落点（reconcileParents——只在
 *   事务内调用，I6）；右键移出（detachSelection）。undo·redo 恢复不重判；
 * - 级联：expandForCascade（拖拽/删除/复制带子）；设父同事务钳制容器到子
 *   之下（I3——图层命令另经 computeLayerClamps；粘贴靠容器先入批，创建数据
 *   即正确）。
 * 事务内禁读 vm 几何/zOrder（§6.6-1）——一律 model.toJSON()（权威同步值）。
 */
/** FrameService 构造核心依赖 */
export interface IFrameCore {
  readonly viewport: IViewportService;
  readonly engine: IDataEngineService;
  readonly vmEngine: IVmEngineService;
  readonly selector: ISelectorService;
  readonly history: IHistoryService;
}

/** FrameService 构造协作者依赖 */
export interface IFrameDeps {
  readonly editingService?: IEditingService | null;
  readonly editRouter?: IEditRouterRegistrar;
  readonly gestureArbiter?: IGestureArbiterRegistrar;
  readonly interaction?: Pick<IInteractionStateReader, 'isOverlayBusy'>;
}

export class FrameService extends DragCreateTrait implements IFrameLookup {
  protected readonly scope = 'frame' as const;
  /** 当前创建预设可声明单击默认尺寸（BPMN 池）；拖拽几何始终来自指针，不读此值 */
  protected override get defaultSize(): { width: number; height: number } {
    const preset = this.createPreset as
      | (((...args: never[]) => Partial<FrameData>) & {
          defaultCreateSize?: { width: number; height: number };
        })
      | null;
    return preset?.defaultCreateSize ?? FRAME_DEFAULT_SIZE;
  }
  protected override readonly minDraftSize = FRAME_MIN_SIZE;

  /** 基类 history/selector 是 private——本类命令路径要直用，显式持引用 */
  private readonly historyRef: IHistoryService;
  private readonly selectorRef: ISelectorService;
  /** 标题编辑协作者（§4.10，treeNodeEditor 同款拆分） */
  private readonly titleEditor: FrameTitleEditor | null;
  /** 泳道写命令协作者（数字切道 / 附加 / 等分 / 比例 / 并列池 / Quick-Add 落袋） */
  private readonly laneCommands: FrameLaneCommands;
  /** 画布内泳道浮层（单选容器时出现：+ 追加泳道 / + 并列池 / 分隔线拖拽） */
  private laneOverlay: FrameLaneOverlay | null = null;
  private readonly interaction: Pick<IInteractionStateReader, 'isOverlayBusy'> | null;
  /** 批量上下文标记：Y.Doc 顶层事务进行中（粘贴批 / undo·redo 恢复 / replay·
   *  远端插入）。工具创建（DragCreate 与各 service 的 add）在事务外——add 的
   *  内层事务收尾之后才发 onModelCreated$；批量路径则发在事务体或观察者相里。
   *  beforeAll/afterAll 严格配对，观察者派生的嵌套事务并入同一次收尾 */
  private inBatchTransaction = false;
  private readonly beginBatch = (): void => {
    this.inBatchTransaction = true;
  };
  private readonly endBatch = (): void => {
    this.inBatchTransaction = false;
  };

  private createPreset: (() => Partial<FrameData>) | null = null;

  /** 当前激活的创建预设（只读查询） */
  get activeCreatePreset(): (() => Partial<FrameData>) | null {
    return this.createPreset;
  }

  /** 声明创建预设，返回释放句柄（仅当当前预设仍为本次声明时清空，不误清外部预设） */
  claimCreatePreset(preset: () => Partial<FrameData>): { dispose(): void } {
    this.createPreset = preset;
    return {
      dispose: () => {
        if (this.createPreset === preset) this.createPreset = null;
      },
    };
  }

  private readonly vmEngine: IVmEngineService;
  private readonly editingService: IEditingService | null;

  /** 基类构造是 protected（模板基类不直接实例化）——子类显式公开（SymbolService 同款） */
  constructor(core: IFrameCore, deps: IFrameDeps = {}) {
    super(core.viewport, core.engine, core.history, core.selector);
    this.vmEngine = core.vmEngine;
    this.historyRef = core.history;
    this.selectorRef = core.selector;
    this.editingService = deps.editingService ?? null;
    this.interaction = deps.interaction ?? null;
    this.titleEditor = new FrameTitleEditor(
      core.viewport,
      core.engine,
      core.vmEngine,
      core.history,
      this.editingService,
    );
    if (deps.editRouter) {
      this.addDisposable(
        deps.editRouter.register('FRAME', ['activate'], (id, world) => {
          this.enterTitleEdit(id, world);
        }),
      );
    }
    if (deps.gestureArbiter) {
      this.addDisposable(
        deps.gestureArbiter.register(GESTURE_PRIORITY.LANE_OVERLAY, (world) =>
          this.handleLaneGestureDown(world),
        ),
      );
    }
    this.laneCommands = new FrameLaneCommands({
      engine: core.engine,
      selector: core.selector,
      history: core.history,
      editable: () => core.viewport.editable$.value,
      frameDataOf: (id) => this.frameDataOf(id),
      clampBelowChildren: (frameId) => this.clampFrameBelowChildren(frameId),
    });
  }

  override initialize(): void {
    super.initialize();
    // 批量上下文标记（HistoryService 监听 yDoc 事件同款先例，不改引擎/历史）
    const doc = this.engine.yDoc;
    doc.on('beforeAllTransactions', this.beginBatch);
    doc.on('afterAllTransactions', this.endBatch);
    this.addDisposable(
      () => {
        doc.off('beforeAllTransactions', this.beginBatch);
        doc.off('afterAllTransactions', this.endBatch);
      },
      // 创建即归属（§4.2）：工具新建控件落入容器 → 写 parentId。与创建同一
      // undo 捕获窗（创建工具在 up 才 stopCapturing）——一次 undo 回退到底。
      // FRAME/树/连线在 reconcileOne 拒绝
      this.engine.onModelCreated$.subscribe((m) => this.adoptOnCreate(m.id)),
    );
    // 画布内泳道浮层（桩环境没有 optionLayer → 不装配；手势走 selector hook）
    if (this.viewport.optionLayer) {
      const overlay = new FrameLaneOverlay(
        this.viewport,
        this.engine,
        this.vmEngine,
        this.selectorRef,
        {
          isBusy: () => this.interaction?.isOverlayBusy() ?? false,
          appendLane: (id) => this.appendParallelLane(id),
          createSiblingPool: (id) => this.createSiblingPool(id),
          commitLaneRatios: (id, ratios) => this.setLaneRatios(id, ratios),
        },
      );
      overlay.initialize();
      this.addDisposable(overlay);
      this.laneOverlay = overlay;
    }
  }

  override createWidget(x: number, y: number, width: number, height: number): string {
    const id = genId();
    const preset = this.createPreset?.();
    // 组合片段（有预设）创建即置底（docs/04-widgets-and-diagrams/sequence-diagram.md）：它的标题带与边框环
    // 是命中区，在最上层会截走下层消息 / 轴上的点击。键 = layerOps「置底」纯函数对新件
    // 的结果——创建数据一次写对，不多一笔层级写。容器工具（无预设）仍取 genInitialOrder
    const zOrder = preset
      ? this.bottomOrderOf(id, { x, y, width, height })
      : this.engine.genInitialOrder();
    // 样式缺省走 schema parse（title ''/borderStyle solid/color 缺省白——稀疏可选字段
    // 按缺省解析），只写类型/层级/几何/显式底色；预设（片段等）的键覆盖其上
    this.engine.add({
      id,
      type: 'FRAME',
      zOrder,
      color: FRAME_DEFAULT_COLOR,
      // schema default 只在 parse 路径补；engine.add 直写 Yjs 不会自动补键，
      // 缺省会落到 drawFrameBorder 的旧虚线兜底——显式写实线（preset 可覆盖）
      borderStyle: 'solid',
      x,
      y,
      width,
      height,
      ...preset,
    } as never);
    return id;
  }

  /** 新件落到底层的 zOrder：把新件当作选中集对全部既有件做一次「置底」（纯函数，
   *  与右键「置底」同源）；空文档时结果与 genInitialOrder 相同 */
  private bottomOrderOf(id: string, bounds: IRect): string {
    const items: ILayerItem[] = this.vmEngine.getAllVms().map((vm) => ({
      id: vm.id,
      zOrder: vm.root.zOrder ?? '',
      bounds: vm.getBounds(),
    }));
    items.push({ id, zOrder: '', bounds });
    return computeLayerChanges(items, [id], 'back')[0]?.zOrder ?? this.engine.genInitialOrder();
  }

  // ---------- IFrameLookup：查询与级联 ----------

  isFrame(id: string): boolean {
    const data = this.engine.getModelById(id)?.toJSON() as { type?: string } | undefined;
    return typeof data?.type === 'string' && isContainerType(data.type);
  }

  childIds(frameId: string): string[] {
    const out: Array<{ id: string; z: string }> = [];
    for (const vm of this.vmEngine.getAllVms()) {
      if (vm.id === frameId) continue;
      const data = this.widgetData(vm.id);
      if (!data || data.parentId !== frameId || !canBeFrameChild(data)) continue;
      out.push({ id: vm.id, z: data.zOrder });
    }
    out.sort((a, b) => (a.z < b.z ? -1 : 1));
    return out.map((o) => o.id);
  }

  expandForCascade(ids: string[]): string[] {
    return expandContainers(ids, this);
  }

  /** 容器清单（zOrder/几何一律读 model——vm root 是微任务合批旧值，§6.6-1） */
  private liveFrames(): Array<{ id: string; zOrder: string; rect: IRect }> {
    const out: Array<{ id: string; zOrder: string; rect: IRect }> = [];
    for (const vm of this.vmEngine.getAllVms()) {
      if (!isContainerType(vm.type)) continue;
      const data = this.widgetData(vm.id);
      if (!data) continue;
      out.push({
        id: vm.id,
        zOrder: data.zOrder,
        rect: { x: data.x, y: data.y, width: data.width, height: data.height },
      });
    }
    return out;
  }

  // ---------- 归属（I5 唯一写入口） ----------

  /** 归属三态判定并落库（§2.4）。只在事务内调用（I6：与触发操作同一事务）；
   *  rectOf = 移动后矩形——算术或 model 读，事务内不许读 vm（§6.6-1） */
  reconcileParents(ids: string[], rectOf: (id: string) => IRect): void {
    for (const id of ids) this.reconcileOne(id, rectOf);
  }

  /** 创建即归属（§4.2）：只服务「工具在事务外新建」的件——守卫后交给
   *  adoptByLanding（参与资格同源）。只读宿主不写。批量上下文的创建事件
   *  **不重判**——重判会让副本、恢复件与原状态分叉（审查三轮 P2；真引擎回归
   *  frameAdoptionFidelity.test）：undo·redo 恢复的是既有状态；粘贴副本的归属
   *  由 ClipboardService 在粘贴批收尾后显式调 adoptByLanding（§4.7）。
   *  拖动/微移落点不经此处，仍是 §2.4 三态滞回 */
  adoptOnCreate(id: string): void {
    if (!this.viewport.editable$.value) return;
    if (this.inBatchTransaction) return;
    this.adoptByLanding([id]);
  }

  /** 自动归属的落点判定（§4.2/§4.7，创建与粘贴收尾共用）：只处理「无父且可自动
   *  归属」的件，完全落进某存活容器（多容器取最上者）即设父并钳制其层级（I3）；
   *  跨出边界保持顶层。矩形 = 落库值直读 model。
   *  - 已带 parentId 的件不动：归属是既定事实（粘贴桶映射 / 快照给足）。交给三态
   *    判据会把「框外子」按完全离开清父——副本与原件分叉；
   *  - 画笔与连线不参与（isAutoAdoptableType）：模型矩形是占位值。
   *  调用方负责事务与撤销窗收口 */
  adoptByLanding(ids: string[]): void {
    for (const id of ids) {
      const data = this.widgetData(id);
      if (!data || data.parentId !== undefined || !isAutoAdoptableType(data.type)) continue;
      this.reconcileOne(id, (x) => this.modelRectOf(x));
    }
  }

  private reconcileOne(id: string, rectOf: (id: string) => IRect): void {
    const data = this.widgetData(id);
    if (!data || !canReconcileContainment(data.type)) return;
    const frames = this.liveFrames().filter((f) => f.id !== id);
    const hasParent = data.parentId !== undefined && frames.some((f) => f.id === data.parentId);
    // 父容器可能同在本次移动集（shift 多选拖容器+其子）——rectOf 已含位移，
    // 不得退回 model 旧值
    const parentId = hasParent ? data.parentId : undefined;
    const parentRect = parentId ? rectOf(parentId) : null;
    const update = resolveParentUpdate({
      parentId,
      parentRect,
      selfRect: rectOf(id),
      frames,
    });
    if (update === null) return;
    this.engine.getModelById(id)?.update({ parentId: update } as never);
    // I3 钳制（审查 P1）：清父分支（undefined）不钳——已与该容器无父子关系
    if (typeof update === 'string') this.clampFrameBelowChildren(update);
  }

  // ---------- 图层钳制（I3）与移出 ----------

  /** 归属钳制（审查 P1）：设父后容器必须在子之下——否则「先有内容、后画
   *  泳道、再拖入」时容器 zOrder 更高、白底不透明盖住子元素。只在调用方的
   *  事务内使用（不开事务、不 stopCapturing——自开会把一次拖拽裂成两个 undo
   *  项）；读 model 现算（§6.6-1——vm root 是合批旧值）。图层命令另有钳制入口
   *  （computeLayerClamps）；粘贴不做事后钳制而是容器先入批——同事务内紧随
   *  创建的写入对刚建 vm 的观察者不可见（yjs 不为本事务新建的类型登记变更） */
  private clampFrameBelowChildren(frameId: string): void {
    const key = clampFrameZOrder(this.allZOrders(), frameId, this.childIds(frameId));
    if (key === null) return; // 容器已在全部子之下——零写
    this.engine.getModelById(frameId)?.update({ zOrder: key } as never);
  }

  /** 图层命令的容器额外钳制（§4.8）：post = 调用方叠加 delta 后的 zOrder 表；
   *  多容器顺序钳制（前一容器的落位进表再算下一个，防同区间 key 冲突）。
   *  平台层（layerService）经 IFrameLookup 消费——platform 不 import widgets */
  computeLayerClamps(
    post: ReadonlyArray<{ id: string; zOrder: string }>,
  ): Array<{ id: string; zOrder: string }> {
    const table = new Map(post.map((p) => [p.id, p.zOrder] as const));
    const out: Array<{ id: string; zOrder: string }> = [];
    for (const vm of this.vmEngine.getAllVms()) {
      if (vm.type !== 'FRAME') continue;
      const items = [...table].map(([id, zOrder]) => ({ id, zOrder }));
      const key = clampFrameZOrder(items, vm.id, this.childIds(vm.id));
      if (key !== null) {
        out.push({ id: vm.id, zOrder: key });
        table.set(vm.id, key);
      }
    }
    return out;
  }

  /** 框选容器归并闭包（§4.3）：容器清单/子表按手势快照一次（拖框期间文档
   *  不变——groupFilter 同款口径）；无容器返回 null。组互斥（不拆组）经
   *  groups 投影现算命中集涉及的组 */
  createMarqueeFrameFilter(
    groups: {
      groupOf(id: string): string | undefined;
      membersOf(groupId: string): string[];
    } | null,
  ): ((hitIds: string[], marquee: IRect) => string[]) | null {
    const frameList = this.liveFrames().map((f) => ({ id: f.id, rect: f.rect }));
    if (frameList.length === 0) return null;
    return (hitIds: string[], marquee: IRect): string[] => {
      // 本次结果涉及的、存活成员 ≥2 的组的全部成员（§4.3 第 2 步）
      const groupedIds = new Set<string>();
      if (groups) {
        for (const id of hitIds) {
          const g = groups.groupOf(id);
          if (!g) continue;
          const members = groups.membersOf(g);
          if (members.length >= 2) for (const m of members) groupedIds.add(m);
        }
      }
      return mergeFramesIntoSelection({
        ids: hitIds,
        marquee,
        frames: frameList,
        childIdsOf: (fid) => this.childIds(fid),
        groupedIds,
      });
    };
  }

  /** 右键「移出容器」（§5.3）：选中集里有 parentId 的全部清父，单事务一步
   *  undo。锚定线拒绝（I2）：清一个任何路径都不读的 stale 字段只会产出
   *  无意义 undo 项 */
  detachSelection(): void {
    if (!this.viewport.editable$.value) return;
    const ids = this.selectorRef.selected$.value.filter((id) => this.detachable(id));
    if (ids.length === 0) return;
    this.engine.transact(() => {
      for (const id of ids) {
        this.engine.getModelById(id)?.update({ parentId: undefined } as never);
      }
    });
    this.historyRef.stopCapturing();
  }

  /** 可移出判定：持有 parentId 且非锚定线（I2 写侧拒绝同款） */
  private detachable(id: string): boolean {
    const d = this.widgetData(id);
    if (d === undefined || d.parentId === undefined) return false;
    return canBeFrameChild(d);
  }

  /** 「移出容器」可用态（菜单禁用判定）：选中集存在可移出件且可写 */
  canDetachSelection(): boolean {
    if (!this.viewport.editable$.value) return false;
    return this.selectorRef.selected$.value.some((id) => this.detachable(id));
  }

  /** 标题编辑入口（§4.10：单击已选中容器经 onActivate 分派至此；只读早退在
   *  协作者内）。world 命中泳道表头时进该道编辑。editor 未组装时静默 no-op */
  enterTitleEdit(id: string, world?: { x: number; y: number }): boolean {
    if (isWidgetLocked(this.engine, id)) return false;
    return this.titleEditor?.enterTitleEdit(id, world) ?? false;
  }

  /** 泳道数切换（docs/04-widgets-and-diagrams/bpmn.md）：双态都生效——增长无损撑大、缩减清比例 */
  setLaneCount(id: string, count: number): void {
    this.laneCommands.setLaneCount(id, count);
  }

  /** 画布内「+ 追加并行泳道」（1→2 也可用；最多 8 道）：无损撑大容器，单步撤销 */
  appendParallelLane(id: string): void {
    this.laneCommands.appendParallelLane(id);
  }

  /** 等分泳道（高度/宽度）：清 laneRatios 即回落到等分 */
  equalizeLanes(id: string): void {
    this.laneCommands.equalizeLanes(id);
  }

  /** 分隔线拖拽落库（只写比例；同值零写） */
  setLaneRatios(id: string, ratios: number[] | undefined): void {
    this.laneCommands.setLaneRatios(id, ratios);
  }

  /** 画布内「+ 并列池」：相邻 24px 建同尺寸/同表头朝向/同泳道结构的池并选中，单步撤销 */
  createSiblingPool(id: string): void {
    this.laneCommands.createSiblingPool(id);
  }

  /** 画布内浮层的手势入口（组合根注入 selector.lineGestureHook，先于容器命中） */
  handleLaneGestureDown(world: IPoint): boolean {
    return this.laneOverlay?.handleGestureDown(world) ?? false;
  }

  /** 浮层即时刷新（组合根：矩形缩放开始 / 编辑会话进出时让「+」立即隐显） */
  refreshLaneOverlay(): void {
    this.laneOverlay?.refresh();
  }

  /** Quick-Add 归属探针：源件的存活父容器 id（非 FRAME / 孤儿返回 null） */
  liveFrameOf(widgetId: string): string | null {
    const data = this.widgetData(widgetId);
    const parentId = data && !isContainerType(data.type) ? data.parentId : undefined;
    return typeof parentId === 'string' && this.isFrame(parentId) ? parentId : null;
  }

  /** Quick-Add 新节点落进父容器：同一事务写 parentId + 钳制 zOrder + 越界撑大；**不 stopCapturing** */
  adoptQuickAddChild(parentId: string, childId: string, rect: IRect): void {
    this.laneCommands.adoptQuickAddChild(parentId, childId, rect);
  }

  private frameDataOf(id: string): (FrameData & IRect) | null {
    const data = this.engine.getModelById(id)?.toJSON();
    return data && data.type === 'FRAME' ? data : null;
  }

  // ---------- 读取工具 ----------

  private widgetData(id: string): FrameWidgetSnapshot | undefined {
    return this.engine.getModelById(id)?.toJSON() as never;
  }

  private modelRectOf(id: string): IRect {
    const d = this.widgetData(id);
    return { x: d?.x ?? 0, y: d?.y ?? 0, width: d?.width ?? 0, height: d?.height ?? 0 };
  }

  private allZOrders(): Array<{ id: string; zOrder: string }> {
    return this.vmEngine
      .getAllVms()
      .map((vm) => ({ id: vm.id, zOrder: this.widgetData(vm.id)?.zOrder ?? '' }));
  }
}
