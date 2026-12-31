import { Container, Point, type Renderer } from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import { BehaviorSubject } from 'rxjs';
import { Disposable } from '../../base/disposable';
import { markRender } from '../../common/render';
import { rectsEqual, type IPoint, type IRect } from '../../common/geometry';
import type {
  CursorMode,
  IPointerHandlers,
  IViewportInputGates,
  IViewportService,
} from '../../types';
import { BoardApplication } from './boardApplication';
import { ViewportPanInput } from './viewportPanInput';
import { ViewportPointerInput } from './viewportPointerInput';
import { ViewportZoom, MIN_SCALE, MAX_SCALE } from './viewportZoom';

declare module 'pixi.js' {
  interface Container {
    /** widgetLayer 排序键（fractional indexing 字符串，字典序即渲染序） */
    zOrder?: string;
  }
}

interface IWheelPluginLike {
  options?: { wheelZoom: boolean };
}

/** 滚轮分发（docs/03-render-and-interaction/render-engine.md）：裸滚轮与 Cmd/Ctrl+滚轮缩放，
 *  Shift+滚轮平移（普通纵向轮映射为横向）；浮层子树内放行原生滚动。导出供单测直接验证分发与 deltaMode 归一。 */
export function handleViewportWheel(
  e: WheelEvent,
  wheelPlugin: IWheelPluginLike | null,
  panBy: (dx: number, dy: number) => void,
  pageHeight: number,
): void {
  if (e.target instanceof Element && e.target.closest('[data-spinth-ui], [data-spinth-ui-modal]'))
    return;
  const isShiftPan = e.shiftKey && !e.metaKey && !e.ctrlKey;
  if (isShiftPan) {
    e.preventDefault();
    if (wheelPlugin?.options) wheelPlugin.options.wheelZoom = false;
    const mult = e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? pageHeight || 600 : 1;
    if (e.deltaX === 0 && e.deltaY !== 0) panBy(-e.deltaY * mult, 0);
    else panBy(-e.deltaX * mult, -e.deltaY * mult);
    return;
  }
  e.preventDefault();
  if (wheelPlugin?.options) wheelPlugin.options.wheelZoom = true;
}

/** 视口服务（docs/03-render-and-interaction/render-engine.md-§7）：pixi-viewport 封装、分层、指针分发、视口状态流。 */
export class ViewportService extends Disposable implements IViewportService {
  private boardApp!: BoardApplication;
  private viewport!: Viewport;
  private readonly _widgetLayer = new Container();
  /** 控件层（导出 target 等离线渲染消费——接口暴露，optionLayer 对称） */
  get widgetLayer(): Container {
    return this._widgetLayer;
  }
  readonly optionLayer = new Container();
  private resizeObserver: ResizeObserver | null = null;

  /** 指针输入与相机缩放协作者（initialize 时创建并绑定；监听释放随 Disposable） */
  private pointerInput!: ViewportPointerInput;
  private zoom!: ViewportZoom;
  /** 中键拖拽 / 空格临时抓手（不修改 cursorMode$） */
  private panInput!: ViewportPanInput;

  /** 输入闸门（断网阻断 / 模态浮层 / 编辑加载窗口 / 在途手势；经 bindInputGates 托管） */
  private inputGates: IViewportInputGates = {};

  bindInputGates(gates: IViewportInputGates): { dispose(): void } {
    this.inputGates = gates;
    return {
      dispose: () => {
        if (this.inputGates === gates) this.inputGates = {};
      },
    };
  }

  readonly cursorMode$ = new BehaviorSubject<CursorMode>('cursor');
  readonly vpScale$ = new BehaviorSubject(1);
  readonly vpBounds$ = new BehaviorSubject<IRect>({ x: 0, y: 0, width: 0, height: 0 });
  readonly editable$ = new BehaviorSubject(true);
  /** 指针世界坐标流（awareness 光标采集源，docs/01-architecture/collaboration-boundary.md；80ms 节流） */
  readonly curPos$ = new BehaviorSubject<IPoint | null>(null);

  /** moved 高频合并：微任务内只派发一次 */
  private vpDirty = false;

  get viewportInstance(): Viewport {
    return this.viewport;
  }

  /** DOM 事件挂载目标（右键菜单等）；initialize 时填充 */
  get container(): HTMLElement | null {
    return this.domContainer;
  }
  private domContainer: HTMLElement | null = null;

  /** 渲染器（纹理生成/屏幕矩形消费；initialize 前为 null） */
  get renderer(): Renderer | null {
    return this.boardApp?.app?.renderer ?? null;
  }

  async initialize(container: HTMLElement, opts: { editable: boolean }): Promise<void> {
    this.domContainer = container;
    this.editable$.next(opts.editable);

    this.boardApp = await BoardApplication.create(container);
    const app = this.boardApp.app;

    this.viewport = new Viewport({
      screenWidth: container.clientWidth,
      screenHeight: container.clientHeight,
      events: app.renderer.events,
      passiveWheel: false,
    });
    this.viewport
      .drag({ clampWheel: false, pressDrag: true, wheel: false })
      .wheel({ smooth: false, trackpadPinch: true, wheelZoom: true, percent: 0.1 })
      .clampZoom({ minScale: MIN_SCALE, maxScale: MAX_SCALE });

    // cursor 模式下按住拖动 = 框选/移动元素，不启用视口拖拽；hand/space 模式才启用
    this.viewport.plugins.pause('drag');

    // 点阵背景已迁移至 DOM/CSS 层（@spinth/react DotGrid，docs/03-render-and-interaction/render-engine.md）——
    // 曾用 PIXI TilingSprite 实现，受 8.20 批渲染首帧不上屏问题困扰，且网格
    // 本就不是画布内容（不参与 zOrder/导出），DOM 合成层零 WebGL 成本且天然换肤
    app.stage.addChild(this.viewport);
    this.viewport.addChild(this.widgetLayer, this.optionLayer);

    // 指针输入/相机缩放协作者（docs/01-architecture/conventions.md）：host 经对象
    // 字面量接线——isEditBlocked 闭包读实例字段（组合根覆写仍生效）
    this.pointerInput = new ViewportPointerInput({
      stage: app.stage,
      canvas: app.canvas,
      toWorld: (p) => this.toWorld(p),
      cursorMode$: this.cursorMode$,
      editable$: this.editable$,
      curPos$: this.curPos$,
      isEditBlocked: () =>
        this.inputGates.isEditBlocked?.() ??
        (typeof navigator !== 'undefined' && !navigator.onLine),
    });
    this.zoom = new ViewportZoom({
      viewport: this.viewport,
      widgetLayer: this.widgetLayer,
      // 使用 CSS 逻辑尺寸（app.screen），避免 Retina 高 DPR 下 renderer 物理像素把 zoomToFit 算大两倍
      getRendererSize: () => ({ width: app.screen.width, height: app.screen.height }),
      onMoved: (sync) => {
        markRender();
        if (sync) this.syncViewportState();
        else this.scheduleVpSync();
      },
    });
    this.addDisposable(this.pointerInput);
    this.pointerInput.bind();

    // 中键拖拽 / 空格临时抓手：独立协作者——空格不写 cursorMode$，工具坞不闪
    this.panInput = new ViewportPanInput({
      canvas: app.canvas,
      cursorMode$: this.cursorMode$,
      isSpacePanBlocked: () =>
        Boolean(
          this.inputGates.isUiModalOpen?.() ||
          this.inputGates.isEditInputPending?.() ||
          this.inputGates.isInteractionBusy?.() ||
          this.pointerInput?.isPointerActive,
        ),
      refreshDragPlugin: () => this.refreshDragPlugin(),
      setRoutingPaused: (paused) => this.pointerInput.setRoutingPaused(paused),
      panBy: (dx, dy) => this.panBy(dx, dy),
      refreshCursor: () => this.refreshCursor(),
    });
    this.addDisposable(this.panInput);
    this.panInput.bind();

    this.bindViewportEvents();
    this.bindWheelModifier();
    this.observeResize();

    this.syncViewportState(true);
  }

  // ---------- 分层与 zOrder ----------

  addWidget(displayObject: Container, zOrder: string): void {
    displayObject.zOrder = zOrder;
    this._widgetLayer.addChild(displayObject);
    this.sortWidgetLayer();
    markRender();
  }

  removeWidget(...displayObjects: Container[]): void {
    for (const d of displayObjects) {
      this._widgetLayer.removeChild(d);
      d.destroy({ children: true });
    }
    markRender();
  }

  setZOrder(displayObject: Container, zOrder: string): void {
    if (displayObject.zOrder === zOrder) return;
    displayObject.zOrder = zOrder;
    this.sortWidgetLayer();
    markRender();
  }

  /** 物理排序 children：字典序即层级序（替代既有设计 @pixi/layers 的方案，docs/03-render-and-interaction/render-engine.md） */
  private sortWidgetLayer(): void {
    this._widgetLayer.children.sort((a, b) => ((a.zOrder ?? '') < (b.zOrder ?? '') ? -1 : 1));
  }

  // ---------- 视口状态 ----------

  private bindViewportEvents(): void {
    const onMoved = (): void => {
      // 任何视口变化都要触发渲染（含动画/decelerate 过程）
      markRender();
      this.scheduleVpSync();
    };
    this.viewport.on('moved', onMoved);
    this.addDisposable(() => this.viewport.off('moved', onMoved));
  }

  private scheduleVpSync(): void {
    if (this.vpDirty) return;
    this.vpDirty = true;
    queueMicrotask(() => {
      this.vpDirty = false;
      this.syncViewportState();
    });
  }

  private syncViewportState(initial = false): void {
    if (!this.viewport) return;
    const scale = this.viewport.scale.x;
    const bounds = this.getPageBounds();
    const changed =
      initial || this.vpScale$.value !== scale || !rectsEqual(this.vpBounds$.value, bounds, 1e-3);
    if (changed) {
      this.vpScale$.next(scale);
      this.vpBounds$.next(bounds);
    }
  }

  getPageBounds(): IRect {
    const v = this.viewport;
    return { x: v.left, y: v.top, width: v.right - v.left, height: v.bottom - v.top };
  }

  getClientSize(): { width: number; height: number } {
    return {
      width: this.domContainer?.clientWidth ?? 0,
      height: this.domContainer?.clientHeight ?? 0,
    };
  }

  /** 程序化平移（屏幕像素）：正 dx/dy = 内容视觉右/下移 = 露出左侧/上方世界
   *  （pixi-viewport position 直加；注释曾与实现相反，docs/03-render-and-interaction/selection-and-transform.md
   *  §2.3-① 核实改写——docs/04-widgets-and-diagrams/tree-diagrams.md 焦点跟随对右/下越界传负值正是此方向） */
  panBy(dx: number, dy: number): void {
    if (!dx && !dy) return;
    this.viewport.x += dx;
    this.viewport.y += dy;
    markRender();
    this.syncViewportState();
  }

  /** @internal 以最后一次已投递 move 的屏幕坐标重放（docs/03-render-and-interaction/selection-and-transform.md
   *  D3）：世界坐标按当前视口现算，走完整 dispatch 闸门；false = 管线拒发 */
  replayLastPointerMove(): boolean {
    return this.pointerInput?.replayLastMove() ?? false;
  }

  toWorld(screen: { x: number; y: number }): Point {
    return this.viewport.toWorld(screen.x, screen.y);
  }

  toScreen(world: { x: number; y: number }): Point {
    return this.viewport.toScreen(world.x, world.y);
  }

  /** 浏览器 client 坐标 → 世界坐标（window 级拖拽监听用） */
  clientToWorld(clientX: number, clientY: number): Point {
    const rect = this.boardApp.app.canvas.getBoundingClientRect();
    return this.viewport.toWorld(clientX - rect.left, clientY - rect.top);
  }

  /** 世界坐标 → 页面 client 坐标（挂 body 的 fixed 浮层用；clientToWorld 的逆） */
  worldToClient(world: { x: number; y: number }): Point {
    const p = this.viewport.toScreen(world.x, world.y);
    const rect = this.boardApp.app.canvas.getBoundingClientRect();
    return new Point(p.x + rect.left, p.y + rect.top);
  }

  // ---------- 指针分发（工具状态机枢纽；输入管线本体在 ViewportPointerInput） ----------

  registerGlobalEventListener(mode: CursorMode, handlers: IPointerHandlers): void {
    this.pointerInput.register(mode, handlers);
  }

  /** @internal 旁观指针 move / 离开（悬停轮廓等只读指示器） */
  observePointer(observer: (world: IPoint | null) => void): () => void {
    return this.pointerInput ? this.pointerInput.observe(observer) : () => {};
  }

  /** 中键拖拽中或空格按下（悬停轮廓抑制用；与 cursorMode$ 无关） */
  get isPanning(): boolean {
    return this.panInput?.isPanning ?? false;
  }

  /** 对指定模式派发手势取消：切工具/Esc 收口入口——
   *  换模式前对**旧模式** handlers 发 cancel（换完再发会路由到新模式） */
  dispatchGestureCancel(mode: CursorMode): void {
    this.pointerInput.dispatchCancel(mode);
  }

  // ---------- wheel / 抓手 / 光标 ----------

  /** 裸滚轮与 Cmd/Ctrl+滚轮 = 缩放；Shift+滚轮 = 平移（纵向映射横向）；trackpadPinch 已由 ctrl+wheel 覆盖 */
  private bindWheelModifier(): void {
    const onWheel = (e: WheelEvent): void => {
      const wheelPlugin = this.viewport.plugins.get('wheel') as IWheelPluginLike | null;
      handleViewportWheel(
        e,
        wheelPlugin,
        (dx, dy) => this.panBy(dx, dy),
        this.domContainer?.clientHeight || 600,
      );
    };
    this.container?.addEventListener('wheel', onWheel, { capture: true, passive: false });
    this.addDisposable(() =>
      this.container?.removeEventListener('wheel', onWheel, { capture: true }),
    );
  }

  private static CURSOR_STYLES: Partial<Record<CursorMode, string>> = {
    cursor: 'default',
    hand: 'grab',
    shape: 'crosshair',
    symbol: 'crosshair',
    text: 'text',
    line: 'crosshair',
    pen: 'crosshair',
    eraser: 'cell',
    frame: 'crosshair',
    sequence: 'crosshair',
    uml: 'crosshair',
  };

  setCursorMode(mode: CursorMode): void {
    if (this.cursorMode$.value === mode) return;
    // 切工具收口：换模式前对旧模式发手势取消——拖拽预览
    // 回弹、框选蓝框隐藏、绘制草稿 settle，不随模式断流悬空
    this.dispatchGestureCancel(this.cursorMode$.value);
    this.cursorMode$.next(mode);
    // hand 模式或空格临时抓手期启用视口拖拽，其余暂停（元素交互优先）
    this.refreshDragPlugin();
    this.refreshCursor();
  }

  /** 视口拖拽插件启停：hand 与空格临时抓手共用，空格结束不切回 cursorMode */
  private refreshDragPlugin(): void {
    if (!this.viewport) return;
    if (this.cursorMode$.value === 'hand' || (this.panInput?.spacePanning ?? false)) {
      this.viewport.plugins.resume('drag');
    } else {
      this.viewport.plugins.pause('drag');
    }
  }

  /** 光标单源：平移覆盖（grab/grabbing）优先，否则由当前模式决定 */
  private refreshCursor(): void {
    this.setHoverCursor(null);
  }

  /** 悬停态临时光标（连线手柄等 eventMode:none 对象，pixi 不接管 cursor）：
   *  null = 恢复当前模式默认。平移覆盖优先于悬停光标，模式切换会覆盖临时光标。 */
  setHoverCursor(cursor: string | null): void {
    const canvas = this.boardApp?.app?.canvas;
    if (!canvas) return;
    canvas.style.cursor =
      this.panInput?.cursorOverride ??
      cursor ??
      ViewportService.CURSOR_STYLES[this.cursorMode$.value] ??
      'default';
  }

  // ---------- 缩放（相机数学本体在 ViewportZoom 协作者） ----------

  setPageScale(scale: number, focus?: { x: number; y: number }, immediate = false): void {
    this.zoom.setPageScale(scale, focus, immediate);
  }
  zoomIn(): void {
    this.zoom.zoomIn();
  }
  zoomOut(): void {
    this.zoom.zoomOut();
  }
  panToWorld(x: number, y: number): void {
    this.zoom.panToWorld(x, y);
  }
  zoomToFit(padding = 100, immediate = false): void {
    this.zoom.zoomToFit(padding, immediate);
  }
  fitBounds(bounds: IRect, padding = 100, immediate = false): void {
    this.zoom.fitBounds(bounds, padding, immediate);
  }
  setView(centerX: number, centerY: number, scale: number): void {
    this.zoom.setView(centerX, centerY, scale);
  }

  // ---------- resize / destroy ----------

  private observeResize(): void {
    if (!this.container) return;
    this.resizeObserver = new ResizeObserver(() => {
      if (!this.container) return;
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      this.boardApp.resize(w, h);
      this.viewport.resize(w, h);
      this.syncViewportState();
      markRender();
    });
    this.resizeObserver.observe(this.container);
  }

  override dispose(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.boardApp?.dispose();
    super.dispose();
  }
}
