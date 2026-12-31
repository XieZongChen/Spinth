import { BehaviorSubject, Subject, type Observable } from 'rxjs';
import { Disposable } from '../../base/disposable';
import { widgetFamilyOf } from '../../types';
import { markRender } from '../../common/render';
import { DRAG_TRACTION_SCREEN } from '../../common/interaction';
import type { IRect } from '../../common/geometry';
import type {
  IDataEngineService,
  IDragCommit,
  IEdgeAutoScrollService,
  IFamilyInteractionDelegate,
  IFrameLookup,
  IGestureArbiterReader,
  IGroupLookup,
  IHistoryService,
  IPointerEventInfo,
  ISelectorActivation,
  ISelectorService,
  ISnapService,
  IViewportService,
  IVmEngineService,
  WidgetFamily,
} from '../../types';
import { SelectorVm, syncSelectionFrame } from './selectorVm';
import { buildFrameMarqueeFilter, MarqueeSession, type IMarqueeContext } from './selectorMarquee';
import { familyPointerDown } from './selectorFamilyGate';
import { SelectionVm } from './selectionVm';
import {
  applyDragMove,
  cancelDrag,
  createDragState,
  finishDragGesture,
  type DragState,
  type ISelectorDragContext,
} from './selectorDragOps';
import { SelectorClonePreview } from './selectorClonePreview';
import { planSelectionDown } from './selectorSelectionPlan';
import {
  allLockedInSelection,
  filterUnlockedIds,
  isWidgetLocked,
  LOCKED_HINT_CODE,
  lockedSkippedCode,
} from './lockOps';

/** SelectorService 构造核心依赖 */
export interface ISelectorCore {
  readonly viewport: IViewportService;
  readonly vmEngine: IVmEngineService;
  readonly engine: IDataEngineService;
  readonly history: IHistoryService;
}

/** SelectorService 构造协作者与策略依赖 */
export interface ISelectorDeps {
  readonly refLine: ISnapService;
  readonly groups?: IGroupLookup | null;
  readonly frames?: IFrameLookup | null;
  readonly edgeScroll?: IEdgeAutoScrollService | null;
  readonly gestureArbiter?: IGestureArbiterReader;
  readonly gridSnapOn?: () => boolean;
}

/**
 * 选中服务（docs/03-render-and-interaction/selection-and-transform.md）：cursor 模式的点选/框选/拖拽。
 * 拖拽中只做视觉反馈（vm.root.position + 选区框），松手统一 transact 落库——数据流铁律的例外条款。
 */
export class SelectorService extends Disposable implements ISelectorService {
  readonly selected$ = new BehaviorSubject<string[]>([]);
  /** 拖拽中的每帧通知：RectEditor 等跟随框订阅它实时重定位 */
  readonly dragMove$ = new Subject<void>();
  private readonly activatedSubject = this.ownSubject<ISelectorActivation>();
  /** 单击「已选中」元素的只读激活事件流（EditRouterService 订阅分派） */
  readonly activated$: Observable<ISelectorActivation> = this.activatedSubject;
  private readonly dragCommittedSubject = this.ownSubject<IDragCommit>();
  /** 拖拽松手落库后、stopCapturing 前同步发出的提交流 */
  readonly dragCommitted$: Observable<IDragCommit> = this.dragCommittedSubject;
  private readonly cloneDragCommittedSubject = this.ownSubject<IDragCommit>();
  /** Alt+拖拽克隆松手同步发出的提交流 */
  readonly cloneDragCommitted$: Observable<IDragCommit> = this.cloneDragCommittedSubject;
  private readonly hintSubject = this.ownSubject<string>();
  /** 锁定拦截与跳过轻提示流 */
  readonly hint$: Observable<string> = this.hintSubject;
  /** 按控件族登记的子元素级交互委托表 */
  private readonly familyDelegates = new Map<WidgetFamily, IFamilyInteractionDelegate>();

  /** 按控件族注册子元素级交互委托，返回可释放句柄 */
  registerFamilyDelegate(
    family: WidgetFamily,
    delegate: IFamilyInteractionDelegate,
  ): { dispose(): void } {
    this.familyDelegates.set(family, delegate);
    return {
      dispose: () => {
        if (this.familyDelegates.get(family) === delegate) {
          this.familyDelegates.delete(family);
        }
      },
    };
  }

  private dragState: DragState | null = null;
  /** 拖拽操作上下文（initialize 后构造；ops 无状态——状态归本类字段） */
  private dragCtx!: ISelectorDragContext;
  /** 尝试拖拽全锁选区时的按下起点（越过起拖阈值后提示一次并切 not-allowed 光标） */
  private lockedDrag: { x: number; y: number; active: boolean } | null = null;
  /** 框选会话（状态封装于会话内；本类只持可空引用参与 isDragging 判定） */
  private marquee: MarqueeSession | null = null;
  /** 框选会话上下文（initialize 后构造） */
  private marqueeCtx!: IMarqueeContext;
  /** 当前接管指针序列的控件族交互委托 */
  private activeFamilyDelegate: IFamilyInteractionDelegate | null = null;
  /** 按下时控件是否已在选区（松手未拖动 → 激活编辑的判据，同通用拖拽的 wasSelected） */
  private familyDragWasSelected = false;
  /** 手柄/旋转手势抑制单击激活：生命周期 = 手势本身（rectEditor down 置位、
   *  手势终止单源清除）；本类只读判定——blur/多指/pointercancel 都不是手势
   *  终止，泄掉即松手误进编辑（edit 早退保留预览 scale，框与图形脱节）。 */
  suppressClickActivation = false;
  /** 一次性抑制下一次松手激活（树工具建图用；selector 自消费、cancel 清除，不复用手势位） */
  private nextClickSuppressed = false;
  private selectorVm!: SelectorVm;
  private selectionVm!: SelectionVm;
  /** Alt+拖拽克隆虚影（交互层视觉代理；原件不动） */
  private clonePreview!: SelectorClonePreview;

  private readonly viewport: IViewportService;
  private readonly vmEngine: IVmEngineService;
  private readonly engine: IDataEngineService;
  private readonly history: IHistoryService;
  private readonly refLine: ISnapService;
  private readonly groups: IGroupLookup | null;
  private readonly frames: IFrameLookup | null;
  private readonly edgeScroll: IEdgeAutoScrollService | null;
  private readonly gestureArbiter: IGestureArbiterReader | null;
  private readonly gridSnapOn: () => boolean;

  constructor(core: ISelectorCore, deps: ISelectorDeps) {
    super();
    this.viewport = core.viewport;
    this.vmEngine = core.vmEngine;
    this.engine = core.engine;
    this.history = core.history;
    this.refLine = deps.refLine;
    this.groups = deps.groups ?? null;
    this.frames = deps.frames ?? null;
    this.edgeScroll = deps.edgeScroll ?? null;
    this.gestureArbiter = deps.gestureArbiter ?? null;
    this.gridSnapOn = deps.gridSnapOn ?? (() => false);
  }

  initialize(): void {
    this.selectorVm = new SelectorVm(this.viewport.optionLayer, () => this.viewport.vpScale$.value);
    // 克隆虚影先于 SelectionVm 构造：opacity 轮廓在选中框之下
    this.clonePreview = new SelectorClonePreview(
      this.viewport.optionLayer,
      () => this.viewport.vpScale$.value,
    );
    this.selectionVm = new SelectionVm(
      this.viewport.optionLayer,
      () => this.viewport.vpScale$.value,
    );
    // 拖拽操作 ctx（docs/01-architecture/conventions.md）：onDragCommitted 转发可空字段
    this.dragCtx = {
      viewport: this.viewport,
      vmEngine: this.vmEngine,
      engine: this.engine,
      history: this.history,
      selectionVm: this.selectionVm,
      dragMove$: this.dragMove$,
      gridSnapOn: () => this.gridSnapOn(),
      refLine: this.refLine,
      clonePreview: this.clonePreview,
      onCloneDragCommitted: (ids, dx, dy) => this.cloneDragCommittedSubject.next({ ids, dx, dy }),
      onDragCommitted: (ids, dx, dy) => this.dragCommittedSubject.next({ ids, dx, dy }),
      // 容器归属（docs/04-widgets-and-diagrams/containers-and-frames.md）：commitDrag 事务内回写（I6）
      reconcileParents: (ids, rectOf) => this.frames?.reconcileParents(ids, rectOf),
    };
    this.marqueeCtx = {
      vmEngine: this.vmEngine,
      setSelected: (ids) => this.setSelected(ids),
      getFamilyDelegate: (family) => this.familyDelegates.get(family) ?? null,
      selectorVm: this.selectorVm,
      isLocked: (id) => isWidgetLocked(this.engine, id),
    };
    this.addDisposable(this.selected$.subscribe(() => this.syncSelectionVm()));

    this.viewport.registerGlobalEventListener('cursor', {
      onPointerDown: (e) => this.onPointerDown(e),
      onPointerMove: (e) => this.onPointerMove(e),
      onPointerUp: (e) => this.onPointerUp(e),
      onPointerUpOutside: (e) => this.onPointerUp(e),
      // 手势取消：pointercancel/blur/切工具——终止不落库。
      // 拖拽预览回弹（数据从未写入，root 停在预览位须复位）；框选蓝框隐藏
      onPointerCancel: () => this.onPointerCancel(),
    });

    // 选中元素数据变化（远端/undo）→ 选区框跟随
    this.addDisposable(
      this.engine.onModelCreated$.subscribe(() => this.syncSelectionVm()),
      this.selected$.subscribe(() => this.subscribeSelectedVms()),
      // 选中元素被删（undo 删除/远端删除——不走 removeSelected 的路径）：
      // 从选区剔除已删 id，否则选区框没人重画、残留在原位置
      // （拖出成新图后 undo：新图被回滚，框留在原地）
      this.engine.onModelRemoved$.subscribe((ids) => {
        const dead = new Set(ids);
        if (this.selected$.value.some((id) => dead.has(id))) {
          this.setSelected(this.selected$.value.filter((id) => !dead.has(id)));
        } else {
          this.syncSelectionVm(); // 框内元素被删也重画（多选成员被 undo）
        }
      }),
    );
  }

  private vmSubscriptions = new Map<string, () => void>();

  /** dev 调试：选区框当前矩形 */
  get __selectionFrame(): IRect | null {
    return this.selectionVm.bounds;
  }

  /** 订阅选中 vm 的状态变化，实时同步选区框 */
  private subscribeSelectedVms(): void {
    for (const dispose of this.vmSubscriptions.values()) dispose();
    this.vmSubscriptions.clear();
    for (const id of this.selected$.value) {
      const vm = this.vmEngine.getVmById(id);
      if (!vm) continue;
      const sub = vm.onStateChanged$.subscribe(() => this.syncSelectionVm());
      this.vmSubscriptions.set(id, () => sub.unsubscribe());
    }
  }

  setSelected(ids: string[]): void {
    const prev = this.selected$.value;
    // 派发 onSelected$（diff 增删）
    const prevSet = new Set(prev);
    const nextSet = new Set(ids);
    for (const vm of this.vmEngine.getAllVms()) {
      const now = nextSet.has(vm.id);
      if (prevSet.has(vm.id) !== now) {
        vm.onSelected$.next(now);
      }
    }
    this.selected$.next(ids);
  }

  /** 删除选中：锁定过滤 + 容器级联 + 一次事务 */
  removeSelected(): void {
    const selected = this.selected$.value;
    if (selected.length === 0) return;
    const ids = filterUnlockedIds(this.engine, selected);
    if (ids.length === 0) {
      this.hintSubject.next(LOCKED_HINT_CODE);
      return;
    }
    const skipped = selected.length - ids.length;
    const all = this.frames ? this.frames.expandForCascade(ids) : ids;
    this.engine.removeByIds(all);
    this.setSelected([]);
    if (skipped > 0) this.hintSubject.next(lockedSkippedCode(skipped));
  }

  /** 缩放流程中由 RectEditor 调用：选区框实时跟随被缩放的形状 */
  updateSelectionFrame(rect: IRect): void {
    this.selectionVm.moveTo(rect);
  }

  // ---------- pointer handlers ----------

  get isDragging(): boolean {
    return this.dragState !== null || this.marquee !== null || this.activeFamilyDelegate !== null;
  }

  /** 元素拖拽预览中的 id（culling 复核用；框选/脑图拖拽不走 dragState，恒空） */
  get previewIds(): readonly string[] {
    return this.dragState?.ids ?? [];
  }
  private onPointerDown(e: IPointerEventInfo): void {
    // 画布辅助浮层与连线端点手柄优先仲裁（生命线浮层 > 泳道浮层 > 连线端点）
    if (this.gestureArbiter?.handlePointerDown(e.world)) return;
    const hits = this.vmEngine.getVmByPoint(e.world);
    const top = hits[0];
    const family = top ? widgetFamilyOf(top.type) : null;
    const familyDelegate = family ? (this.familyDelegates.get(family) ?? null) : null;
    if (top && familyDelegate && !isWidgetLocked(this.engine, top.id)) {
      const gate = familyPointerDown(
        familyDelegate,
        top,
        e,
        (id) => this.selected$.value.includes(id),
        (ids) => this.setSelected(ids),
      );
      if (gate.kind === 'consumed') return;
      if (gate.kind === 'dragging') {
        this.familyDragWasSelected = gate.wasSelected;
        this.activeFamilyDelegate = familyDelegate;
        return;
      }
    }
    if (top) {
      // 选择语义（shift 组切换 / Alt 进组直选 / Alt 已选中延迟拆组）在纯函数内判定
      const plan = planSelectionDown({
        topId: top.id,
        e,
        current: this.selected$.value,
        groups: this.groups,
      });
      if (plan.selectionChanged) this.setSelected(plan.ids);
      // 容器级联展开：会话 ids = 展开后全集（预览/落库/取消带子），selectedIds 保持展开前
      const sessionIds = this.frames ? this.frames.expandForCascade(plan.ids) : plan.ids;
      const dragState = createDragState(this.dragCtx, sessionIds, e, plan.wasSelected, plan.ids, {
        cloneCandidate: plan.cloneCandidate,
        altClickTarget: plan.altClickTarget,
      });
      if (dragState) {
        this.dragState = dragState;
      } else if (plan.ids.length > 0 && allLockedInSelection(this.engine, plan.ids)) {
        this.lockedDrag = { x: e.world.x, y: e.world.y, active: false };
      }
    } else {
      if (!e.shiftKey && this.selected$.value.length > 0) {
        this.setSelected([]);
      }
      // 容器归并闭包按手势建一次（docs/04-widgets-and-diagrams/containers-and-frames.md；构建拆至
      // buildFrameMarqueeFilter——平台层不 import widgets/frame）
      this.marquee = new MarqueeSession(
        this.marqueeCtx,
        e.world,
        e.screen,
        this.groups,
        buildFrameMarqueeFilter(this.frames, this.groups),
      );
    }
  }

  private onPointerMove(e: IPointerEventInfo): void {
    if (this.activeFamilyDelegate) {
      this.activeFamilyDelegate.dragMove(e.world);
      this.dragMove$.next();
      this.edgeScroll?.update(e.screen, this.activeFamilyDelegate.isDragMoved ?? false);
      return;
    }
    if (this.dragState) {
      applyDragMove(this.dragCtx, this.dragState, e);
      this.edgeScroll?.update(e.screen, this.dragState.moved);
      return;
    }
    if (this.lockedDrag) {
      if (
        !this.lockedDrag.active &&
        Math.hypot(e.world.x - this.lockedDrag.x, e.world.y - this.lockedDrag.y) >=
          DRAG_TRACTION_SCREEN / (this.viewport.vpScale$.value || 1)
      ) {
        this.lockedDrag.active = true;
        this.viewport.setHoverCursor?.('not-allowed');
        this.hintSubject.next(LOCKED_HINT_CODE);
      }
      return;
    }
    if (this.marquee) {
      this.marquee.move(e.world, e.screen);
      this.edgeScroll?.update(e.screen, this.marquee.moved);
    }
  }

  /** 抑制下一次 pointerup 的单击激活（树工具按下建图后调用） */
  suppressNextClickActivation(): void {
    this.nextClickSuppressed = true;
  }
  private clearLockedDragFeedback(): void {
    if (this.lockedDrag?.active) this.viewport.setHoverCursor?.(null);
    this.lockedDrag = null;
  }

  private onPointerCancel(): void {
    this.clearLockedDragFeedback();
    this.nextClickSuppressed = false;
    this.edgeScroll?.stop();
    if (this.dragState) {
      cancelDrag(this.dragCtx, this.dragState); // 预览回弹 + 参考线收起；清空归本类
      this.dragState = null;
    }
    if (this.marquee) {
      this.marquee.cancel();
      this.marquee = null;
    }
    if (this.activeFamilyDelegate) {
      this.activeFamilyDelegate.dragCancel?.();
      this.activeFamilyDelegate = null;
    }
    this.syncSelectionVm();
    markRender();
  }

  private onPointerUp(e: IPointerEventInfo): void {
    this.clearLockedDragFeedback();
    // 手势抑制只读不消费（rectEditor 清）；一次性抑制（树工具建图）在此消费
    const once = this.nextClickSuppressed;
    this.nextClickSuppressed = false;
    const suppressClick = this.suppressClickActivation || once;
    this.edgeScroll?.stop();
    if (this.activeFamilyDelegate) {
      const delegate = this.activeFamilyDelegate;
      this.activeFamilyDelegate = null;
      const result = delegate.dragEnd(e.world);
      if (result === 'click' && !e.shiftKey && !suppressClick && this.familyDragWasSelected) {
        const top = this.vmEngine.getVmByPoint(e.world)[0];
        if (top && this.selected$.value.includes(top.id))
          this.activatedSubject.next({ id: top.id, type: top.type, world: e.world });
      }
      return;
    }
    if (this.dragState) {
      const d = this.dragState;
      // 未拖动 = Alt 延迟拆组或单击激活；拖动 = 普通落库/Alt 克隆
      const finish = finishDragGesture(this.dragCtx, d, e.altKey);
      this.dragState = null;
      this.refLine.hideMatches();
      this.syncSelectionVm();
      if (finish.kind === 'alt-click') {
        this.setSelected([finish.id]);
      } else if (finish.kind === 'none' && !d.moved && d.wasSelected) {
        // 单选限定：多选/编组整组态下再点成员是确认选区，不打开成员编辑器；
        // 手柄手势抑制同拦（多指下第二指在手势期点已选中件，up 不得激活）
        this.maybeActivateOnClick(e, suppressClick);
      }
      return;
    }
    if (this.marquee) {
      const m = this.marquee;
      this.marquee = null; // 先置空再收尾——收尾回调期 isDragging 已为 false（原时序）
      m.finish(this.selected$.value);
      return;
    }
    this.maybeActivateOnClick(e, suppressClick);
  }
  /** 单击已选中件的编辑激活（拖拽未起分支与常规收尾同判定）：shift/手势抑制/非单选不激活 */
  private maybeActivateOnClick(e: IPointerEventInfo, suppressClick: boolean): void {
    if (e.shiftKey || suppressClick) return;
    if (this.selected$.value.length !== 1) return;
    const top = this.vmEngine.getVmByPoint(e.world)[0];
    if (top && this.selected$.value.includes(top.id)) {
      this.activatedSubject.next({ id: top.id, type: top.type, world: e.world });
    }
  }
  /** 向轻提示流广播消息（命令层锁定跳过提示复用） */
  emitHint(message: string): void {
    this.hintSubject.next(message);
  }

  private syncSelectionVm(): void {
    // 同步逻辑拆至 syncSelectionFrame（审查 400 行拆分，语义逐字搬移）
    syncSelectionFrame({
      selectionVm: this.selectionVm,
      ids: this.selected$.value,
      getVmById: (id) => this.vmEngine.getVmById(id),
      getFocusFrame: () => {
        for (const d of this.familyDelegates.values()) {
          const frame = d.getFocusFrame?.();
          if (frame) return frame;
        }
        return null;
      },
      dragMoved: !!this.dragState?.moved,
      isLocked: (id) => isWidgetLocked(this.engine, id),
    });
  }
  /** 公开重画入口：脑图焦点变化（Tab 建子/方向键导航）不改 selected$，由组合根 */
  refreshSelectionFrame(): void {
    this.syncSelectionVm();
  }
}
