import { Disposable } from '../../base/disposable';
import { getResizeAxis, getResizeConstraint } from '../../traits/resizeShapedTrait';
import { Subject, type Observable } from 'rxjs';
import { markRender } from '../../common/render';
import { armWindowPointerGesture } from '../../common/windowPointerGesture';
import type { IRect } from '../../common/geometry';
import type {
  IDataEngineService,
  IHistoryService,
  IInteractionStateReader,
  IResizeCommit,
  IRotateCommit,
  ISelectorService,
  ISnapService,
  IViewportService,
  IVmEngineService,
} from '../../types';
import { RectEditorVm } from './rectEditorVm';
import type { IResizeSizeBadgeState } from './resizeSizeBadge';
import { createResizeSnaps, planResize, resizeSnapsOnAxis, type HandleDir } from './resizeMath';
import { inverseRotatePoint, rotatedRectBounds } from './rotateMath';
import { RectEditorRotate, type IRectEditorRotateHost } from './rectEditorRotate';
import { MultiResizeSession } from './multiResizeSession';
import { isWidgetLocked } from '../selector/lockOps';

/** RectEditorService 构造核心依赖 */
export interface IRectEditorCore {
  readonly viewport: IViewportService;
  readonly vmEngine: IVmEngineService;
  readonly selector: ISelectorService;
  readonly engine: IDataEngineService;
  readonly history: IHistoryService;
}

/** RectEditorService 构造协作者与策略依赖 */
export interface IRectEditorDeps {
  readonly refLine: ISnapService;
  readonly interaction?: Pick<IInteractionStateReader, 'isEditing'>;
  readonly gridSnapOn?: () => boolean;
}

interface ResizeState {
  vmId: string;
  dir: HandleDir;
  start: IRect;
  /** 最近一帧的目标矩形（松手落库用它，禁止从视觉反推） */
  lastNext: IRect;
  startRotation: number;
  ratio?: number;
  pointerId: number | undefined;
}

function verticalOnlyOf(vmEngine: IVmEngineService, id: string): boolean {
  return getResizeAxis(vmEngine.getVmById(id)) === 'v';
}

/** 单选缩放编辑：拖手柄视觉缩放，松手 updateRect 落库；window 级监听保证拖出画布仍跟随。 */
export class RectEditorService extends Disposable {
  private vm!: RectEditorVm;
  private targetId: string | null = null;
  private resize: ResizeState | null = null;
  private disarmResize: (() => void) | null = null;
  private readonly rotate: RectEditorRotate;
  private multi!: MultiResizeSession;

  /** 缩放手势逐帧通知（连接点等覆盖层跟随） */
  readonly resizeMove$ = new Subject<void>();
  private readonly gridSnapOn: () => boolean;
  private readonly interaction: Pick<IInteractionStateReader, 'isEditing'> | null;

  /** θ=0 缩放的吸附/量化（数学层经它回调；组装在 resizeMath，依赖延迟取） */
  private readonly snaps = createResizeSnaps(
    () => this.refLine,
    () => this.gridSnapOn(),
    () => (this.resize ? [this.resize.vmId] : this.targetId ? [this.targetId] : []),
  );

  private readonly resizeCommittedSubject = this.ownSubject<IResizeCommit>();
  /** 缩放松手落库后、stopCapturing 前同步发出的提交流 */
  readonly resizeCommitted$: Observable<IResizeCommit> = this.resizeCommittedSubject;

  private readonly rotatePreviewSubject = this.ownSubject<void>();
  /** 旋转预览逐帧流（锚定线与快捷连接点实时跟随） */
  readonly rotatePreview$: Observable<void> = this.rotatePreviewSubject;

  private readonly rotateCommittedSubject = this.ownSubject<IRotateCommit>();
  /** 旋转松手落库事务内同步发出的提交流 */
  readonly rotateCommitted$: Observable<IRotateCommit> = this.rotateCommittedSubject;

  private readonly viewport: IViewportService;
  private readonly vmEngine: IVmEngineService;
  private readonly selector: ISelectorService;
  private readonly engine: IDataEngineService;
  private readonly history: IHistoryService;
  private readonly refLine: ISnapService;

  constructor(core: IRectEditorCore, deps: IRectEditorDeps) {
    super();
    this.viewport = core.viewport;
    this.vmEngine = core.vmEngine;
    this.selector = core.selector;
    this.engine = core.engine;
    this.history = core.history;
    this.refLine = deps.refLine;
    this.interaction = deps.interaction ?? null;
    this.gridSnapOn = deps.gridSnapOn ?? (() => false);
    this.rotate = new RectEditorRotate(
      this.rotateHost(),
      core.viewport,
      core.vmEngine,
      core.history,
    );
  }

  /** 旋转手势宿主适配 */
  private rotateHost(): IRectEditorRotateHost {
    return {
      setClickSuppression: (on) => {
        this.selector.suppressClickActivation = on;
      },
      followRotatePreview: (vm) => {
        const g = vm.getHostGeom();
        this.vm.show(g.rect, this.viewport.vpScale$.value, g.rotation);
        this.selector.updateSelectionFrame(rotatedRectBounds(g.rect, g.rotation));
      },
      commitRotate: (vmId, vm, theta) => {
        this.engine.transact(() => {
          vm.commitRotate(theta);
          this.rotateCommittedSubject.next({ id: vmId, theta });
        });
      },
      reposition: () => this.reposition(),
      emitRotatePreview: () => this.rotatePreviewSubject.next(),
      showAngleBadge: (rect, theta) => this.vm.showAngle(rect, this.viewport.vpScale$.value, theta),
      hideAngleBadge: () => this.vm.hideAngle(),
    };
  }

  initialize(): void {
    this.vm = new RectEditorVm(this.viewport.optionLayer);
    this.multi = new MultiResizeSession({
      viewport: this.viewport,
      vmEngine: this.vmEngine,
      engine: this.engine,
      selector: this.selector,
      history: this.history,
      vm: this.vm,
      resizeMove$: this.resizeMove$,
      onResizeCommitted: (id, next, start) => this.resizeCommittedSubject.next({ id, next, start }),
    });
    this.vm.onHandleDown = (dir, wx, wy, pointerId) => this.startResize(dir, wx, wy, pointerId);
    this.vm.onRotateDown = (wx, wy, pointerId) => {
      if (this.targetId && isWidgetLocked(this.engine, this.targetId)) return;
      this.rotate.begin(this.targetId, wx, wy, pointerId);
    };

    this.addDisposable(
      this.selector.selected$.subscribe((ids) => this.onSelectionChanged(ids)),
      this.viewport.vpScale$.subscribe(() => this.reposition()),
      this.viewport.vpBounds$.subscribe(() => this.reposition()),
      // 拖拽移动中实时跟随（否则边框冻结在原地，形状移走后看似“另一个方块”）
      this.selector.dragMove$.subscribe(() => {
        if (!this.resize && !this.multi?.isResizing) this.reposition();
      }),
    );
  }

  /** dev 调试：编辑器框当前矩形 */
  get __editorFrame(): IRect | null {
    return this.vm.debugRect;
  }

  /** dev 调试：缩放期尺寸胶囊状态（非缩放期 null） */
  get __sizeBadge(): IResizeSizeBadgeState | null {
    return this.vm.debugSizeBadge;
  }

  /** dev 调试：旋转实时角度胶囊状态 */
  get __angleBadge(): IResizeSizeBadgeState | null {
    return this.vm.debugAngleBadge;
  }

  /** dev 调试：旋转柄世界坐标 + 可见性（E2E 定位与入口隐藏锁用，docs/03-render-and-interaction/selection-and-transform.md） */
  get __rotateHandle(): { x: number; y: number; visible: boolean } | null {
    return this.vm.debugRotateHandle;
  }

  /** dev 调试：当前生效的边热区方向（只沿纵轴缩放的件不出左右两条） */
  get __edgeDirs(): HandleDir[] {
    return this.vm.debugEdgeDirs;
  }

  /** dev 调试：各边热区厚度（世界 px）——短件让位的读数（docs/04-widgets-and-diagrams/sequence-diagram.md） */
  get __edgeZones(): Array<{ dir: HandleDir; thickness: number }> {
    return this.vm.debugEdgeZones;
  }

  /** 缩放手势进行中（悬停指示器抑制用——docs/03-render-and-interaction/connectors-and-routing.md） */
  get isResizing(): boolean {
    return this.resize !== null || !!this.multi?.isResizing;
  }

  /** 旋转手势进行中（组合根据此把手势预览接到 dragMove$，取消态不误触发） */
  get isRotating(): boolean {
    return this.rotate.gesturePointer !== null;
  }

  /** 锁定/解锁/undo 后面临的选中态刷新：不改变选区，只重算手柄/旋转热区。 */
  refreshSelection(): void {
    if (this.isResizing || this.rotate.gesturePointer) return;
    this.onSelectionChanged(this.selector.selected$.value);
  }

  private onSelectionChanged(ids: string[]): void {
    this.targetSub?.unsubscribe();
    this.targetSub = null;
    this.vm.hideAngle();
    if (this.interaction?.isEditing()) {
      this.multi.clear();
      this.vm.hide();
      this.targetId = null;
      return;
    }
    if (this.multi.setSelection(ids)) {
      this.targetId = null;
      return;
    }
    this.multi.clear();
    if (ids.length === 1) {
      // 能力位闸门（docs/02-data-and-storage/data-engine.md）：不可缩放的类型不出手柄。LINE/PEN 的交互几何
      // 方法是空操作（docs/03-render-and-interaction/connectors-and-routing.md）、MIND_MAP 的 w/h 是布局派生占位——出了手柄
      // 就是「看得到、拖不动」的假手柄（既有设计对线/脑图同样隐藏选框）
      if (
        this.engine.getModelById(ids[0]!)?.capabilities.resizable === false ||
        isWidgetLocked(this.engine, ids[0]!)
      ) {
        this.targetId = null;
        this.vm.hide();
        return;
      }
      this.targetId = ids[0]!;
      this.reposition();
      // 目标数据变化（拖动/远端）→ 跟随
      const vm = this.vmEngine.getVmById(this.targetId);
      if (vm) {
        const sub = vm.onStateChanged$.subscribe(() => {
          if (!this.resize) this.reposition();
        });
        this.targetSub = sub;
      }
    } else {
      this.targetId = null;
      this.vm.hide();
    }
  }

  private targetSub: { unsubscribe(): void } | null = null;

  private reposition(): void {
    if (this.multi?.isVisible) {
      if (!this.multi.isResizing) this.multi.reposition();
      return;
    }
    if (!this.targetId) return;
    if (isWidgetLocked(this.engine, this.targetId)) {
      this.vm.hide();
      return;
    }
    const vm = this.vmEngine.getVmById(this.targetId);
    if (!vm) {
      this.vm.hide();
      return;
    }
    // 旋转框（docs/03-render-and-interaction/selection-and-transform.md）：视觉局部矩形 + θ——getHostGeom 预览感知（拖拽中跟随）；
    // 旋转柄走能力位闸门
    const g = vm.getHostGeom();
    const canRotate = this.engine.getModelById(this.targetId)?.capabilities.rotatable !== false;
    this.vm.show(
      g.rect,
      this.viewport.vpScale$.value,
      g.rotation,
      canRotate,
      verticalOnlyOf(this.vmEngine, this.targetId),
    );
  }

  private startResize(dir: HandleDir, worldX: number, worldY: number, pointerId?: number): void {
    if (dir.length === 2 && this.multi.begin(dir as never, worldX, worldY, pointerId)) return;
    if (!this.targetId || isWidgetLocked(this.engine, this.targetId)) return;
    const vm = this.vmEngine.getVmById(this.targetId);
    if (!vm) return;
    const startBounds = vm.getLocalRect();
    // 比例锁走能力位（与 resizable/rotatable 同款读法，无类型分支）；退化矩形不算
    const keepRatio = this.engine.getModelById(this.targetId)?.capabilities.keepRatio === true;
    this.resize = {
      vmId: this.targetId,
      dir,
      start: startBounds,
      lastNext: startBounds,
      startRotation: vm.getRotation(),
      ratio:
        keepRatio && startBounds.height > 0 ? startBounds.width / startBounds.height : undefined,
      pointerId,
    };
    // 手柄 down 被 RectEditorVm stopPropagation；up 仍冒泡到 stage，不得当 click
    // 激活编辑。抑制随手势生命周期（匹配指针的 window up / pointercancel /
    // cancelGesture 单源清除）——「一次性消费」会在 blur/多指等中途事件泄掉，
    // 复窗松手仍误进编辑。up 不用 once：异指针的 up 不得偷走监听
    this.selector.suppressClickActivation = true;
    this.vm.showSizeBadge(startBounds, this.viewport.vpScale$.value, vm.getRotation());
    this.disarmResize = armWindowPointerGesture({
      pointerId,
      primaryButtonOnly: true,
      listenLostCapture: true,
      onMove: this.onWindowMove,
      onUp: this.onWindowUp,
      onCancel: () => this.cancelGesture(),
    });
  }

  private onWindowMove = (e: PointerEvent): void => {
    // 主键已松的 move（up 丢失/副键抬起后）不得继续驱动预览
    if (!this.resize || (e.buttons & 1) === 0) return;
    const vm = this.vmEngine.getVmById(this.resize.vmId);
    if (!vm) return;
    const worldRaw = this.viewport.clientToWorld(e.clientX, e.clientY);
    // 旋转态（docs/03-render-and-interaction/selection-and-transform.md）：指针逆旋转到控件局部系再做缩放数学——输出局部
    // rect，渲染自动呈现「沿控件自身轴缩放」；吸附禁用（边开口语义失真）
    const th = this.resize.startRotation;
    const center = {
      x: this.resize.start.x + this.resize.start.width / 2,
      y: this.resize.start.y + this.resize.start.height / 2,
    };
    const world = th === 0 ? worldRaw : inverseRotatePoint(worldRaw, center, th);
    // 无状态计算：一切以「拖拽起点矩形 + 当前光标」推导，禁止读取实时视觉状态
    // （视觉状态每帧被本函数改写，作为基准会产生复合漂移）。数学在 resizeMath
    // （旋转态对侧锚定 / 吸附 / 比例锁 / 控件自述的整形），这里只接线；lastNext 即
    // 落库值（预览与落库同源）
    // 比例锁每帧只看当前 Shift（docs/03-render-and-interaction/selection-and-transform.md）：手势中途按下 / 松开即时切换。
    // 只沿纵轴缩放的件经 resizeShapedTrait 查询，吸附只取手柄方向的纵向分量
    const axis = getResizeAxis(vm);
    const next = planResize(
      this.resize.start,
      this.resize.dir,
      world,
      th,
      e.shiftKey ? this.resize.ratio : undefined,
      axis ? resizeSnapsOnAxis(this.snaps, axis) : this.snaps,
      getResizeConstraint(vm),
    );
    this.resize.lastNext = next;
    // 视觉反馈：per-type 预览（rect 型 position+scale；points 世界坐标型
    // 端点/采样点重映射重绘，避免拉伸线宽/箭头）
    vm.applyResizePreview(this.resize.start, next);
    this.vm.show(
      next,
      this.viewport.vpScale$.value,
      th,
      true,
      verticalOnlyOf(this.vmEngine, this.resize.vmId),
    );
    this.vm.showSizeBadge(next, this.viewport.vpScale$.value, th);
    // 选区框实时跟随被缩放的形状（否则框冻结在旧尺寸）
    this.selector.updateSelectionFrame(next);
    this.resizeMove$.next();
    markRender();
  };

  private onWindowUp = (): void => {
    if (!this.resize) return;
    this.disarmResize = null;
    // up 即手势终止：单击激活抑制在此单源清除（stage 相位的 selector up 已
    // 早于本 window 相位读过它——顺序天然正确）
    this.selector.suppressClickActivation = false;
    this.vm.hideSizeBadge();
    this.refLine.hideMatches();
    const { vmId, start, lastNext } = this.resize;
    const vm = this.vmEngine.getVmById(vmId);
    if (vm) {
      // 直接落库「最近一帧的目标矩形」对应的真实数据——它是缩放数学的唯一输出，
      // 禁止从视觉（root/localBounds/scale）反推（getLocalBounds 在缩放中语义不可靠）
      vm.commitResize(start, lastNext);
      // 锚定线急切重路由（docs/03-render-and-interaction/selection-and-transform.md）：必须夹在 commitResize（事务已闭、
      // 观察者相 state 已刷新）与 stopCapturing（并入同一撤销项）之间——留给
      // onStateChanged$ 微任务相会裂成第二个 undo 项（拖拽同款）
      this.resizeCommittedSubject.next({ id: vmId, next: lastNext, start });
    }
    this.resize = null;
    this.history.stopCapturing();
    // 零位移松手没有 Yjs 写入；仍需通知跟随层按 isResizing 复位恢复 Quick-Add
    this.resizeMove$.next();
    this.reposition();
  };

  /** 只读降级手势收口（docs/02-data-and-storage/multi-tab-and-readonly.md）：缩放/旋转是 window 级监听（拖出画布仍
   *  跟随），不经 viewport 路由——editable 闸门与 dispatchGestureCancel 都打不
   *  到这里，降级时必须显式取消：撤监听、视觉预览按手势起点回落（预览通道
   *  零落库），不 commit、不 stopCapturing（取消路径无落库，无历史项可结）。
   *  复位同时通知跟随层（resizeMove$ / onRotatePreview）并 markRender——
   *  方法自带闭环，不依赖调用方后续恰好有别的重绘 */
  cancelGesture(): void {
    // 手势取消即终止：单击激活抑制单源清除（无手势时幂等）
    this.selector.suppressClickActivation = false;
    let cancelled = false;
    if (this.multi?.isResizing) {
      this.multi.cancel();
      cancelled = true;
    }
    if (this.resize) {
      this.disarmResize?.();
      this.disarmResize = null;
      const { vmId, start } = this.resize;
      const vm = this.vmEngine.getVmById(vmId);
      if (vm) vm.applyResizePreview(start, start); // scale 归 1 = 回到起点视觉
      this.vm.hideSizeBadge();
      this.refLine.hideMatches();
      this.resize = null;
      // 跟随层复位（与 onWindowMove 同款通知）：快捷连接点按模型几何重排；
      // 不通知则叠层停在预览位置，直到下一次几何变化
      this.resizeMove$.next();
      this.reposition();
      cancelled = true;
    }
    // 旋转手势：撤监听 + 预览回落 + 锚定线重路由都在手势机内（不上报则线停在
    // 预览角度）；标脏由这里统一做
    cancelled = this.rotate.cancel() || cancelled;
    // 预览复位是视觉变更：方法自带闭环，复用方不必靠别的状态变更兜底标脏
    // （只读降级路径正好有清选区触发重绘，但 Esc 之类复用路径不一定有）
    if (cancelled) markRender();
  }
}
