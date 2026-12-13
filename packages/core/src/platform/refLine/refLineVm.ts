import { Graphics, Container, Text } from 'pixi.js';
import { markRender } from '../../common/render';
import { CANVAS_FONT_SANS } from '../../common/font';
import type { IRefLineSegment } from './adsorber';
import type { ISpacingGap } from './spacingGuides';

const LINE_COLOR = 0xf43f5e;
const LINE_WIDTH_SCREEN = 1;
/** 局部线段两端各外延 6 屏幕 px；端标垂直于主线、每端半长 3 屏幕 px（总宽 6px） */
const LINE_EXTEND_SCREEN = 6;
const LINE_TICK_HALF_SCREEN = 3;
/** 等间距徽标色（docs/03-render-and-interaction/snapping-and-refline.md 橙色系，与对齐红区分） */
const SPACING_COLOR = 0xe8930c;
const SPACING_TEXT_COLOR = 0xffffff;
/** 徽标屏幕规格：字号 11、胶囊内边 5×3、桥线端帽 4 */
const BADGE_FONT_SCREEN = 11;
const BADGE_PAD_SCREEN = 5;
const BADGE_CAP_SCREEN = 4;

/** 轴线段 + 两端端标：axis 是主线方向，cross 是另一轴坐标 */
function drawAxisSegmentWithTicks(
  g: Graphics,
  axis: 'x' | 'y',
  cross: number,
  start: number,
  end: number,
  extend: number,
  halfTick: number,
  stroke: { width: number; color: number },
): void {
  const a = start - extend;
  const b = end + extend;
  if (axis === 'y') {
    g.moveTo(cross, a).lineTo(cross, b).stroke(stroke);
    g.moveTo(cross - halfTick, a)
      .lineTo(cross + halfTick, a)
      .stroke(stroke);
    g.moveTo(cross - halfTick, b)
      .lineTo(cross + halfTick, b)
      .stroke(stroke);
  } else {
    g.moveTo(a, cross).lineTo(b, cross).stroke(stroke);
    g.moveTo(a, cross - halfTick)
      .lineTo(a, cross + halfTick)
      .stroke(stroke);
    g.moveTo(b, cross - halfTick)
      .lineTo(b, cross + halfTick)
      .stroke(stroke);
  }
}

/**
 * 参考线绘制（docs/03-render-and-interaction/snapping-and-refline.md）：对齐命中线横贯当前视口（红）；等间距徽标 +
 * 间隙桥线（橙）。宽度/字号按缩放反向补偿（屏幕恒定）。root 为 Container——
 * 线走 Graphics、徽标文字走 Text（pixi Graphics 无法承载文本）。
 */
export class RefLineVm {
  readonly root = new Container();
  private readonly lineG = new Graphics();
  private readonly badgeLayer = new Container();

  constructor(parent: Container) {
    this.root.eventMode = 'none';
    this.root.visible = false;
    this.root.zIndex = 900;
    this.root.addChild(this.lineG, this.badgeLayer);
    parent.addChild(this.root);
  }

  show(
    vSegments: IRefLineSegment[],
    hSegments: IRefLineSegment[],
    gaps: ISpacingGap[],
    scale: number,
  ): void {
    const has = vSegments.length > 0 || hSegments.length > 0 || gaps.length > 0;
    this.root.visible = has;
    if (!has) return;
    const lw = LINE_WIDTH_SCREEN / scale;
    const ext = LINE_EXTEND_SCREEN / scale;
    const tick = LINE_TICK_HALF_SCREEN / scale;
    const g = this.lineG;
    g.clear();
    const stroke = { width: lw, color: LINE_COLOR };
    for (const seg of vSegments)
      drawAxisSegmentWithTicks(g, 'y', seg.pos, seg.start, seg.end, ext, tick, stroke);
    for (const seg of hSegments)
      drawAxisSegmentWithTicks(g, 'x', seg.pos, seg.start, seg.end, ext, tick, stroke);
    this.drawBadges(gaps, scale);
    markRender();
  }

  hide(): void {
    if (!this.root.visible) return;
    this.root.visible = false;
    this.lineG.clear();
    this.clearBadges();
    markRender();
  }

  /** 徽标层每帧销毁重建（拖拽 move 低频、数量 ≤4——与 docDisplay 同模式） */
  private drawBadges(gaps: ISpacingGap[], scale: number): void {
    this.clearBadges();
    const font = BADGE_FONT_SCREEN / scale;
    const cap = BADGE_CAP_SCREEN / scale;
    const bridge = this.lineG; // 桥线与对齐线同 Graphics（同为矢量描边）
    const stroke = { width: 1 / scale, color: SPACING_COLOR };
    for (const gap of gaps) {
      const mid = (gap.from + gap.to) / 2;
      drawAxisSegmentWithTicks(bridge, gap.axis, gap.cross, gap.from, gap.to, 0, cap, stroke);
      const x = gap.axis === 'x' ? mid : gap.cross;
      const y = gap.axis === 'x' ? gap.cross : mid;
      this.badgeLayer.addChild(this.mkBadge(`${Math.round(gap.value)}`, x, y, font, scale));
    }
  }

  /** 数字胶囊：圆角底 + 白字，中心钉在 (x,y)（屏幕恒定尺寸） */
  private mkBadge(label: string, x: number, y: number, font: number, scale: number): Container {
    const text = new Text({
      text: label,
      style: { fill: SPACING_TEXT_COLOR, fontSize: font, fontFamily: CANVAS_FONT_SANS },
    });
    text.resolution = Math.max(1, scale); // 高倍缩放下保持文字清晰
    const pad = BADGE_PAD_SCREEN / scale;
    const w = text.width + pad * 2;
    const h = text.height + (pad * 2) / 2.5;
    // 胶囊底走同一 Text 的背景不可行——用 Graphics 垫底，Text 装入 Container 返回
    const wrap = new Container();
    const bg = new Graphics();
    const r = h / 2;
    bg.roundRect(-w / 2, -h / 2, w, h, r).fill({ color: SPACING_COLOR });
    wrap.addChild(bg, text);
    text.position.set(-text.width / 2, -text.height / 2);
    wrap.position.set(x, y);
    return wrap;
  }

  private clearBadges(): void {
    for (const c of [...this.badgeLayer.children]) c.destroy();
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
