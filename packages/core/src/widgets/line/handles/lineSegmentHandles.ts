import type { Container } from 'pixi.js';
import { LineGraphicsOverlay } from '../hover/lineGraphicsOverlay';
import { CORNER_HANDLE_SCREEN } from './lineHandles';
import { capsuleAnchors, type IPt } from '../route/lineMath';
import type { IRect } from '../../../common/geometry';
import { SELECTION_COLOR } from '../../../common/selectionStyle';

/**
 * 线段中点手柄（docs/03-render-and-interaction/connectors-and-routing.md，参考同款）：单选连线时的蓝色胶囊
 * （沿段方向旋转），提示段级操作（滑移手势抓取点）。
 * 锚点 = capsuleAnchors 单一事实源（参考规格）：无字 = 每主段
 * （屏显 ≥60px）中点；有字 = 文字两侧各侧可见部分弧长中点（避字双胶囊）。
 * 尺寸按视口 scale 反补偿；hover 段放大 1.25×。eventMode none：命中判定
 * 由 lineService 按距离完成。
 */

const SEG_HANDLE_LEN = 24;
const SEG_HANDLE_THICK = 6;
const HOVER_SCALE = 1.25;

export class LineSegmentHandles extends LineGraphicsOverlay {
  constructor(parent: Container) {
    super(parent);
  }

  /** 显示段手柄（pts 视觉语义路径；scale 反补偿；activeIndex = 锚点数组
   *  序号，hover 放大；knockout = 文字镂空矩形（null = 无字走主段口径）；
   *  corners = 内部拐点手柄（docs/04-widgets-and-diagrams/flowchart.md G-11——6 屏幕 px
   *  方块，仅 ELBOWED 传入；null = 不画）；anchored = 端点锚定标记
   *  （近形禁拖：锚定端相邻段不出胶囊——与抓取 segmentBodyGrabbable 同源） */
  show(
    pts: readonly IPt[],
    scale = 1,
    activeIndex: number | null = null,
    knockout: IRect | null = null,
    corners: readonly IPt[] | null = null,
    anchored?: { start: boolean; end: boolean },
  ): void {
    const s = scale || 1;
    this.g.clear();
    // 整线柔和底光：先于拐点方块与胶囊绘制，不改变原有手柄的层级与命中。
    if (pts.length >= 2) {
      this.g.moveTo(pts[0]!.x, pts[0]!.y);
      for (let i = 1; i < pts.length; i++) this.g.lineTo(pts[i]!.x, pts[i]!.y);
      this.g.stroke({
        width: 4 / s,
        color: SELECTION_COLOR,
        alpha: 0.28,
        cap: 'round',
        join: 'round',
      });
    }
    if (corners && corners.length > 0) {
      // 拐点方块：先画（层序在胶囊之下——拐点是更小的精操作目标）
      const half = CORNER_HANDLE_SCREEN / 2 / s;
      for (const c of corners) {
        this.g.rect(c.x - half, c.y - half, half * 2, half * 2).fill({ color: SELECTION_COLOR });
      }
    }
    capsuleAnchors(pts, s, knockout, anchored).forEach(({ geom }, i) => {
      const len = (SEG_HANDLE_LEN / s) * (i === activeIndex ? HOVER_SCALE : 1);
      const thick = (SEG_HANDLE_THICK / s) * (i === activeIndex ? HOVER_SCALE : 1);
      const r = thick / 2;
      const half = len / 2 - r; // 直段半长（两端各让出半圆）
      const dx = Math.cos(geom.angle);
      const dy = Math.sin(geom.angle);
      const nx = -dy;
      const ny = dx;
      const c1 = { x: geom.mid.x - dx * half, y: geom.mid.y - dy * half };
      const c2 = { x: geom.mid.x + dx * half, y: geom.mid.y + dy * half };
      this.g.circle(c1.x, c1.y, r).circle(c2.x, c2.y, r);
      this.g
        .moveTo(c1.x + nx * r, c1.y + ny * r)
        .lineTo(c2.x + nx * r, c2.y + ny * r)
        .lineTo(c2.x - nx * r, c2.y - ny * r)
        .lineTo(c1.x - nx * r, c1.y - ny * r)
        .closePath();
      this.g.fill({ color: SELECTION_COLOR });
    });
    this.reveal();
  }
}
