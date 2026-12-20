import { Graphics, type Container } from 'pixi.js';
import { darkenHex, hexToNum } from '../../../common/color';
import { DASH_LENGTH, drawDashedRect } from '../../../common/dashedStroke';
import type { IRect } from '../../../common/geometry';
import { currentTextTheme } from '../../../platform/textEngine/theme';
import type { CompartmentData, LineArrow, ShapeData, ShapeType } from '../../../types';
import { layoutCompartment } from '../../compartment/compartmentLayout';
import { drawCompartmentFrame } from '../../compartment/compartmentPaint';
import { drawShapeGraphics } from '../../shape/shapeGraphics';
import { SYMBOL_LABEL_BAND, SYMBOL_LABEL_GAP } from '../../symbol/symbolGeometry';
import type { IQuickAddSpec, QuickAddLineStyle } from '../draw/quickAddProviders';
import { drawLineArrow } from '../route/lineArrowGeom';
import type { IPt } from '../route/lineMath';
import { strokeLinePath } from '../route/lineStroke';
import { LineGraphicsOverlay } from './lineGraphicsOverlay';

/**
 * quick-add 影子预览（docs/03-render-and-interaction/connectors-and-routing.md）：hover 快捷按钮时
 * 显示「点击后会发生什么」——消费 `quickAddPlan` 产出的 `IQuickAddSpec`，直接复用各控件
 * 真实绘制单源（形状路径/语义色/暗色投影/分栏头区/圆角折线与箭头），整体以半透明幽灵态呈现。
 */

const GHOST_ALPHA = 0.58;
const LINE_COLOR_LIGHT = '#64748b';
const LINE_COLOR_DARK = '#94a3b8';
const LINE_STROKE_WIDTH = 1.5;

function ghostLineColor(): string {
  return currentTextTheme() === 'dark' ? LINE_COLOR_DARK : LINE_COLOR_LIGHT;
}

function drawGhostConnector(g: Graphics, pts: IPt[], style?: QuickAddLineStyle): void {
  if (pts.length < 2) return;
  const color = ghostLineColor();
  strokeLinePath(g, pts, {
    lineType: 'ELBOWED',
    dashed: style?.dashed === true,
    strokeWidth: LINE_STROKE_WIDTH,
    color,
  });
  const colorNum = hexToNum(color);
  const startArrow: LineArrow = style?.startArrow ?? 'none';
  const endArrow: LineArrow = style?.endArrow ?? 'solid';
  if (startArrow !== 'none') {
    drawLineArrow(g, pts[1]!, pts[0]!, startArrow, LINE_STROKE_WIDTH, colorNum);
  }
  if (endArrow !== 'none') {
    drawLineArrow(
      g,
      pts[pts.length - 2]!,
      pts[pts.length - 1]!,
      endArrow,
      LINE_STROKE_WIDTH,
      colorNum,
    );
  }
}

function drawGhostNode(g: Graphics, rect: IRect, payload?: Record<string, unknown>): void {
  g.clear();
  g.position.set(rect.x, rect.y);
  const type = typeof payload?.type === 'string' ? payload.type : 'SHAPE';
  if (type === 'COMPARTMENT') {
    const data: CompartmentData = {
      id: '',
      type: 'COMPARTMENT',
      zOrder: '',
      variant: payload?.variant === 'entity' ? 'entity' : 'class',
      header: typeof payload?.header === 'string' ? payload.header : 'Class',
      sections: Array.isArray(payload?.sections) ? (payload.sections as string[]) : ['', ''],
      color: typeof payload?.color === 'string' ? payload.color : '#ffffff',
      borderColor: typeof payload?.borderColor === 'string' ? payload.borderColor : '#94a3b8',
      borderWidth: typeof payload?.borderWidth === 'number' ? payload.borderWidth : 1.5,
      ...(typeof payload?.headerBg === 'string' ? { headerBg: payload.headerBg } : {}),
    };
    const layout = layoutCompartment(data, rect.width, rect.height);
    drawCompartmentFrame(g, data, layout, null, rect.height);
    return;
  }
  if (type === 'STICKY') {
    const color = typeof payload?.color === 'string' ? payload.color : '#fff3b0';
    g.roundRect(0, 0, rect.width, rect.height, 4)
      .fill({ color: hexToNum(color) })
      .stroke({ width: 1, color: darkenHex(color, 0.14) });
    return;
  }
  if (type === 'SYMBOL') {
    const glyphH = Math.max(rect.height - SYMBOL_LABEL_BAND - SYMBOL_LABEL_GAP, 20);
    g.setStrokeStyle({ width: 1.5, color: hexToNum(ghostLineColor()), cap: 'round' });
    drawDashedRect(g, { x: 0, y: 0, width: rect.width, height: glyphH }, DASH_LENGTH);
    return;
  }
  const shapeData: ShapeData & IRect = {
    id: '',
    type: 'SHAPE',
    zOrder: '',
    text: '',
    shapeType: (typeof payload?.shapeType === 'string'
      ? payload.shapeType
      : 'round-rect') as ShapeType,
    color: typeof payload?.color === 'string' ? payload.color : '#e8f0fb',
    borderStyle:
      payload?.borderStyle === 'dashed' || payload?.borderStyle === 'none'
        ? payload.borderStyle
        : 'solid',
    ...(typeof payload?.borderColor === 'string' ? { borderColor: payload.borderColor } : {}),
    ...(typeof payload?.borderWidth === 'number' ? { borderWidth: payload.borderWidth } : {}),
    ...(payload?.fill === 'none' || payload?.fill === 'solid' ? { fill: payload.fill } : {}),
    ...(typeof payload?.badge === 'string' ? { badge: payload.badge as ShapeData['badge'] } : {}),
    x: 0,
    y: 0,
    width: rect.width,
    height: rect.height,
  };
  drawShapeGraphics(g, shapeData);
}

export class LineGhostPreview extends LineGraphicsOverlay {
  /** 当前预览形态（探针 ghostModeDebug 同源）：rect = 幽灵节点（建新控件）；
   *  line = 折线连已有控件（方向被占） */
  mode: 'rect' | 'line' | null = null;
  /** 目标控件幽灵图形（平移到 rect 左上角，直接复用各控件本地坐标绘制单源） */
  private readonly nodeG = new Graphics();

  constructor(parent: Container) {
    super(parent);
    this.alpha = GHOST_ALPHA;
    this.addChild(this.nodeG);
  }

  /** 建新控件预览（quickAddPlan create 分支）：消费 spec 还原真实形状/配色/分栏/箭头 */
  showAt(rect: IRect, route: IPt[], spec?: IQuickAddSpec): void {
    this.g.clear();
    drawGhostConnector(this.g, route, spec?.lineStyle);
    drawGhostNode(this.nodeG, rect, spec?.payload);
    this.nodeG.visible = true;
    this.mode = 'rect';
    this.reveal();
  }

  /** 方向被已有形状占据（quickAddTarget 命中）：画真实圆角路由折线 + 箭头 */
  showRoute(pts: IPt[], lineStyle?: QuickAddLineStyle): void {
    if (pts.length < 2) return;
    this.g.clear();
    this.nodeG.clear();
    this.nodeG.visible = false;
    drawGhostConnector(this.g, pts, lineStyle);
    this.mode = 'line';
    this.reveal();
  }

  override hide(): void {
    if (!this.visible) return;
    super.hide();
    this.mode = null;
  }
}
