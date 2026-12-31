import type { BehaviorSubject, Observable, Subject } from 'rxjs';
import type { IPoint, IRect } from '../../common/geometry';
import type { WidgetFamily } from '../widgets/capabilities';
import type { IFamilyInteractionDelegate } from './tree';

/** 选中态单击激活事件（由 SelectorService 经 activated$ 广播给 EditRouterService） */
export interface ISelectorActivation {
  readonly id: string;
  readonly type: string;
  readonly world?: IPoint;
}

/** 拖拽/克隆拖拽松手提交载荷（同步发于模型落库后、stopCapturing 前） */
export interface IDragCommit {
  readonly ids: string[];
  readonly dx: number;
  readonly dy: number;
}

/** 缩放松手提交载荷（同步发于 commitResize 后、stopCapturing 前） */
export interface IResizeCommit {
  readonly id: string;
  readonly next: IRect;
  readonly start: IRect;
}

/** 旋转松手提交载荷（同步发于 engine.transact 事务内） */
export interface IRotateCommit {
  readonly id: string;
  readonly theta: number;
}

/** 统一编辑入口触发源：画布双击 / 键盘 Enter / 选中态再单击激活 */
export type EditTrigger = 'dblclick' | 'enter' | 'activate';

/** 控件编辑入口处理器（由各纵向控件服务注册到 EditRouterService） */
export type EditHandler = (id: string, world?: IPoint) => void;

/** 编辑路由注册端口（纵向控件服务只依赖此窄注册契约） */
export interface IEditRouterRegistrar {
  register(
    type: string,
    triggers: readonly EditTrigger[],
    handler: EditHandler,
  ): { dispose(): void };
}

/** 画布指针按下仲裁优先级（数值越大越优先：生命线浮层 > 泳道浮层 > 连线端点手柄） */
export const GESTURE_PRIORITY = {
  LIFELINE_OVERLAY: 30,
  LANE_OVERLAY: 20,
  LINE_HANDLE: 10,
} as const;

/** 画布指针按下手势处理器：消费返回 true 并短路低优先级处理器 */
export type GestureDownHandler = (world: IPoint) => boolean;

/** 手势仲裁注册端口（各控件服务在构造期自注册按下处理器） */
export interface IGestureArbiterRegistrar {
  register(priority: number, handler: GestureDownHandler): { dispose(): void };
}

/** 手势仲裁只读分发端口（SelectorService 按下入口统一调用） */
export interface IGestureArbiterReader {
  handlePointerDown(world: IPoint): boolean;
}

/** 交互忙态只读查询契约：聚合拖拽 / 缩放 / 旋转 / 编辑态派生判据 */
export interface IInteractionStateReader {
  isDragging(): boolean;
  isResizing(): boolean;
  isRotating(): boolean;
  isEditing(): boolean;
  isEditInputPending(): boolean;
  /** 缩放或旋转进行中 */
  isTransformBusy(): boolean;
  /** 拖拽或缩放进行中 */
  isCanvasGestureBusy(): boolean;
  /** 编辑、拖拽或缩放任一进行中（画布内辅助浮层隐藏判据） */
  isOverlayBusy(): boolean;
}

/** 参考线吸附窄契约（解耦选择/缩放服务与具体 RefLineService 实现） */
export interface ISnapService {
  snapForDrag(
    initialRect: IRect,
    dx: number,
    dy: number,
    axis?: 'v',
    excludeIds?: Iterable<string>,
  ): {
    dx: number;
    dy: number;
    matchedV: number[];
    matchedH: number[];
    spacingV?: boolean;
    spacingH?: boolean;
  };
  snapForResize(
    rect: IRect,
    dir: string,
    excludeIds?: Iterable<string>,
  ): { rect: IRect; matchedV: number[]; matchedH: number[] };
  hideMatches(): void;
}

/** 编组只读查询与框选过滤契约（解耦 SelectorService 与 GroupService） */
export interface IGroupLookup {
  groupOf(id: string): string | undefined;
  membersOf(groupId: string): string[];
  expandIds(ids: string[]): string[];
  toggleIds(ids: string[], hitId: string): string[];
  createMarqueeFilter(): (hitIds: string[], marquee: IRect) => string[];
}

/** @internal 边缘自动滚屏（docs/03-render-and-interaction/selection-and-transform.md，docs/03-render-and-interaction/selection-and-transform.md）：拖拽进入
 *  视口边缘热区时按帧平移视口并重放最后一次 move 补偿。仅组合根装配，
 *  selector 在拖拽 move/up/cancel 处上报，不进公开 API */
export interface IEdgeAutoScrollService {
  /** 拖拽中指针 move 上报。dragging=false（未过阻尼/非拖拽）→ 立即停止。
   *  幂等：同一 (screen, dragging) 重复调用不改变行为（重放路径会重复调用）。
   *  框选口径（docs/03-render-and-interaction/selection-and-transform.md D2）：dragging = MarqueeSession.moved
   *  （屏幕位移 ≥ MARQUEE_TRACTION_SCREEN 锁存），矩形/选中不受该判据门控 */
  update(screen: IPoint, dragging: boolean): void;
  /** 停 rAF、清速度、摘 pointerleave 监听。可重复调用 */
  stop(): void;
  /** 是否在滚屏（单测断言用；E2E 优先看 vpBounds$） */
  readonly scrolling: boolean;
  dispose(): void;
}

export interface ISelectorService {
  initialize(): void;
  dispose(): void;
  readonly selected$: BehaviorSubject<string[]>;
  /** 拖拽移动中的每帧通知（跟随框订阅它实时重定位） */
  readonly dragMove$: Subject<void>;
  /** 按控件族注册子元素级交互委托（返回可释放句柄，由组合根纳入 LifetimeScope） */
  registerFamilyDelegate(
    family: WidgetFamily,
    delegate: IFamilyInteractionDelegate,
  ): { dispose(): void };
  setSelected(ids: string[], options?: { silent?: boolean }): void;
  removeSelected(): void;
  /** 缩放流程中由 RectEditor 调用：选区框实时跟随被缩放的形状 */
  updateSelectionFrame(rect: IRect): void;
  /** 脑图焦点变化驱动的选区框重画（焦点框 = 节点选中视觉，组合根接 focusChanged$） */
  refreshSelectionFrame(): void;
  /** 锁定拦截与跳过提示流（组合根订阅转发至工具提示通道） */
  readonly hint$: Observable<string>;
  /** 发射轻提示（供命令层在锁定过滤跳过部分选中件时复用同一提示通道） */
  emitHint?(message: string): void;
  /** 单击「已选中」元素的只读激活事件流（编辑路由订阅此流分派） */
  readonly activated$: Observable<ISelectorActivation>;
  /** 拖拽松手落库后、stopCapturing 前同步发出的提交流（锚定线急切重路由与复写记忆订阅） */
  readonly dragCommitted$: Observable<IDragCommit>;
  /** Alt+拖拽克隆松手同步发出的提交流（组合根订阅转交 ClipboardService.cloneByOffset） */
  readonly cloneDragCommitted$: Observable<IDragCommit>;
  /** 手势忙态（拖拽/框选/脑图拖拽中——悬停指示器抑制用） */
  readonly isDragging: boolean;
  /** 元素拖拽预览中的控件 id（空 = 无预览；框选/脑图节点拖拽恒空）。culling 用
   *  实时 getBounds 复核：预览只改 root、不改数据，空间索引仍是拖拽前旧几何 */
  readonly previewIds: readonly string[];
  /** 手柄/旋转手势抑制单击激活：置位/清除单源在 RectEditorService 的手势
   *  生命周期（down 置位；匹配指针的 window up / pointercancel /
   *  cancelGesture 清除）。selector 只读判定，不得在 down/cancel/up 里清除
   *  或消费——blur 与异指针的 down/up/move 都不是手势终止，泄掉会让手势的
   *  up 误进编辑。 */
  suppressClickActivation: boolean;
  /** 一次性抑制下一次 pointerup 的单击激活（树工具按下建图后，同一手势的抬起
   *  不得立即开节点编辑器）。与 suppressClickActivation 的手势生命周期分离：
   *  本标记由 selector 在 onPointerUp 消费、onPointerCancel 清除。 */
  suppressNextClickActivation(): void;
}
