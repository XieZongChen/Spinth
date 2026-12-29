import { Graphics, GraphicsContext, Text } from 'pixi.js';
import { RectWidgetTrait } from '../../traits/rectWidgetTrait';
import type { IConnectionPolicyTrait } from '../../traits/connectionPolicyTrait';
import type {
  IInlineEditSession,
  IInlineEditableTrait,
  InlineEditDataInput,
} from '../../traits/inlineEditableTrait';
import { createSymbolEditSession } from './symbolEditSession';
import { markRender } from '../../common/render';
import { hexToNum } from '../../common/color';
import { drawDashedRect } from '../../common/dashedStroke';
import { CANVAS_FONT_SANS } from '../../common/font';
import { textThemeVersion } from '../../common/theme';
import { type IHostGeom, type IPoint, type IRect, type JoinDir } from '../../common/geometry';
import {
  createCanvasMeasurer,
  measureDoc,
  type IDocView,
  type ITextStyleProps,
} from '../../platform/textEngine/measure';
import { DocDisplay, type ITextRenderService } from '../../platform/textEngine/docDisplay';
import type { SymbolData } from '../../types';
import { SYMBOL_GLYPHS, type SymbolKind } from './symbolGlyphs.generated';
import type { HoverGeometry } from '../../platform/hover/hoverVm';
import {
  containFitGlyph,
  isBpmnEndEvent,
  resolveSymbolColor,
  symbolGlyphAnchor,
  symbolGlyphRect,
  symbolLabelRect,
  SYMBOL_LABEL_BAND,
  SYMBOL_LABEL_FONT_SIZE,
  SYMBOL_LABEL_LINE_HEIGHT,
  SYMBOL_LABEL_PADDING_X,
  truncateLabelToWidth,
} from './symbolGeometry';

/**
 * 按 kind 共享的 GraphicsContext 缓存（§4.4）：SVG 解析只在首次；颜色不进
 * 缓存键（tint 承载，任意色值不撑大缓存）；context 由本缓存持有，不随使用
 * 它的 Graphics 销毁（PIXI 8 契约：构造传入的 context destroy 不级联）。
 * 解析异常 / 未知 kind 返回 null → 调用方落占位图（§4.7，不抛错不阻断导入）。
 */
const glyphContextCache = new Map<string, GraphicsContext>();

function getGlyphContext(kind: string): GraphicsContext | null {
  const cached = glyphContextCache.get(kind);
  if (cached) return cached;
  const svg = SYMBOL_GLYPHS[kind as SymbolKind];
  if (!svg) return null;
  try {
    const ctx = new GraphicsContext().svg(svg);
    glyphContextCache.set(kind, ctx);
    return ctx;
  } catch {
    return null; // 单个符号解析失败不拖垮整帧渲染（§4.7）
  }
}

/** 占位图问号字号（视觉规格：图形区内居中） */
const PLACEHOLDER_MARK_SIZE = 18;

/**
 * 符号控件视图层（docs/04-widgets-and-diagrams/symbols-and-network.md）：root（pivot 中心）→
 * glyphLayer（共享 context 的 Graphics，tint 着色 + contain 适配）+
 * labelDisplay（标签带内居中的 DocDisplay，颜色独立于父容器 tint）。
 * 重绘守卫：symbol/label/color/width/height/主题版本/_textEditing；
 * 纯平移走快速路径（只改 root.position）。
 */
export class SymbolVm
  extends RectWidgetTrait<SymbolData & IRect>
  implements IConnectionPolicyTrait, IInlineEditableTrait
{
  /** 图标宿主：context 按 kind 切换（setter 换引用，不销毁共享 context） */
  private readonly glyphLayer = new Graphics();
  /** 未知 kind 占位（虚线框 + 问号；常驻节点，重绘只清画布） */
  private readonly placeholderLayer = new Graphics();
  private placeholderMark: Text | null = null;
  private labelDisplay: DocDisplay | null = null;
  /** 当前 glyphLayer 挂的 context kind（换 kind 才走 setter） */
  private renderedKind: string | null = null;
  /** 编辑态开关（descriptor onEnter/onExit 闭包直调，SHAPE 同模式）：进编辑
   *  清出画布标签 + 编辑期 render 早退；退出自 refresh 全量恢复 */
  private _textEditing = false;
  /** 渲染时主题版本（SHAPE 同款守卫）：无显式 color 时图标与标签随主题，
   *  setTheme 的 refreshAll 走 render(state,state)，无守卫会被快速路径吞掉 */
  private renderedThemeVer = 0;
  /** 底板是否已按当前图形/几何键绘制（编辑首帧保活 + 纯标签更新不重画 Graphics 的探针） */
  private bgRendered = false;

  /** 纹理服务经构造注入（标签与 TEXT 控件共享两级渲染） */
  constructor(private readonly textRender: ITextRenderService | null = null) {
    super({
      id: '',
      type: 'SYMBOL',
      zOrder: '',
      symbol: 'net-server',
      label: '',
      color: undefined,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
    this.root.addChild(this.glyphLayer, this.placeholderLayer);
  }

  isConnectionTarget(): boolean {
    return true;
  }

  /** 结束事件不出四向 Quick-Add 点（无后续活动；手动拉线不受影响） */
  canQuickAdd(): boolean {
    return !isBpmnEndEvent(this.state.symbol);
  }

  isRouteObstacle(): boolean {
    return true;
  }

  getEditSession(data: InlineEditDataInput): IInlineEditSession {
    return createSymbolEditSession(data);
  }

  setTextEditing(editing: boolean): void {
    if (this._textEditing === editing) return;
    this._textEditing = editing;
    if (!editing) {
      // 退出强制全量恢复：refresh = render(state,state) 绕 diff 管线（SHAPE 同款）
      this.refresh();
      return;
    }
    // 进编辑：立即清出画布标签（编辑器 DOM 独占视觉，不双显）
    this.labelDisplay?.destroy();
    this.labelDisplay = null;
    markRender();
  }

  override render(prev: SymbolData & IRect, next: SymbolData & IRect): void {
    const themeVer = textThemeVersion();
    const sameBg =
      this.bgRendered &&
      prev.symbol === next.symbol &&
      prev.color === next.color &&
      prev.width === next.width &&
      prev.height === next.height &&
      this.renderedThemeVer === themeVer;
    const sameText =
      (prev.label ?? '') === (next.label ?? '') && this.renderedThemeVer === themeVer;
    const hasLabel = (next.label ?? '').length > 0;
    this.renderLayered(next, {
      editing: this._textEditing,
      sameBg,
      fastPath: sameText && (!hasLabel || this.labelDisplay !== null),
      drawBg: () => {
        this.drawGraphics(next);
        this.bgRendered = true;
        this.renderedThemeVer = themeVer;
      },
      rebuildText: () => this.rebuildLabel(next),
      onFastPath: () => this.textRender?.markDirty(),
    });
  }

  /** 图形区：高 ≤ 32（h−24−8 ≤ 0）不画图标仅标签（§3.3）；未知 kind 落占位 */
  private drawGraphics(next: SymbolData & IRect): void {
    const color = resolveSymbolColor(next);
    const tintNum = hexToNum(color);
    const glyph = symbolGlyphRect(next.width, next.height);
    this.glyphLayer.visible = false;
    this.placeholderLayer.visible = false;
    if (glyph.height <= 0.5 || glyph.width <= 0.5) return;
    const ctx = getGlyphContext(next.symbol);
    if (ctx) {
      if (this.renderedKind !== next.symbol) {
        this.glyphLayer.context = ctx;
        this.renderedKind = next.symbol;
      }
      const fit = containFitGlyph(glyph);
      this.glyphLayer.scale.set(fit.scale);
      this.glyphLayer.position.set(fit.x, fit.y);
      this.glyphLayer.tint = tintNum;
      this.glyphLayer.visible = true;
    } else {
      this.drawPlaceholder(glyph, color);
      this.placeholderLayer.visible = true;
    }
  }

  /** 标签：单行截断（§5.4）+ 段落居中 + 带内垂直居中；带被压扁（h < 24）不画 */
  private rebuildLabel(next: SymbolData & IRect): void {
    this.labelDisplay?.destroy();
    this.labelDisplay = null;
    const band = symbolLabelRect(next.width, next.height);
    if ((next.label ?? '').length === 0 || band.height < SYMBOL_LABEL_BAND - 0.01) return;
    const style: ITextStyleProps = {
      fontFamily: CANVAS_FONT_SANS,
      fontSize: SYMBOL_LABEL_FONT_SIZE,
      lineHeight: SYMBOL_LABEL_LINE_HEIGHT / SYMBOL_LABEL_FONT_SIZE,
      color: resolveSymbolColor(next),
    };
    const availW = Math.max(next.width - SYMBOL_LABEL_PADDING_X * 2, 1);
    const measurer = createCanvasMeasurer();
    const visible = truncateLabelToWidth(next.label ?? '', availW, style, measurer);
    const view: IDocView = measureDoc(
      { paragraphs: [{ spans: [{ text: visible }], align: 'center' }], maxWidth: availW, style },
      { measurer },
    );
    this.labelDisplay = new DocDisplay(view, style, this.textRender);
    // 水平：从左内边距起（measure 的 align center 已把行烘焙进 [0, availW]，
    // 起点 = padding 才与 bbox 中轴对齐）；垂直：带内居中
    this.labelDisplay.position.set(
      SYMBOL_LABEL_PADDING_X,
      band.y + Math.max((band.height - view.height) / 2, 0),
    );
    this.root.addChild(this.labelDisplay);
  }

  /** 未知 kind 占位（§4.7）：图形区内虚线框 + 中心问号，标签照常显示 */
  private drawPlaceholder(glyph: IRect, color: string): void {
    const g = this.placeholderLayer;
    g.clear();
    g.setStrokeStyle({ width: 1.5, color: hexToNum(color), cap: 'round' });
    drawDashedRect(g, glyph, 5, { minDivisions: 2, round: true });
    if (!this.placeholderMark) {
      this.placeholderMark = new Text({
        text: '?',
        style: { fontFamily: CANVAS_FONT_SANS, fontSize: PLACEHOLDER_MARK_SIZE, fill: 0xffffff },
      });
      this.placeholderMark.anchor.set(0.5);
      this.placeholderLayer.addChild(this.placeholderMark);
    }
    this.placeholderMark.position.set(glyph.x + glyph.width / 2, glyph.y + glyph.height / 2);
    this.placeholderMark.style.fill = hexToNum(color);
  }

  // —— 命中/几何：rect 型语义（SHAPE 同款；旋转恒 0） ——

  override getAnchorPoint(join: JoinDir, t: number, geom?: IHostGeom): IPoint {
    const g = geom ?? this.getHostGeom();
    return symbolGlyphAnchor(g.rect, join, t);
  }

  /** BPMN 事件/网关贴合图标本身的 SVG 轮廓；其余符号按控件整框圆角。 */
  getHoverGeometry(_world?: IPoint): HoverGeometry {
    const r = this.getHostGeom().rect;
    const glyph = symbolGlyphRect(r.width, r.height);
    const fit = containFitGlyph(glyph);
    const x = r.x + fit.x;
    const y = r.y + fit.y;
    const s = fit.scale;
    if (
      this.state.symbol === 'bpmn-start-event' ||
      this.state.symbol === 'bpmn-intermediate-event' ||
      this.state.symbol === 'bpmn-end-event'
    ) {
      const radius = (this.state.symbol === 'bpmn-end-event' ? 19.5 : 20.5) * s;
      return { kind: 'ellipse', cx: x + 24 * s, cy: y + 24 * s, rx: radius, ry: radius };
    }
    if (
      this.state.symbol === 'bpmn-gateway-exclusive' ||
      this.state.symbol === 'bpmn-gateway-parallel' ||
      this.state.symbol === 'bpmn-gateway-inclusive'
    ) {
      const diamond: ReadonlyArray<readonly [number, number]> = [
        [24, 3.5],
        [44.5, 24],
        [24, 44.5],
        [3.5, 24],
      ];
      return {
        kind: 'poly',
        points: diamond.map(([vx, vy]) => ({ x: x + vx * s, y: y + vy * s })),
      };
    }
    return { kind: 'rect', rect: r, rotation: 0, radius: 8 };
  }
}
