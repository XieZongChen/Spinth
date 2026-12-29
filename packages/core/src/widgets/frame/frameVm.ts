import { Graphics, Point, Text } from 'pixi.js';
import { RectWidgetTrait } from '../../traits/rectWidgetTrait';
import type { IConnectionPolicyTrait } from '../../traits/connectionPolicyTrait';
import { markRender } from '../../common/render';
import { hexToNum, isHex6 } from '../../common/color';
import { CANVAS_FONT_SANS } from '../../common/font';
import {
  drawFrameBody,
  drawFrameBorder,
  drawFrameHeaderAccent,
  drawFrameHeaderTint,
  drawFrameLaneSeparators,
  drawFrameLockIcon,
  drawFrameSeparator,
} from './framePaint';
import { contrastTextOn } from '../../common/contrast';
import { currentTextTheme, defaultTextColor, textThemeVersion } from '../../common/theme';
import { createCanvasMeasurer } from '../../platform/textEngine/measure';
import type { IPoint, IRect } from '../../common/geometry';
import type { FrameData } from '../../types';
import {
  FRAME_CORNER_RADIUS,
  FRAME_DEFAULT_BORDER,
  FRAME_DEFAULT_BORDER_DARK,
  FRAME_HIT_EDGE,
  FRAME_HIT_EDGE_MAX,
  FRAME_TITLE_FONT,
  FRAME_TITLE_MIN_SIZE,
  frameHitTest,
  frameLaneLayout,
  frameLaneRatiosEqual,
  frameLanesEqual,
  frameTitleRect,
  truncateTitle,
} from './frameGeometry';
import { pointInRotatedRect } from '../../platform/rectEditor/rotateMath';
import type { HoverGeometry } from '../../platform/hover/hoverVm';

/** 标题深色（浅带底自适应双态之一，docs/04-widgets-and-diagrams/containers-and-frames.md——SHAPE §16 同款） */
const TITLE_DARK = '#333333';
const TITLE_LIGHT = '#ffffff';
/** 深色模式把默认浅中性底替换为与 --spinth-surface 同源的暗面 */
const FRAME_DARK_SURFACE = '#26262f';
const FRAME_LIGHT_NEUTRAL_FILLS = new Set(['#ffffff', '#f8fafc', '#f1f5f9']);

/**
 * 容器控件视图层（docs/04-widgets-and-diagrams/containers-and-frames.md）：背景 + 边框 + 标题带（与底
 * 同色，'none' 时透明）+ 带沿分隔线 + 单行左对齐标题。子元素不是容器的
 * 子树——不裁剪、渲染互不相干（§0.2 拍板）。命中 = 标题带 ∪ 边框环
 * （§3.3），边框环宽按屏幕 px 折算（getScale 构造注入，现算不缓存）。
 */
export class FrameVm extends RectWidgetTrait<FrameData & IRect> implements IConnectionPolicyTrait {
  /** 背景/边框/分隔线共用一块 Graphics（全量重绘 = clear + 重画） */
  private readonly g = new Graphics();
  private titleText: Text | null = null;
  /** 各泳道标题 Text（按 lanes 下标；编辑某道时只清该槽位） */
  private laneTexts: Array<Text | null> = [];
  /** 编辑态开关（descriptor onEnter/onExit 闭包直调，SYMBOL 同模式）：进编辑
   *  清出画布标题 + 编辑期 render 早退；退出自 refresh 全量恢复 */
  private _titleEditing = false;
  private _editingLane: number | null = null;
  /** 渲染时主题版本（SYMBOL 同款守卫）：缺省标题色随带底/主题，setTheme 的
   *  refreshAll 走 render(state,state)，无守卫会被快速路径吞掉 */
  private renderedThemeVer = 0;
  /** 底板是否已按当前样式/几何键绘制（编辑首帧保活 + 纯文字更新不重画 Graphics 的探针） */
  private bgRendered = false;
  /** 泳道分隔线拖拽的临时比例（预览期零 Yjs 写；模型状态一更新即让位） */
  private _previewRatios: readonly number[] | undefined;

  /** vpScale 注入（widgetRuntime 工厂经上下文提供；缺省 1） */
  constructor(private readonly getScale: () => number = () => 1) {
    super({
      id: '',
      type: 'FRAME',
      zOrder: '',
      title: '',
      color: '#ffffff',
      borderStyle: 'solid',
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
    this.root.addChild(this.g);
  }

  setTitleEditing(editing: boolean): void {
    if (this._titleEditing === editing) return;
    this._titleEditing = editing;
    if (!editing) {
      // 退出强制全量恢复：refresh = render(state,state) 绕 diff 管线（SYMBOL 同款）
      this.refresh();
      return;
    }
    // 进编辑：立即清出画布标题（编辑器 DOM 独占视觉，不双显）
    this.destroyTitle();
    markRender();
  }

  /** 泳道标题编辑态：只隐藏该道画布文字，池标题与其他泳道照常；退出 refresh 恢复 */
  setEditingLane(index: number | null): void {
    if (this._editingLane === index) return;
    this._editingLane = index;
    if (index === null) {
      this.refresh();
      return;
    }
    const lane = this.laneTexts[index];
    if (lane) {
      lane.destroy();
      this.laneTexts[index] = null;
    }
    markRender();
  }

  override render(prev: FrameData & IRect, next: FrameData & IRect): void {
    // 模型状态一更新即为权威事实：拖拽预览让位（取消/落库后的首帧都能自愈）
    this._previewRatios = undefined;
    const themeVer = textThemeVersion();
    const sameBg =
      this.bgRendered &&
      prev.color === next.color &&
      prev.fill === next.fill &&
      prev.borderColor === next.borderColor &&
      prev.borderWidth === next.borderWidth &&
      prev.borderStyle === next.borderStyle &&
      prev.headerSide === next.headerSide &&
      prev.locked === next.locked &&
      // 背景分割线只依赖泳道数量与比例；标题逐字变化只重建文字（sameText），不重画 Graphics
      (prev.lanes?.length ?? 0) === (next.lanes?.length ?? 0) &&
      frameLaneRatiosEqual(prev.laneRatios, next.laneRatios) &&
      prev.width === next.width &&
      prev.height === next.height &&
      this.renderedThemeVer === themeVer;
    const hasTitle = (next.title ?? '').length > 0;
    // 泳道文字节点齐备性：某道编辑中销毁过，退出 refresh 必须走全量重建
    const laneLayout = frameLaneLayout(
      next.width,
      next.height,
      next.headerSide ?? 'top',
      next.lanes,
      next.laneRatios,
    );
    const laneTextsReady =
      !laneLayout || next.lanes!.every((t, i) => t.length === 0 || Boolean(this.laneTexts[i]));
    const sameText =
      prev.title === next.title &&
      prev.titleColor === next.titleColor &&
      frameLanesEqual(prev.lanes, next.lanes) &&
      this.renderedThemeVer === themeVer;
    this.renderLayered(next, {
      editing: this._titleEditing || this._editingLane !== null,
      sameBg,
      fastPath: sameText && (!hasTitle || this.titleText !== null) && laneTextsReady,
      drawBg: () => {
        this.drawFrameGraphics(next);
        this.bgRendered = true;
        this.renderedThemeVer = themeVer;
      },
      rebuildText: () => this.rebuildTexts(next),
    });
  }

  /** 背景/边框/分隔线（纯 Graphics）：样式键变化时重绘，与标题文字解耦 */
  private drawFrameGraphics(next: FrameData & IRect): void {
    const side = next.headerSide ?? 'top';
    const borderWidth = next.borderWidth ?? 1;
    // 边框色缺省随明暗主题（§2.1：浅 slate-300 / 暗 slate-600；坏值兜底防 NaN 色）
    const strokeColor = hexToNum(resolveFrameBorderColor(next));
    const layout = frameLaneLayout(next.width, next.height, side, next.lanes, next.laneRatios);
    const w = next.width;
    const h = next.height;
    const radius = Math.min(FRAME_CORNER_RADIUS, w / 2, h / 2);
    const fill = next.fill !== 'none';
    const fillColor = resolveFrameFillColor(next);

    this.g.clear();
    if (layout) {
      // 多泳道 BPMN 池：严格直角 rect，不走圆角卡片
      if (fill) this.g.rect(0, 0, w, h).fill({ color: hexToNum(fillColor) });
      if (next.borderStyle === 'solid') {
        this.g.rect(0, 0, w, h).stroke({ width: borderWidth, color: strokeColor });
      } else {
        drawFrameBorder(this.g, w, h, next.borderStyle, borderWidth, strokeColor, 0);
      }
      drawFrameLaneSeparators(this.g, layout, w, h, strokeColor);
    } else {
      if (fill) drawFrameBody(this.g, w, h, radius, hexToNum(fillColor));
      if (fill) drawFrameHeaderTint(this.g, side, w, h, radius);
      drawFrameHeaderAccent(this.g, side, w, h, strokeColor);
      drawFrameSeparator(this.g, side, w, h, strokeColor, radius);
      drawFrameBorder(this.g, w, h, next.borderStyle, borderWidth, strokeColor, radius);
    }
    if (next.locked) {
      drawFrameLockIcon(this.g, side, w, h, hexToNum(resolveFrameTitleColor(next)));
    }
  }

  /** 标题/泳道文字全量重建：单行左对齐、带内垂直居中，超出可用宽截断 */
  private rebuildTexts(next: FrameData & IRect): void {
    const side = next.headerSide ?? 'top';
    const layout = frameLaneLayout(next.width, next.height, side, next.lanes, next.laneRatios);
    const hasTitle = (next.title ?? '').length > 0;
    this.destroyTitle();
    this.destroyLaneTexts();
    const hasLaneTitle = !!layout && layout.laneRects.some((l) => l.title.length > 0);
    if (
      (hasTitle || hasLaneTitle) &&
      next.width >= FRAME_TITLE_MIN_SIZE &&
      next.height >= FRAME_TITLE_MIN_SIZE
    ) {
      const color = resolveFrameTitleColor(next);
      const measurer = createCanvasMeasurer();
      const measureStyle = {
        fontFamily: CANVAS_FONT_SANS,
        fontSize: FRAME_TITLE_FONT,
        lineHeight: 1,
        color,
      };
      const measure = (s: string): number => measurer.measure(s, measureStyle);
      if (hasTitle) {
        const poolRect = layout
          ? layout.poolTitleRect
          : frameTitleRect(next.width, next.height, side);
        this.titleText = this.createTitleNode(next.title ?? '', poolRect, color, measure);
      }
      if (layout) {
        for (const lane of layout.laneRects) {
          if (!lane.title) continue;
          this.laneTexts[lane.index] = this.createTitleNode(
            lane.title,
            lane.titleRect,
            color,
            measure,
          );
        }
      }
    }
  }

  /**
   * 泳道分隔线拖拽的视觉预览（docs/04-widgets-and-diagrams/bpmn.md）：按临时比例重画
   * 底图与泳道文字，**零 Yjs 写**（渲染同步铁律：手势期只做视觉代理）。模型状态一旦
   * 更新（落库 / undo / 取消后的 refresh）即由 render 覆盖本预览。
   */
  previewLaneRatios(ratios: readonly number[] | undefined): void {
    if (!this.state.lanes || this.state.lanes.length < 2) return;
    this._previewRatios = ratios;
    this.renderLanePreview();
  }

  /** 结束分隔线拖拽预览（取消手势回弹 / 落库前收尾） */
  clearLanePreview(): void {
    if (this._previewRatios === undefined) return;
    this._previewRatios = undefined;
    this.renderLanePreview();
  }

  private renderLanePreview(): void {
    const temp = { ...this.state, laneRatios: this._previewRatios } as FrameData & IRect;
    this.drawFrameGraphics(temp);
    this.rebuildTexts(temp);
    markRender();
  }

  /** 容器不出四向连线快捷点（泳道浮层接管容器交互；普通拉线工具落点不受影响） */
  isConnectionTarget(): boolean {
    return true;
  }

  canQuickAdd(): boolean {
    return false;
  }

  isRouteObstacle(): boolean {
    return true;
  }

  /** 单行标题节点（池/泳道共用）：左对齐、垂直中线对齐，超出截断 */
  private createTitleNode(
    text: string,
    rect: IRect,
    color: string,
    measure: (s: string) => number,
  ): Text {
    const visible = truncateTitle(text, rect.width, measure);
    const node = new Text({
      text: visible,
      style: { fontFamily: CANVAS_FONT_SANS, fontSize: FRAME_TITLE_FONT, fill: hexToNum(color) },
    });
    node.anchor.set(0, 0.5);
    node.position.set(rect.x, rect.y + rect.height / 2);
    this.root.addChild(node);
    return node;
  }

  private destroyTitle(): void {
    this.titleText?.destroy();
    this.titleText = null;
  }

  private destroyLaneTexts(): void {
    for (const t of this.laneTexts) t?.destroy();
    this.laneTexts = [];
  }

  override dispose(): void {
    this.destroyLaneTexts();
    super.dispose();
  }

  // —— 命中/几何：标题带 ∪ 边框环（§3.3；旋转恒 0） ——

  override hitTestPoint(p: Point): boolean {
    const b = this.state;
    const w = b.width * this.root.scale.x;
    const h = b.height * this.root.scale.y;
    const rect = { x: this.root.x - w / 2, y: this.root.y - h / 2, width: w, height: h };
    if (!pointInRotatedRect(p, rect, this.root.rotation)) return false;
    // 边框环按屏幕 px 折算（0.2x 下 8 世界 px 只有 1.6 屏幕 px 抓不住；上限防
    // 深缩放环宽吞掉内部）——每帧现算，不缓存（缩放随时变）
    const scale = this.getScale() || 1;
    const edgeWorld = Math.min(
      Math.max(FRAME_HIT_EDGE / scale, FRAME_HIT_EDGE),
      FRAME_HIT_EDGE_MAX,
    );
    return frameHitTest(
      { x: p.x, y: p.y },
      rect,
      this.state.headerSide ?? 'top',
      edgeWorld,
      this.state.lanes,
    );
  }

  /** 贴合池容器圆角；多泳道池严格直角，与 FrameVm 实际绘制同源。 */
  getHoverGeometry(_world?: IPoint): HoverGeometry {
    const s = this.state;
    const layout = frameLaneLayout(s.width, s.height, s.headerSide ?? 'top', s.lanes, s.laneRatios);
    const rect = this.getHostGeom().rect;
    return {
      kind: 'rect',
      rect,
      rotation: 0,
      radius: layout ? 0 : Math.min(FRAME_CORNER_RADIUS, rect.width / 2, rect.height / 2),
    };
  }
}

/** 标题缺省色（docs/04-widgets-and-diagrams/containers-and-frames.md 双态护栏）：per-实例 titleColor 优先；
 *  填充实色随带底自适应（深带浅字/浅带深字——SHAPE defaultTextColorForFill
 *  同款判据，因 frameGeometry 保持纯模块不复用 shapeVm 的导出）；无填充对
 *  画布走主题墨色。渲染 / 编辑器 / 对比度护栏测试共用本单源 */
export function resolveFrameTitleColor(data: {
  titleColor?: string;
  fill?: 'solid' | 'none';
  color: string;
}): string {
  if (isHex6(data.titleColor)) return data.titleColor;
  if (data.fill === 'none' || !data.color) return defaultTextColor();
  return contrastTextOn(resolveFrameFillColor(data), TITLE_DARK, TITLE_LIGHT);
}

/** 容器的有效填充色（docs/04-widgets-and-diagrams/containers-and-frames.md）：浅色模式原样
 *  返回实例色；深色模式仅把默认浅中性底替换为暗面，用户显式彩色保持不变。 */
export function resolveFrameFillColor(data: Pick<FrameData, 'color'>): string {
  if (currentTextTheme() !== 'dark') return data.color;
  return FRAME_LIGHT_NEUTRAL_FILLS.has(data.color.trim().toLowerCase())
    ? FRAME_DARK_SURFACE
    : data.color;
}

/** 边框缺省色（明暗自适应；ActionBar 派生色点与渲染共用） */
export function resolveFrameBorderColor(data: { borderColor?: string }): string {
  if (isHex6(data.borderColor)) return data.borderColor;
  return currentTextTheme() === 'dark' ? FRAME_DEFAULT_BORDER_DARK : FRAME_DEFAULT_BORDER;
}
