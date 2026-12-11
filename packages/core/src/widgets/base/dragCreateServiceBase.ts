import { Point } from 'pixi.js';
import { Disposable } from '../../base/disposable';
import type {
  CursorMode,
  IDataEngineService,
  IHistoryService,
  IPointerEventInfo,
  IPointerHandlers,
  ISelectorService,
  IViewportService,
} from '../../types';
import type { IRect } from '../../common/geometry';
import { DRAG_TRACTION_SCREEN } from '../../common/interaction';
import { quantizeGrid } from '../../common/grid';

/**
 * 「框型控件」创建工具的模板基类（docs/04-widgets-and-diagrams/widget-system.md，对标既有设计 ShareShapeService）：
 * 指针三段流在基类焊死——down 记起点 → move 过阈值建草稿并跟手 → up 收尾。
 * 松手收尾：单击（未建草稿）按默认尺寸落件、仅划撤销边界，工具保持（可连击
 * 放置）；拖拽画图 stopCapturing + 选中新控件 + 回选择工具。
 * 子类只声明 scope / 默认尺寸 / 阈值与下限，并实现 createWidget 落库。
 *
 * 基类不认识的语义留成 protected 钩子，缺省实现 = 既有行为（docs/04-widgets-and-diagrams/sequence-diagram.md
 * §7.1，前置重构）：按下门禁（onPointerDown）、单击矩形（clickRect）、
 * 草稿矩形（draftRect）、落库后收尾（afterCreate）。
 */
export abstract class DragCreateServiceBase extends Disposable {
  /** 手势起点（按下点）；null = 本次手势不建件。子类的门禁 / 矩形钩子要读它 */
  protected start: Point | null = null;
  private editingId: string | null = null;

  protected constructor(
    protected readonly viewport: IViewportService,
    protected readonly engine: IDataEngineService,
    private readonly history: IHistoryService,
    protected readonly selector: ISelectorService,
  ) {
    super();
  }

  /** 工具 scope：registerGlobalEventListener 的 mode */
  protected abstract readonly scope: CursorMode;

  /** 单击（未触发拖拽创建）松手时的默认尺寸 */
  protected abstract readonly defaultSize: { width: number; height: number };

  /** 拖拽草稿的最小尺寸下限（跟手期间钳制） */
  protected readonly minDraftSize = { width: 1, height: 1 };

  /** 网格吸附开关探针（docs/04-widgets-and-diagrams/flowchart.md；组合根注入。缺省关） */
  protected gridSnapOn: () => boolean = () => false;

  /** 绑定网格开关探针（组合根调用；protected 字段的受控写入口） */
  bindGridSnap(probe: () => boolean): void {
    this.gridSnapOn = probe;
  }

  /** 拖拽创建触发判定（默认：位移达到单击/拖拽分界）。分界复用选中拖拽的起拖
   *  阻尼（10 屏幕 px，docs/03-render-and-interaction/selection-and-transform.md）：单击时手抖滑出几 px 不该画出小图形——
   *  屏幕口径每帧现读缩放（世界口径 4x 下要拖 40 屏幕 px、0.05x 下 1px 即触发） */
  protected meetsDragThreshold(dx: number, dy: number): boolean {
    return Math.hypot(dx, dy) >= DRAG_TRACTION_SCREEN / (this.viewport.vpScale$.value || 1);
  }

  /** 草稿创建后每帧是否继续跟手（覆写可实现「回缩到阈值下冻结」等语义） */
  protected shouldFollowDraft(_dx: number, _dy: number): boolean {
    return true;
  }

  /** 落库创建一个控件，返回其 id */
  protected abstract createWidget(x: number, y: number, width: number, height: number): string;

  /** 指针处理器（只读属性而非 initialize() 内联字面量）：多图元工具的转发者要拿到
   *  **同一个对象**按当前图元种类分发（docs/04-widgets-and-diagrams/sequence-diagram.md——一个 CursorMode
   *  只能注册一组处理器，LIFELINE 这类自己不注册、由 SequenceService 转发到它）。
   *  成员是箭头函数，只在事件到达时读 this 的会话状态，字段初始化序不敏感 */
  readonly handlers: IPointerHandlers = {
    onPointerCancel: () => this.onPointerCancel(),
    onPointerDown: (e) => this.onPointerDown(e),
    onPointerMove: (e) => this.onPointerMove(e),
    onPointerUp: () => this.onPointerUp(),
    onPointerUpOutside: () => this.onPointerUp(),
  };

  initialize(): void {
    this.viewport.registerGlobalEventListener(this.scope, this.handlers);
  }

  /** 按下：记起点。子类覆写做前置门禁——不调 super 则 start 保持 null，本次手势的
   *  move / up 全部空转（时序图激活条：按下必须命中轴宿主） */
  protected onPointerDown(e: IPointerEventInfo): void {
    this.start = e.world.clone();
  }

  /** 手势取消：start/editingId 悬空会使下次 down 覆写 start、
   *  草稿跳变——cancel 显式复位（草稿已成形者 editingId 分支走 up 同款收尾）。
   *  只清会话状态——不落库（up 会按坐标建件，占位坐标会产出怪件）；已实时落库的
   *  草稿由 undo 回退（stopCapturing 由下次操作切） */
  protected onPointerCancel(): void {
    this.start = null;
    this.editingId = null;
  }

  private onPointerMove(e: IPointerEventInfo): void {
    if (!this.start) return;
    const dx = e.world.x - this.start.x;
    const dy = e.world.y - this.start.y;
    if (!this.editingId) {
      if (!this.meetsDragThreshold(dx, dy)) return;
      // 触发瞬间以「起点为锚、当前为对角」建草稿（含下限钳制）；
      // 等值写入由 yRectSet 守卫去重，创建帧无需再跟手写一次
      const r = this.draftRect(dx, dy);
      if (!r) return;
      this.editingId = this.createWidget(r.x, r.y, r.width, r.height);
      return;
    }
    if (this.shouldFollowDraft(dx, dy)) {
      const r = this.draftRect(dx, dy);
      if (r) this.engine.getModelById(this.editingId)?.updateRect(r);
    }
  }

  /** 松手收尾只看会话状态（起点 / 是否已建草稿），不读松手坐标：单击以按下点
   *  落件，拖拽画图的几何已由最后一帧 move 写入 */
  private onPointerUp(): void {
    if (this.start && !this.editingId) {
      const rect = this.clickRect();
      if (rect) {
        const id = this.createWidget(rect.x, rect.y, rect.width, rect.height);
        this.afterCreate(id);
        // 撤销项切分（②）：单击创建此前无 stopCapturing——与 500ms
        // 内的下一操作（如随手拖动新件）并成一个 undo 项，「建件+拖动」一起消失
        this.history.stopCapturing();
        this.onClickCreated(id);
      }
    }
    if (this.editingId) {
      // 收尾钩子夹在落库之后、stopCapturing 之前：钩子里的派生写入（如激活条触发的
      // 连线重路由）与创建并成同一步撤销
      this.afterCreate(this.editingId);
      this.history.stopCapturing();
      // 创建完成即回选择工具并选中新控件——否则用户画完想拖动时
      // 仍在工具模式，每次拖动都误创建新控件
      this.selector.setSelected([this.editingId]);
      this.viewport.setCursorMode('cursor');
    }
    this.start = null;
    this.editingId = null;
  }

  /** 单击落件矩形：默认尺寸，以按下点为中心——按下点是用户瞄准处；单击容许
   *  分界内的滑移，松手点可能偏出近 10 屏幕 px。网格开时量化左上角（先按中心算
   *  矩形再取整，最多偏 8px，docs/04-widgets-and-diagrams/flowchart.md）。
   *  返回 null = 本次单击不落件（也不切撤销边界） */
  protected clickRect(): IRect | null {
    const d = this.defaultSize;
    const rect = {
      x: this.start!.x - d.width / 2,
      y: this.start!.y - d.height / 2,
      width: d.width,
      height: d.height,
    };
    if (this.gridSnapOn()) {
      rect.x = quantizeGrid(rect.x);
      rect.y = quantizeGrid(rect.y);
    }
    return rect;
  }

  /** 草稿矩形：起点锚定 + 当前为对角 + 下限钳制。网格开时起止两角量化到
   *  格点（docs/04-widgets-and-diagrams/flowchart.md 拖拽创建行——预览即量化后几何，
   *  最后一帧输出落库，不出现「松手跳一格」）。返回 null = 本帧不建 / 不更新 */
  protected draftRect(dx: number, dy: number): IRect | null {
    const s = this.start!;
    const m = this.minDraftSize;
    let x2 = s.x + dx;
    let y2 = s.y + dy;
    let x1 = s.x;
    let y1 = s.y;
    if (this.gridSnapOn()) {
      x1 = quantizeGrid(s.x);
      y1 = quantizeGrid(s.y);
      x2 = quantizeGrid(x2);
      y2 = quantizeGrid(y2);
    }
    return {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      width: Math.max(m.width, Math.abs(x2 - x1)),
      height: Math.max(m.height, Math.abs(y2 - y1)),
    };
  }

  /** 落库后、stopCapturing 之前的收尾钩子（单击与拖拽两条路径都调）。缺省空；
   *  需要随创建同一步撤销的派生写入放这里（激活条：重路由宿主生命线上的消息） */
  protected afterCreate(_id: string): void {}

  /** 单击落件后的受控钩子（拖拽创建不调）：缺省零行为；便签据此选中并直入编辑。 */
  protected onClickCreated(_id: string): void {}
}
