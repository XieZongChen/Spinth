import { Graphics, Point, Rectangle, Text } from 'pixi.js';
import { BaseWidgetVm } from '../../base/baseWidgetVm';
import type { IConnectionPolicyTrait } from '../../traits/connectionPolicyTrait';
import type { IConnectorTrait } from '../../traits/connectorTrait';
import { hexToNum } from '../../common/color';
import { rectsIntersect, type IPoint, type IRect } from '../../common/geometry';
import {
  effectivePath,
  insetEnds,
  insetPathEndsAsym,
  LINE_END_GAP,
  r2,
  slicePathExcludingRect,
  type IPt,
} from './route/lineMath';
import { effectiveLinePts, toPoints } from './route/linePath';
import { arrowTailInset, drawLineArrow } from './route/lineArrowGeom';
import { strokeLinePath } from './route/lineStroke';
import { computeLineTextKnockout, createLineTextNode } from './text/lineVmText';
import {
  END_LABEL_OFFSET,
  LINE_END_LABEL_LINE_HEIGHT,
  LineEndLabelLayer,
  type LineEnd,
} from './text/lineEndLabel';
import { hitTestLineEndLabel, hitTestLinePoint, hitTestLineText } from './lineVmHit';
import { markRender } from '../../common/render';
import { defaultCanvasBgColor } from '../../common/theme';
import type { ISequenceLookup, LineData } from '../../types';
import type { HoverGeometry } from '../../platform/hover/hoverVm';
import { axisMessageKind, shiftedAxisPorts, type AxisMessageKind } from './anchor/lineAxisMessage';

// 线上文字常量单源在 lineVmText（编辑 DOM 与渲染同源消费）；此处 re-export
// 保持 lineTextEditor 等外部消费者的 import 路径不变
export { LINE_TEXT_FONT_SIZE, LINE_TEXT_LINE_HEIGHT } from './text/lineVmText';

/**
 * 连接线视图层：STRAIGHT/ELBOWED 双线型渲染 + 圆角拐点 + 逐段箭头 + 线上文字镂空
 * + 虚线 + 锚定端点重算；锚定跟随由 LineService 订阅编排（docs/03-render-and-interaction/connectors-and-routing.md）。
 */
export class LineVm
  extends BaseWidgetVm<LineData & IRect>
  implements IConnectorTrait, IConnectionPolicyTrait
{
  private readonly g = new Graphics();
  private readonly endLabels: LineEndLabelLayer;
  private textSprite: Text | null = null;
  /**
   * 线上文字编辑态（docs/03-render-and-interaction/text-and-editing.md「edit 态纹理隐藏」在 LINE 的落地）：文字由
   * 编辑器 DOM 承载，pixi 侧隐藏防双显——镂空矩形仍切分（见 _editorFrame），
   * 线在标签处保持断开（透明底露画布，参考同款）。
   */
  private _textEditing = false;
  /**
   * 编辑器框实测尺寸（世界坐标数值同 CSS 布局尺寸，见 RichTextKernel.layoutSize
   * 单位注释）。编辑期间镂空按**框矩形**而非文字 bbox——框含 padding/border 比
   * 文字大一圈，且新文字未落库时 bbox 不存在（线会从框下穿过）。
   */
  private _editorFrame: { width: number; height: number } | null = null;
  /** 最近一次镂空矩形（世界坐标，E2E 探针 lineKnockout 用） */
  private _lastKnockout: { x: number; y: number; width: number; height: number } | null = null;
  /** 轴消息判定缓存（docs/04-widgets-and-diagrams/sequence-diagram.md）：render 时按锚定字段重算——
   *  探针在 hover / 拖拽会话建立时被频繁调用，不每次扫查询 */
  private axisKind: AxisMessageKind = null;

  /** sequence = 轴只读查询（轴消息判定用；widgetRuntime 工厂晚绑定注入，未注入 = 不是） */
  constructor(private readonly sequence: Pick<ISequenceLookup, 'axisOf'> | null = null) {
    super({
      id: '',
      type: 'LINE',
      zOrder: '',
      points: [
        [0, 0],
        [0, 0],
      ],
      startNodeId: null,
      endNodeId: null,
      startJoin: null,
      endJoin: null,
      color: '#4b5563',
      strokeWidth: 2,
      startArrow: 'none',
      endArrow: 'arrow',
      // 默认对齐「新线一律 ELBOWED」（docs/03-render-and-interaction/connectors-and-routing.md）：与创建链实读的会话默认一致，
      // 新线首帧不产生 lineType diff
      lineType: 'ELBOWED',
      dashed: false,
      text: '',
      textRatio: 0.5,
      // 几何占位（几何交由 rect YKeyValue；线宽已改名 strokeWidth）
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    } as unknown as LineData & IRect);
    this.root.eventMode = 'none';
    this.root.addChild(this.g);
    this.endLabels = new LineEndLabelLayer(this.g);
  }

  override render(_prev: LineData & IRect, next: LineData & IRect): void {
    // root 在原点（线是世界坐标绝对绘制），命中以世界坐标进行
    this.root.position.set(0, 0);
    this.root.scale.set(1);
    this.axisKind = axisMessageKind(next, (id) => this.sequence?.axisOf(id) ?? null);
    this.drawLine(toPoints(next.points), next);
  }

  /** 按当前 state 重绘（文字/标签/编辑器框开关与预览共用） */
  private redraw(): void {
    this.drawLine(toPoints(this.state.points), this.state);
  }

  /**
   * 拖拽预览期的视觉重路由（docs/03-render-and-interaction/connectors-and-routing.md 实时跟随）：图形按给定折线重绘、
   * **不写模型**——手势期零 Yjs 写（docs/01-architecture/overview.md 铁律 4），松手落库后既有
   * onStateChanged$ → reattach 写真值并覆盖本预览。
   */
  previewRoute(pts: Array<{ x: number; y: number }>): void {
    this.drawLine(pts, this.state);
  }

  /** 编辑态开关（lineService.enterTextEdit/exitEdit 调）：立即按当前 state 重绘 */
  setTextEditing(editing: boolean): void {
    if (this._textEditing === editing) return;
    this._textEditing = editing;
    this.redraw();
  }

  setEndLabelEditing(end: LineEnd | null): void {
    if (this.endLabels.editingEnd === end) return;
    this.endLabels.setEditing(end);
    this.redraw();
    markRender();
  }

  get endLabelAnchorsDebug(): { start: IPt | null; end: IPt | null } {
    return this.endLabels.anchors;
  }

  /** 编辑器框尺寸（打字变宽时即时喂入）；null = 非编辑态回退文字 bbox 镂空 */
  setEditorFrame(frame: { width: number; height: number } | null): void {
    const cur = this._editorFrame;
    if (cur === frame) return;
    if (cur && frame && cur.width === frame.width && cur.height === frame.height) return;
    this._editorFrame = frame;
    this.redraw();
  }

  get knockoutRectDebug(): { x: number; y: number; width: number; height: number } | null {
    return this._lastKnockout;
  }

  /** 按给定折线重绘（数据渲染与缩放预览共用一条绘制路径；文字节点常驻不重建） */
  private drawLine(rawPts: IPt[], style: LineData): void {
    const g = this.g;
    g.clear(); // 只清图形路径；textSprite 是 g 的子节点不受影响
    if (rawPts.length < 2) {
      // 无效/缺失 points：收掉旧文字与两端标签，避免残留上一帧几何
      if (this.textSprite) this.textSprite.visible = false;
      this.endLabels.hideAll();
      this._lastKnockout = null;
      return;
    }
    const pts = effectivePath(rawPts, style.lineType);
    // 视觉路径两端收缩（用户拍板留隙）：线不直接顶到元素，端点
    // 圆按钮悬空嵌在空隙里——只影响 stroke/箭头/镂空，文字锚点与命中检测
    // 仍按原始 pts（ratio 落库/反算/滑移语义不变）
    const vpts = insetEnds(pts, LINE_END_GAP);
    // 线身再按箭头尾部退让（空心/ER 带圆不穿线）：只改 stroke/镂空输入，
    // points、命中、端点圆柄与箭头 tip 仍按 vpts/原 points
    const strokePts = insetPathEndsAsym(
      vpts,
      arrowTailInset(style.startArrow),
      arrowTailInset(style.endArrow),
      style.lineType === 'CURVE',
    );

    // 线上文字：先取实测尺寸的 Text 节点（决定镂空矩形），再切分路径。
    // 镂空宽用 Text 实测而非字符数估算——中文每字约 1em，0.62 系数会窄 40%，
    // 线会从文字两端穿过。Text 实例常驻复用（文字不变只挪位置，
    // 节点拖拽带动连线跟随时不再每帧重建 canvas 栅格化纹理）。
    // 编辑期镂空 = 编辑器框实测矩形：空文字（未落库）即断线，且框含
    // padding/border 比文字 bbox 大一圈——按 bbox 切线会从框边缘穿过
    const textNode = this.ensureTextNode();
    const { knockout, textBox, textAnchor, hasText } = computeLineTextKnockout(pts, style, {
      textEditing: this._textEditing,
      editorFrame: this._editorFrame,
      textNode,
      selfLoop: this.axisKind === 'self', // 环的侧别文字锚在外侧横段上
    });
    // 文字盒：骑线 = 镂空矩形；侧别文字不切线但盒仍在（胶囊手柄与 lineKnockout 探针的参照）
    this._lastKnockout = textBox;
    // 编辑期间文字只留 DOM 一份；Text 隐藏但尺寸已实测（镂空断线保持——
    // border 框内透明底露画布，参考同款）
    textNode.visible = hasText && !this._textEditing;

    const visible =
      strokePts.length < 2
        ? []
        : knockout
          ? slicePathExcludingRect(strokePts, knockout)
          : [strokePts];
    for (const piece of visible) {
      strokeLinePath(this.g, piece, style);
    }

    // 箭头方向取首/尾段（ELBOWED 折线箭头沿最后一段方向，docs/03-render-and-interaction/connectors-and-routing.md）——
    // 画在收缩后端点（悬空贴元素，参考同款）；线身退让不影响 tip 坐标
    const arrowColor = hexToNum(style.color);
    if (style.endArrow !== 'none') {
      drawLineArrow(
        this.g,
        vpts[vpts.length - 2]!,
        vpts[vpts.length - 1]!,
        style.endArrow,
        style.strokeWidth,
        arrowColor,
      );
    }
    if (style.startArrow !== 'none') {
      drawLineArrow(this.g, vpts[1]!, vpts[0]!, style.startArrow, style.strokeWidth, arrowColor);
    }

    if (knockout && hasText && !this._textEditing) {
      // 骑线文字轻胶囊底衬（与画布底同色半透明，跨容器边框/泳道线时保持文字清晰可读）
      this.g
        .roundRect(knockout.x, knockout.y, knockout.width, knockout.height, 4)
        .fill({ color: hexToNum(defaultCanvasBgColor()), alpha: 0.92 });
    }
    if (textAnchor) {
      textNode.position.set(textAnchor.x, textAnchor.y);
    }
    // 两端标签：不切线/不镂空，独立于线身切分；编辑该端时由 layer 隐藏 sprite
    this.endLabels.render(pts, style);
  }

  /** 线上文字节点（常驻，drawLine 只更新 text/style/visible/position） */
  private ensureTextNode(): Text {
    if (!this.textSprite) {
      this.textSprite = createLineTextNode();
      this.g.addChild(this.textSprite);
    }
    return this.textSprite;
  }

  hitTestPoint(p: Point): boolean {
    // 命中数学单源在 lineVmHit（视觉语义路径 + 屏幕恒定容差）；
    // 标签盒并入：点标签先选中线，双击才有 VM 候选进标签编辑
    return hitTestLinePoint(p, this.root, this.state) || this.hitTestEndLabel(p) !== null;
  }

  hitTestEndLabel(p: Point): LineEnd | null {
    return hitTestLineEndLabel(
      p,
      this.root,
      this.state,
      this.endLabels.spriteOf('start'),
      this.endLabels.spriteOf('end'),
    );
  }

  /** 线上文字 bbox 命中（世界坐标；文字滑移手势抓取判定，docs/03-render-and-interaction/connectors-and-routing.md）。
   *  bbox 与渲染镂空同源：Text 实测尺寸 + KNOCKOUT_PADDING 外扩 */
  hitTestText(p: Point): boolean {
    return hitTestLineText(p, this.root, this.state, this.textSprite, this.axisKind === 'self');
  }

  /** 文字滑移视觉预览（零模型写——手势期铁律 docs/01-architecture/overview.md ④；松手落库 textRatio）。
   *  复用 drawLine 全管线（镂空切分/虚线/箭头随 ratio 重算）。
   *  直绘场景图故尾部自求渲染 tick，避免依赖手势链路隐式 markRender 导致画面冻结 */
  previewTextRatio(ratio: number): void {
    this.drawLine(toPoints(this.state.points), { ...this.state, textRatio: ratio });
    markRender();
  }

  /** 线无包围盒语义：points bbox + root 拖拽偏移（getBounds 反映当前视觉位置，docs/03-render-and-interaction/selection-and-transform.md 规则 4） */
  override getBounds(): IRect {
    const raw = toPoints(this.state.points);
    if (raw.length < 2) return { x: 0, y: 0, width: 0, height: 0 };
    const pts = effectivePath(raw, this.state.lineType);
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    // 抬选择盒上沿到标签顶：避免 ActionBar 盖住标签（有标签才抬，缺省保持原选择盒）
    const hasLabel = Boolean(this.state.startLabel?.trim() || this.state.endLabel?.trim());
    const labelLift = hasLabel ? LINE_END_LABEL_LINE_HEIGHT + END_LABEL_OFFSET : 0;
    return {
      x: minX + this.root.x,
      y: minY + this.root.y - labelLift,
      width: Math.max(...xs) - minX,
      height: Math.max(...ys) - minY + labelLift,
    };
  }

  /** 未选中连线的 Hover 贴合完整有效路径（含 STRAIGHT 残点折叠与预览 root 偏移）。 */
  getHoverGeometry(_world?: IPoint): HoverGeometry | null {
    const points = effectiveLinePts(this.state).map((p) => ({
      x: p.x + this.root.x,
      y: p.y + this.root.y,
    }));
    return points.length >= 2 ? { kind: 'path', points } : null;
  }

  isConnectionTarget(): boolean {
    return false;
  }

  canQuickAdd(): boolean {
    return false;
  }

  isRouteObstacle(): boolean {
    return false;
  }

  isAnchored(): boolean {
    return Boolean(this.state.startNodeId || this.state.endNodeId);
  }

  /** 轴消息探针（docs/04-widgets-and-diagrams/sequence-diagram.md）：两端都锚在生命线轴上、可沿轴平移
   *  的线（水平消息与自消息）；判定见 lineAxisMessage.axisMessageKind */
  isAxisMessage(): boolean {
    return this.axisKind !== null;
  }

  /** 线不可整体拖动/缩放（用户拍板对齐既有设计，docs/03-render-and-interaction/connectors-and-routing.md 修订）：
   *  既有设计 LineModel.updateTransform 为空操作（「取消操作」实证）——四覆写
   *  即空操作语义：拖线身/键盘微移/整体缩放均无视觉反馈与落库；线的移动
   *  只能拖端点重锚定或随锚定节点移动。注意是覆写为空而非删覆写——删了
   *  会回归 rect 型基类默认（updateRect 平移，松手弹回的旧 bug 形态）。
   *  例外：轴消息可沿轴平移（docs/04-widgets-and-diagrams/sequence-diagram.md）——拖线身 / 上下微移
   *  改时间位置；横向位移对它无意义（dx 忽略）。 */
  override applyDragPreview(_initBounds: IRect, _dx: number, dy: number): void {
    // 轴消息：root 纵向绝对定位（几何在 points 上，docs/03-render-and-interaction/selection-and-transform.md 规则 1）；其余线空操作
    if (this.axisKind) this.root.position.set(0, dy);
  }

  override commitDrag(_initBounds: IRect, _dx: number, dy: number): void {
    if (!this.axisKind || dy === 0) return;
    const data = this.state;
    const endOf = (id: string | null, port: number | undefined) => {
      const axis = id ? (this.sequence?.axisOf(id) ?? null) : null;
      return axis ? [{ axis, port: port ?? 0.5 }] : [];
    };
    const ends = [
      ...endOf(data.startNodeId, data.startPort),
      ...endOf(data.endNodeId, data.endPort),
    ];
    if (ends.length !== 2) return; // 判定与查询不一致（极端时序）：不写半截端口
    // dy 先钳到两端都留在各自轴内；钳没了（顶到轴端）零写入
    const shifted = shiftedAxisPorts(ends, dy);
    if (shifted.dy === 0) return;
    this.model?.update({
      startPort: shifted.ports[0],
      endPort: shifted.ports[1],
      // 水平消息与自消息都是纯平移：现有 points 整体加 dy
      points: toPoints(data.points).map((p) => [r2(p.x), r2(p.y + shifted.dy)] as [number, number]),
    } as never);
  }

  override applyResizePreview(_startRect: IRect, _nextRect: IRect): void {
    /* 空操作（对齐既有设计） */
  }

  override commitResize(_startRect: IRect, _nextRect: IRect): void {
    /* 空操作（对齐既有设计） */
  }

  /** 框选：points bbox 与矩形相交（按 root 原点 + localBounds 会偏移 bbox） */
  override hitTestRect(r: Rectangle): boolean {
    return rectsIntersect(this.getBounds(), { x: r.x, y: r.y, width: r.width, height: r.height });
  }

  override dispose(): void {
    this.textSprite = null;
    this.endLabels.dispose();
    super.dispose();
  }
}
