import { BehaviorSubject, type Observable } from 'rxjs';
import { Disposable } from '../../base/disposable';
import { GESTURE_PRIORITY, LineTypeSchema } from '../../types';
import type {
  IDataEngineService,
  IEditingService,
  IGestureArbiterRegistrar,
  IHistoryService,
  IInteractionStateReader,
  IPointerEventInfo,
  IPointerHandlers,
  ISelectorService,
  IViewportService,
  IVmEngineService,
  ShapeType,
  LineType,
} from '../../types';
import { effectivePath } from './route/lineMath';
import { toPoints } from './route/linePath';
import type { LineVm } from './lineVm';
import type { IHostGeom, IRect } from '../../common/geometry';
import type { Point } from 'pixi.js';
import type { LineHoverOverlay } from './hover/lineHoverOverlay';
import { isWidgetLocked } from '../../platform/selector/lockOps';
import type {
  LineQuickAddService,
  ILineAnchorData,
  QuickAddDirection,
} from './draw/lineQuickAddService';
import { createLineCollaborators } from './lineCollaborators';
import type { LineAnchorFollowService } from './anchor/lineAnchorFollowService';
import type { LineEndpointDragService } from './handles/lineEndpointDragService';
import type { LineTextSlideService } from './text/lineTextSlideService';
import { LineTextEditor } from './text/lineTextEditor';
import { LineEndLabelEditor } from './text/lineEndLabelEditor';
import type { LineEnd } from './text/lineEndLabel';
import type { ILineDrawPolicy } from './anchor/lineAxisAnchor';
import type { LineDrawSession } from './draw/lineDrawSession';
import { LINE_WIDTH_STEPS } from './lineOptions';
import { nearestLineEndpoint } from './route/lineHitTest';

/**
 * 连接线交互层（docs/03-render-and-interaction/connectors-and-routing.md）：line 工具按下→拖出→松手；
 * 悬停控件吸附边锚点（nearestJoin）；ELBOWED 拉线过程实时正交路由；
 * 绑定后节点移动 → 线跟随重路由（订阅节点 onStateChanged$）。
 * 线上文字：双击已选中的线 → 在双击位置 ratio 处编辑（onLineDblClick，
 * 拍板单击不进编辑——线身单击是段滑移/胶囊手势，docs/03-render-and-interaction/connectors-and-routing.md）。
 */
// 线型/线宽选项表单源在 lineOptions；re-export 保持消费路径（§3.3 先例）
export { LINE_TYPE_OPTIONS, LINE_WIDTH_STEPS, LINE_WIDTH_OPTIONS } from './lineOptions';

function pushStack<T>(list: T[], item: T): { dispose(): void } {
  list.push(item);
  return {
    dispose: () => {
      const i = list.lastIndexOf(item);
      if (i >= 0) list.splice(i, 1);
    },
  };
}

function findTop<T, R>(list: readonly T[], pick: (item: T) => R, empty: R): R {
  for (let i = list.length - 1; i >= 0; i--) {
    const r = pick(list[i]!);
    if (r !== empty) return r;
  }
  return empty;
}

/** LineService 构造核心依赖 */
export interface ILineCore {
  readonly viewport: IViewportService;
  readonly engine: IDataEngineService;
  readonly vmEngine: IVmEngineService;
  readonly selector: ISelectorService;
  readonly history: IHistoryService;
}

/** LineService 构造协作者与策略依赖 */
export interface ILineServiceDeps {
  readonly editing: IEditingService;
  readonly gestureArbiter?: IGestureArbiterRegistrar;
  readonly interaction?: Pick<IInteractionStateReader, 'isEditing' | 'isTransformBusy'>;
  readonly gridSnapOn?: () => boolean;
  readonly anchorFollow?: LineAnchorFollowService;
  readonly quickAdd?: {
    readonly defaultShapeType: () => ShapeType;
    readonly parentOf: (srcId: string) => string | null;
    readonly adopt: (parentId: string, childId: string, rect: IRect) => void;
  };
}

export class LineService extends Disposable {
  /** 工具默认线型（会话级，docs/04-widgets-and-diagrams/widget-system.md）：双创建链共享 */
  private defaultLineTypeValue: LineType = 'ELBOWED';
  readonly defaultLineType$ = new BehaviorSubject<LineType>('ELBOWED');

  private readonly quickAddDeps?: {
    defaultShapeType: () => ShapeType;
    parentOf: (srcId: string) => string | null;
    adopt: (parentId: string, childId: string, rect: IRect) => void;
  };

  /** 工具默认线宽（会话级，docs/04-widgets-and-diagrams/widget-system.md）：四档 1/1.5/2/4，默认 1.5——双创建链共享 */
  private defaultStrokeWidthValue = 1.5;
  readonly defaultStrokeWidth$ = new BehaviorSubject<number>(1.5);

  get defaultStrokeWidth(): number {
    return this.defaultStrokeWidthValue;
  }

  /** 工具坞/ActionBar 写通道：档位制（非档位值静默拒绝） */
  setDefaultStrokeWidth(w: number): void {
    if (!LINE_WIDTH_STEPS.includes(w as (typeof LINE_WIDTH_STEPS)[number])) return;
    if (w === this.defaultStrokeWidthValue) return;
    this.defaultStrokeWidthValue = w;
    this.defaultStrokeWidth$.next(w);
  }

  get defaultLineType(): LineType {
    return this.defaultLineTypeValue;
  }

  /** 工具坞二级菜单写通道（zod 校验；非手势无编辑冲突面，不做模式自查） */
  setDefaultLineType(t: LineType): void {
    const parsed = LineTypeSchema.parse(t);
    if (parsed === this.defaultLineTypeValue) return;
    this.defaultLineTypeValue = parsed;
    this.defaultLineType$.next(parsed);
  }

  /** 悬停/选中浮层协作者 */
  private overlay: LineHoverOverlay | null = null;
  /** 拉线状态机协作者（§4.2：line 工具 + quick-add 共用；initialize 内创建） */
  private drawSession!: LineDrawSession;
  /** quick-add 协作者 */
  private quickAdd: LineQuickAddService | null = null;
  /** 锚定跟随服务（组合根共享注入或独立环境自建） */
  private anchorFollow: LineAnchorFollowService | null = null;
  private readonly externalAnchorFollow: LineAnchorFollowService | null;
  /** 端点拖拽协作者 */
  private endpointDragCtl: LineEndpointDragService | null = null;
  /** 文字/段滑移协作者 */
  private segTextSlide: LineTextSlideService | null = null;
  private readonly interaction: Pick<
    IInteractionStateReader,
    'isEditing' | 'isTransformBusy'
  > | null;
  private readonly hintSubject = this.ownSubject<string>();
  /** 受限工具误操作轻提示流 */
  readonly hint$: Observable<string> = this.hintSubject;
  private readonly gridSnapOn: () => boolean;
  private readonly drawPolicies: Array<() => ILineDrawPolicy | undefined> = [];
  private readonly smartFlowResolvers: Array<import('../../types').SmartFlowResolver> = [];

  /** LIFO 栈式注册拉线策略提供器，返回可释放句柄 */
  registerDrawPolicy(provider: () => ILineDrawPolicy | undefined): { dispose(): void } {
    return pushStack(this.drawPolicies, provider);
  }

  /** 自栈顶向下解析当前生效的拉线策略 */
  resolveDrawPolicy(): ILineDrawPolicy | undefined {
    return findTop(this.drawPolicies, (p) => p(), undefined);
  }

  /** LIFO 栈式注册智能流型解析器，返回可释放句柄 */
  registerSmartFlowResolver(resolver: import('../../types').SmartFlowResolver): {
    dispose(): void;
  } {
    return pushStack(this.smartFlowResolvers, resolver);
  }

  /** line 模式的指针处理器（只读属性而非 initialize() 内联字面量）：多图元工具的
   *  转发者要拿到同一个对象按当前图元种类分发（docs/04-widgets-and-diagrams/sequence-diagram.md——一个
   *  CursorMode 只能注册一组处理器）。成员是箭头函数，只在事件到达时读协作者 */
  readonly drawHandlers: IPointerHandlers = {
    onPointerDown: (e) => this.drawSession.pointerDown(e),
    onPointerMove: (e) => this.drawSession.pointerMove(e),
    onPointerUp: (e) => this.drawSession.pointerUp(e),
    onPointerUpOutside: (e) => this.drawSession.pointerUp(e),
    // 手势取消：打断 ≠ 点击——settle 清零长草稿线（up 同款收尾；
    // up 读 e 处仅 flush 用，占位世界位不影响收尾语义）
    onPointerCancel: () =>
      this.drawSession.pointerUp({ world: { x: -1e5, y: -1e5 } } as IPointerEventInfo),
  };

  /** 线上文字编辑协作者 */
  private textEditor: LineTextEditor | null = null;
  /** 两端标签 plain 编辑协作者 */
  private endLabelEditor: LineEndLabelEditor | null = null;
  private get activeEditingId(): string | null {
    return this.endLabelEditor?.editingWidgetId ?? this.textEditor?.editingWidgetId ?? null;
  }

  private readonly viewport: IViewportService;
  private readonly engine: IDataEngineService;
  private readonly vmEngine: IVmEngineService;
  private readonly selector: ISelectorService;
  private readonly history: IHistoryService;

  constructor(core: ILineCore, deps: ILineServiceDeps) {
    super();
    this.viewport = core.viewport;
    this.engine = core.engine;
    this.vmEngine = core.vmEngine;
    this.selector = core.selector;
    this.history = core.history;
    this.interaction = deps.interaction ?? null;
    this.gridSnapOn = deps.gridSnapOn ?? (() => false);
    this.externalAnchorFollow = deps.anchorFollow ?? null;
    this.quickAddDeps = deps.quickAdd;
    if (deps.gestureArbiter) {
      this.addDisposable(
        deps.gestureArbiter.register(GESTURE_PRIORITY.LINE_HANDLE, (world) =>
          this.handleGestureDown(world),
        ),
      );
    }
    const editorHost = {
      hideEditOverlays: () => {
        // 编辑期手柄全收（refreshHandles 有编辑守卫不再 show；此处收掉进入前
        // 已显示的端点圆/段条——编辑框内压着胶囊手柄）
        this.overlay?.hideHandles();
      },
      refreshHandles: (ids: string[]) => {
        // 仍单选该线才恢复（原判定语义保持）
        const selected = this.selector.selected$.value;
        if (ids.length === 1 && selected.length === 1 && selected[0] === ids[0]) {
          this.overlay?.refreshHandles(ids);
        }
      },
    };
    this.textEditor = new LineTextEditor(this.engine, this.vmEngine, deps.editing, editorHost);
    this.endLabelEditor = new LineEndLabelEditor(
      {
        viewport: this.viewport,
        engine: this.engine,
        vmEngine: this.vmEngine,
        history: this.history,
      },
      { editing: deps.editing, host: editorHost },
    );
    this.addDisposable(this.textEditor, this.endLabelEditor);
  }

  initialize(): void {
    this.viewport.registerGlobalEventListener('line', this.drawHandlers);
    const c = createLineCollaborators({
      viewport: this.viewport,
      engine: this.engine,
      vmEngine: this.vmEngine,
      selector: this.selector,
      history: this.history,
      overlayHost: {
        isSessionBusy: () =>
          Boolean(
            this.drawSession.isDrawing ||
            this.activeEditingId ||
            this.interaction?.isEditing() ||
            this.endpointDragCtl?.active ||
            this.segTextSlide?.segSlideActive ||
            this.segTextSlide?.cornerDragActive ||
            this.selector.isDragging ||
            this.interaction?.isTransformBusy(),
          ),
        isEditing: () => this.activeEditingId !== null || Boolean(this.interaction?.isEditing()),
        isDrawing: () => this.drawSession.isDrawing,
        isLocked: (id) => isWidgetLocked(this.engine, id),
        quickAddPlanFor: (srcId, sb, anchor, join) =>
          this.quickAdd!.plan(srcId, sb, anchor, join, null),
      },
      getDefaultLineType: () => this.defaultLineTypeValue,
      getDefaultStrokeWidth: () => this.defaultStrokeWidthValue,
      getDefaultShapeType: () => this.quickAddDeps?.defaultShapeType() ?? 'round-rect',
      quickAddParentOf: (srcId) => this.quickAddDeps?.parentOf(srcId) ?? null,
      adoptQuickAddChild: (parentId, childId, rect) =>
        this.quickAddDeps?.adopt(parentId, childId, rect),
      gridSnapOn: () => this.gridSnapOn(),
      getDrawPolicy: () => this.resolveDrawPolicy(),
      onSettled: () => this.anchorFollow?.reattachAll(),
      onToolHint: (msg) => this.hintSubject.next(msg),
      anchorFollow: this.externalAnchorFollow ?? undefined,
      resolveSmartFlow: (req) => findTop(this.smartFlowResolvers, (f) => f(req), null),
    });
    // 协作者只构造、不登记（lineCollaborators）；登记序 = 释放序（Disposable 正向
    // 遍历）。外部注入的 anchorFollow 由组合根托管生命周期并负责 dragMove$ / onModelRemoved$ 订阅
    this.overlay = c.overlay;
    this.drawSession = c.drawSession;
    this.quickAdd = c.quickAdd;
    this.anchorFollow = c.anchorFollow;
    this.endpointDragCtl = c.endpointDragCtl;
    this.segTextSlide = c.segTextSlide;
    const owned: Array<{ dispose(): void }> = [
      this.overlay,
      this.drawSession,
      this.quickAdd,
      this.endpointDragCtl,
      this.segTextSlide,
    ];
    if (!this.externalAnchorFollow) owned.splice(3, 0, this.anchorFollow);
    this.addDisposable(...owned);
    this.overlay.initialize();
    if (typeof window !== 'undefined') {
      // 双击连线进文字编辑（拍板：单击一律不进编辑）：原生 dblclick
      // 只在两次完整 click 时触发——「单击选中后立即按下拖动」不产生该事件，
      // 天然无伪双击（自定义 350ms/8px 判定方案正因吞拖拽被否）
      window.addEventListener('dblclick', this.onLineDblClick, true);
      this.addDisposable(() => window.removeEventListener('dblclick', this.onLineDblClick, true));
    }
    // 单选连线 → 端点手柄（线几何变化时跟随）
    this.addDisposable(
      this.selector.selected$.subscribe((ids) => this.overlay?.refreshHandles(ids)),
    );
    // 独立单测环境（未注入外部 anchorFollow）保留拖拽预览跟随与删除解绑兜底订阅
    if (!this.externalAnchorFollow) {
      this.addDisposable(
        this.selector.dragMove$.subscribe(() => this.anchorFollow?.previewFollow()),
        this.engine.onModelRemoved$.subscribe((ids) => this.anchorFollow?.unbindFrom(ids)),
      );
    }
  }

  /** 四点跟随转发（rectEditor.resizeMove$ 组合根接线——本体在 LineHoverOverlay） */
  followQuickDots(): void {
    this.overlay?.followQuickDots();
  }

  /** widgetsChanged$ 驱动的选中浮层刷新（锁/解锁后 Quick-Add 点即时隐显）。
   *  拉线或端点拖拽期跳过：绘制过程写模型会触发 widgetsChanged$，此时 refreshHandles
   *  会把 showDrawFeedback 刚亮起的目标吸附指示器立即清掉。 */
  refreshOverlay(): void {
    if (this.drawSession.isDrawing || this.endpointDragCtl?.active) return;
    this.overlay?.refreshHandles(this.selector.selected$.value);
  }

  /** 双击连线 → 进文字编辑（双击位置处创建新文字 / 已有文字保持原 ratio）。
   *  原生 dblclick 只由两次完整 click 触发；第二拍 down-up 的段滑移/文字
   *  会话 moved<4 无操作，随后本事件接管（拍板：单击不进编辑） */
  private onLineDblClick = (e: MouseEvent): void => {
    // 只认画布双击：capture 相 window 监听会收到 DOM 控件（工具栏/ActionBar）
    // 的双击，坐标换算到画布后若线恰在其后方会误进编辑（A3）
    if (!(e.target instanceof HTMLCanvasElement)) return;
    if (
      !this.viewport.editable$.value ||
      this.viewport.cursorMode$.value !== 'cursor' ||
      this.drawSession.isDrawing ||
      this.activeEditingId
    )
      return;
    const world = this.viewport.clientToWorld(e.clientX, e.clientY);
    for (const vm of this.vmEngine.getVmByPoint({ x: world.x, y: world.y } as Point)) {
      if (vm.type === 'LINE') {
        // 双击内部拐点 = 恢复自动路由（手滑 pinned 的唯一反悔入口）：优先于文字/标签
        if (this.tryRestoreAutoRoute(vm.id, world)) return;
        // 两端标签优先于中部文字：命中标签盒进 plain 对应端，否则沿用 html 中部
        const end = (vm as LineVm).hitTestEndLabel(world as Point);
        if (end && this.enterEndLabelEdit(vm.id, end)) return;
        this.enterTextEdit(vm.id, world);
        return;
      }
    }
  };

  /** 双击内部拐点恢复自动路由（docs/03-render-and-interaction/connectors-and-routing.md） */
  private tryRestoreAutoRoute(id: string, world: { x: number; y: number }): boolean {
    const selected = this.selector.selected$.value;
    if (selected.length !== 1 || selected[0] !== id) return false;
    // 锁定件不改文档（与 ActionBar / 快捷样式通道同闸，锁态双击交回既有编辑逻辑）
    if (isWidgetLocked(this.engine, id)) return false;
    const model = this.engine.getModelById(id);
    if (!model) return false;
    const data = model.toJSON();
    if (data.type !== 'LINE') return false; // 按判别键收窄，免去跨类型断言
    if (data.lineType !== 'ELBOWED' || !data.pinned) return false;
    // 与 ActionBar 的 canRestoreAutoRoute 对齐：自由线没有可恢复的自动路由（rerouteLine
    // 对自由线早退）——吞掉双击只会让文字编辑点不开，交回后续逻辑
    if (!data.startNodeId && !data.endNodeId) return false;
    if ((this.segTextSlide?.hitInternalCorner(id, world) ?? -1) < 0) return false;
    this.engine.transact(() => {
      this.rerouteLine(id);
    });
    this.history.stopCapturing();
    this.overlay?.refreshHandles([id]);
    return true;
  }

  /** dev 探针：悬停点/幽灵/手柄/镂空一次取齐（debugSnapshot 只调一次） */
  getDebugState(): {
    anchors: Array<{ x: number; y: number }> | null;
    anchorActive: number | null;
    previewFollow: Array<[number, number]> | null;
    obstacles: IRect[] | null;
    segments: Array<{ x: number; y: number }> | null;
    segmentActive: number | null;
    endpointActive: number | null;
    knockout: { x: number; y: number; width: number; height: number } | null;
    ghostVisible: boolean;
    ghostMode: 'rect' | 'line' | null;
    ghostBounds: string;
  } {
    const overlay = this.overlay?.getDebugState();
    const id =
      this.activeEditingId ??
      this.selector.selected$.value.find((sid) => this.vmEngine.getVmById(sid)?.type === 'LINE');
    const vm = id ? this.vmEngine.getVmById(id) : null;
    return {
      anchors: overlay?.anchors ?? null,
      anchorActive: overlay?.anchorActive ?? null,
      previewFollow: this.anchorFollow?.previewFollowDebug ?? null,
      obstacles: this.anchorFollow?.routeObstaclesProbe ?? null,
      segments: overlay?.segments ?? null,
      segmentActive: overlay?.segmentActive ?? null,
      endpointActive: overlay?.endpointActive ?? null,
      knockout: vm && vm.type === 'LINE' ? (vm as LineVm).knockoutRectDebug : null,
      ghostVisible: overlay?.ghostVisible ?? false,
      ghostMode: overlay?.ghostMode ?? null,
      ghostBounds: overlay?.ghostBounds ?? 'empty',
    };
  }

  /** 连线手势下探：端点手柄抓取（半径 12 屏幕 px），消费 true 让 selector 跳过。 */
  handleGestureDown(world: { x: number; y: number }): boolean {
    if ((this.endpointDragCtl?.active ?? false) || this.drawSession.isDrawing) return false;
    const ids = this.selector.selected$.value;
    if (ids.length !== 1) return false;
    const vm = this.vmEngine.getVmById(ids[0]!);
    if (!vm || isWidgetLocked(this.engine, vm.id)) return false;
    if (vm.type === 'LINE') {
      const model = this.engine.getModelById(vm.id);
      if (!model) return false;
      const data = model.toJSON() as unknown as ILineAnchorData;
      const pts = effectivePath(toPoints(data.points), data.lineType);
      const tol = 12 / (this.viewport.vpScale$.value || 1);
      const { which, d } = nearestLineEndpoint(pts, world);
      // 远离两端：① 拐点手柄（G-11，8px > 胶囊显式区域 > 文字 bbox > 段身）；
      // ② 段中点胶囊抓取（显式手柄 > 文字 bbox）；③ 线上文字滑移抓取；
      // ④ 段身其余位置（参考线身任意点可拖）；否则交还 selector。
      // 文字编辑入口 = 双击连线（onLineDblClick，单击/拖拽均不进编辑）
      if (d > tol) {
        if (this.segTextSlide?.maybeCornerDragGrab(vm.id, world)) return true;
        if (this.segTextSlide?.maybeSegmentSlideGrab(vm.id, world, true)) return true;
        if (this.segTextSlide?.maybeTextSlideGrab(vm.id, world)) return true;
        return this.segTextSlide?.maybeSegmentSlideGrab(vm.id, world, false) ?? false;
      }
      return this.endpointDragCtl?.begin(vm.id, which) ?? true;
    }
    // 单选形状：四向连接点抓取（点击 = quick-add / 拖拽 = 拉线），按下建线的唯一入口
    return this.quickAdd?.maybeAnchorGrab(world) ?? false;
  }

  /** 键盘四向连续建图（Mod+Alt+方向键；docs/03-render-and-interaction/clipboard-and-shortcuts.md）：
   *  命中资格、草稿线与落定全部复用点击连接点同一管线 */
  quickAddInDirection(dir: QuickAddDirection): boolean {
    return this.quickAdd?.quickAddInDirection(dir) ?? false;
  }

  /** 节点移动时重算关联线（app.ts 契约；本体在 LineAnchorFollow 协作者）。
   *  宿主几何 = IHostGeom（局部矩形 + θ，docs/03-render-and-interaction/selection-and-transform.md） */
  reattach(nodeId: string, geom: IHostGeom): void {
    this.anchorFollow?.reattach(nodeId, geom);
  }

  /** 单线按锚点重算（轴消息平移后的兜底重算，docs/04-widgets-and-diagrams/sequence-diagram.md；
   *  本体在 LineAnchorFollow 协作者） */
  refreshLine(id: string): void {
    this.anchorFollow?.refreshLine(id);
  }

  /** 拖拽/旋转预览期的锚定线实时跟随（旋转手势经组合根接线，docs/03-render-and-interaction/selection-and-transform.md） */
  previewFollow(): void {
    this.anchorFollow?.previewFollow();
  }

  /** 切回 ELBOWED 全量重路由（app.ts 契约；本体在 LineAnchorFollow 协作者） */
  rerouteLine(id: string): void {
    this.anchorFollow?.rerouteLine(id);
  }

  // ---------- 线上文字（docs/03-render-and-interaction/connectors-and-routing.md；编辑器本体在 LineTextEditor 协作者） ----------

  /** 双击已选中的线 → 进入中部文字编辑（转发协作者） */
  enterTextEdit(id: string, world?: { x: number; y: number }): void {
    if (!this.viewport.editable$.value || isWidgetLocked(this.engine, id)) return;
    this.textEditor?.enterTextEdit(id, world);
  }

  /** 两端标签编辑入口（ActionBar / 双击标签）；true = 已开会话 */
  enterEndLabelEdit(id: string, end: LineEnd): boolean {
    if (isWidgetLocked(this.engine, id)) return false;
    return this.endLabelEditor?.enterEndLabelEdit(id, end) ?? false;
  }

  get editingWidgetId(): string | null {
    return this.activeEditingId;
  }
}
