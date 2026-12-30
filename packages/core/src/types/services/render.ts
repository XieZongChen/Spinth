import type { BehaviorSubject, Subject } from 'rxjs';
import type { Container, Point, Rectangle, Renderer, Texture } from 'pixi.js';
import type { IPoint, IRect } from '../../common/geometry';
import type { IBaseWidgetVm } from '../base';

/** 纹理租约：release 幂等；纹理的销毁只由租约归零触发（缓存语义） */
export interface IImageTextureLease {
  readonly texture: Texture;
  release(): void;
}

export type ImageTextureResult =
  | { kind: 'ok'; lease: IImageTextureLease }
  /** 资产行不存在/无解析器——终态（可能他端稍后写入，留手动重试入口） */
  | { kind: 'missing' }
  /** retryable 由失败阶段决定：解码失败 true；建纹/存储层故障 false */
  | { kind: 'error'; error: unknown; retryable: boolean };

/** 纹理获取端口（组合根注入 ImageTextureService；VM/控制器不持全局依赖） */
export interface IImageTexturePort {
  acquire(src: string): Promise<ImageTextureResult>;
}

export type CursorMode =
  | 'cursor'
  | 'hand'
  | 'shape'
  | 'symbol'
  | 'sticky'
  | 'text'
  | 'pen'
  | 'line'
  | 'eraser'
  | 'mind'
  | 'org'
  | 'frame'
  | 'sequence'
  | 'uml'
  | 'bpmn';

/** 全局指针回调：按 cursorMode 注册，viewport 统一捕获分发（docs/03-render-and-interaction/render-engine.md） */
export interface IPointerHandlers {
  onPointerDown?(world: IPointerEventInfo): void;
  onPointerMove?(world: IPointerEventInfo): void;
  onPointerUp?(world: IPointerEventInfo): void;
  onPointerUpOutside?(world: IPointerEventInfo): void;
  onRightClick?(world: IPointerEventInfo): void;
  /** 手势取消：pointercancel（触控/笔被打断——pixi
   *  EventSystem 不转发原生 cancel，此处补挂 canvas 原生监听）、window blur、
   *  切工具/Esc 收口。语义 = 终止手势不落库不点击（各服务按自身 up 路径收尾
   *  或显式复位）。未实现者由派发层降级为 no-op */
  onPointerCancel?(world: IPointerEventInfo): void;
}

export interface IPointerEventInfo {
  /** 世界坐标 */
  world: Point;
  /** 屏幕坐标 */
  screen: Point;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  /** Alt+点击 = 编组直选单体（docs/03-render-and-interaction/selection-and-transform.md 进组） */
  altKey: boolean;
  /** 原始事件（preventDefault 等） */
  raw: { x: number; y: number };
}

export interface IViewportService {
  initialize(container: HTMLElement, opts: { editable: boolean }): Promise<void>;
  dispose(): void;

  addWidget(displayObject: Container, zOrder: string): void;
  removeWidget(...displayObjects: Container[]): void;
  setZOrder(displayObject: Container, zOrder: string): void;
  readonly optionLayer: Container;

  registerGlobalEventListener(mode: CursorMode, handlers: IPointerHandlers): void;
  /** @internal 旁观指针 move / 离开（悬停轮廓等只读指示器）：返回取消订阅。
   *  不参与工具 handler 路由，不受 cursorMode 注册覆盖影响 */
  observePointer(observer: (world: IPoint | null) => void): () => void;
  /** DOM 事件挂载目标（右键菜单等）；initialize 后可用 */
  readonly container: HTMLElement | null;
  /** 控件层（导出 target 等渲染离线消费；渲染排布归本服务） */
  readonly widgetLayer: Container;
  /** 渲染器（纹理生成/屏幕矩形消费；initialize 前为 null） */
  readonly renderer: Renderer | null;

  readonly cursorMode$: BehaviorSubject<CursorMode>;
  /** 指针世界坐标（awareness 采集源；null = 指针离开画布） */
  readonly curPos$: BehaviorSubject<IPoint | null>;
  readonly vpScale$: BehaviorSubject<number>;
  readonly vpBounds$: BehaviorSubject<IRect>;
  readonly editable$: BehaviorSubject<boolean>;

  setCursorMode(mode: CursorMode): void;
  /** 对指定模式的手势发 cancel（哨兵坐标）：切工具/Esc/运行时只读降级共用的
   *  在途手势收口入口——不收口则交互状态机悬挂（拖拽/框选/绘制半路） */
  dispatchGestureCancel(mode: CursorMode): void;
  /** 悬停态临时光标（连线手柄等非命中对象）：null = 恢复当前模式默认光标 */
  setHoverCursor(cursor: string | null): void;
  toWorld(screen: IPoint): Point;
  toScreen(world: IPoint): Point;
  /** 浏览器 client 坐标 → 世界坐标（window 级拖拽监听用） */
  clientToWorld(clientX: number, clientY: number): Point;
  /** 世界坐标 → **页面 client 坐标**（= toScreen + 画布页面偏移）。
   *  DOM 编辑器/浮层若 position:fixed 挂在 body 上，必须用它——直接用 toScreen
   *  （画布局部坐标）会整体偏掉顶栏高度（脑图节点编辑器上移 44px） */
  worldToClient(world: IPoint): Point;
  getPageBounds(): IRect;
  /** 画布可视区尺寸（CSS 像素；焦点跟随等屏幕空间计算的边界输入） */
  getClientSize(): { width: number; height: number };
  /** 视口平移（屏幕像素，正 = 内容右/下移 = 露出左侧/上方世界——pixi-viewport
   *  position 直加，注释曾与实现相反，docs/03-render-and-interaction/selection-and-transform.md-① 核实改写） */
  panBy(dx: number, dy: number): void;
  /** @internal 以最后一次已投递 move 的屏幕坐标重放一次 move（边缘自动滚屏
   *  的每帧补偿）：世界坐标按当前视口现算，走完整 dispatch 闸门。
   *  返回 false = 管线拒发（只读/断网/当前模式无 handler） */
  replayLastPointerMove(): boolean;

  /** immediate = 跳过 200ms 动画精确设置（zoom100 专用——AnimatePlugin 收敛式
   *  插值在慢环境停在残差） */
  setPageScale(scale: number, focus?: IPoint, immediate?: boolean): void;
  zoomIn(): void;
  zoomOut(): void;
  /** 自适应居中全部内容；immediate=true 跳过 200ms 动画并同步刷新状态流（启动首帧居中用） */
  zoomToFit(padding?: number, immediate?: boolean): void;
  /** 自适应居中指定世界包围盒（刷新后视口空置时定位到最大内容簇用） */
  fitBounds(bounds: IRect, padding?: number, immediate?: boolean): void;
  /** 立即把视口中心与缩放设置到指定世界坐标/倍率并同步刷新状态流（刷新恢复视口用） */
  setView(centerX: number, centerY: number, scale: number): void;
  /** 小地图漫游：立即把视口中心移到世界坐标（只读允许，与抓手平移同语义） */
  panToWorld(x: number, y: number): void;
  /** 绑定输入闸门（断网阻断 / 模态浮层 / 编辑加载窗口 / 在途手势）；返回可释放句柄 */
  bindInputGates(gates: IViewportInputGates): { dispose(): void };
}

/** 视口输入闸门集合（组合根经 bindInputGates 托管，dispose 时自动恢复默认） */
export interface IViewportInputGates {
  readonly isEditBlocked?: () => boolean;
  readonly isUiModalOpen?: () => boolean;
  readonly isEditInputPending?: () => boolean;
  readonly isInteractionBusy?: () => boolean;
}

/** VM 工厂契约（类型化控件工厂，取代运行时 token 解析） */
export interface IVmFactory {
  has(type: string): boolean;
  createVm(type: string): IBaseWidgetVm;
}

export interface IVmEngineService {
  initialize(): void;
  dispose(): void;
  /** VM 创建完成（含恢复）事件流 */
  readonly onVmCreated$: Subject<IBaseWidgetVm>;
  getVmById(id: string): IBaseWidgetVm | undefined;
  getAllVms(): IBaseWidgetVm[];
  /** 主题切换等环境级变化的强制重画（docs/03-render-and-interaction/text-and-editing.md C2） */
  refreshAll(): void;
  /** 按 zOrder 顶层优先排序 */
  getVmByPoint(p: Point): IBaseWidgetVm[];
  getVmByRect(r: Rectangle): IBaseWidgetVm[];
  /** 矩形内候选（空间索引粗筛 + bounds 相交；吸附参照物收集用，docs/03-render-and-interaction/performance.md） */
  getVmsInRect(r: IRect): IBaseWidgetVm[];
}
