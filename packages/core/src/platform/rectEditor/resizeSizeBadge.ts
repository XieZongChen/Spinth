import { Container, Graphics, Text } from 'pixi.js';
import type { IRect } from '../../common/geometry';
import { markRender } from '../../common/render';
import { CANVAS_FONT_SANS } from '../../common/font';
import { SELECTION_COLOR } from '../../common/selectionStyle';
import { rotatedRectCorners } from './rotateMath';
import { formatAngle } from './rotateZones';

/** 缩放尺寸胶囊只读状态（anchor 为胶囊顶边中点世界坐标；隐藏时 null） */
export interface IResizeSizeBadgeState {
  text: string;
  x: number;
  y: number;
}

const FONT_SCREEN = 11;
const PAD_X_SCREEN = 6;
const PAD_Y_SCREEN = 3;
const GAP_SCREEN = 10;

/**
 * 缩放实时 W × H 尺寸胶囊（docs/03-render-and-interaction/selection-and-transform.md）：
 * 纯 PIXI Container + 单个 Graphics 背景 + 惰性单个 Text，不写 Yjs、不用 Filter。
 * Text 在 jsdom/无 Canvas 2D 环境不可用时只画背景，state 仍返回准确 anchor/文案。
 */
export class ResizeSizeBadge {
  readonly root = new Container();
  private readonly bg = new Graphics();
  private text: Text | null = null;
  private textUnavailable = false;
  private label = '';
  private anchor = { x: 0, y: 0 };
  private angleVisible = false;

  constructor(parent: Container) {
    this.root.eventMode = 'none';
    this.root.visible = false;
    this.root.addChild(this.bg);
    parent.addChild(this.root);
  }

  get state(): IResizeSizeBadgeState | null {
    if (!this.root.visible || this.angleVisible) return null;
    return { text: this.label, x: this.anchor.x, y: this.anchor.y };
  }

  get angleState(): IResizeSizeBadgeState | null {
    if (!this.root.visible || !this.angleVisible) return null;
    return { text: this.label, x: this.anchor.x, y: this.anchor.y };
  }

  show(rect: IRect, scale: number, rotation = 0): void {
    this.angleVisible = false;
    this.present(`${Math.round(rect.width)} × ${Math.round(rect.height)}`, rect, scale, rotation);
  }

  /** 旋转拖拽实时角度（与尺寸胶囊互斥）。 */
  showAngle(rect: IRect, scale: number, theta: number): void {
    this.angleVisible = true;
    this.present(formatAngle(theta), rect, scale, theta);
  }

  private present(label: string, rect: IRect, scale: number, rotation = 0): void {
    const s = scale || 1;
    this.label = label;
    this.anchor = anchorOf(rect, rotation, s);
    const font = FONT_SCREEN / s;
    this.ensureText();
    // 必须先改文案/字号再测量：否则底框按上一帧旧文案或初始 11px 字号撑开，
    // 文案位数变化/非 1× 缩放首帧会滞后一帧
    if (this.text) {
      if (this.text.text !== this.label) this.text.text = this.label;
      if (this.text.style.fontSize !== font) this.text.style.fontSize = font;
      const res = Math.max(
        1,
        Math.min(4, s * (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1)),
      );
      if (this.text.resolution !== res) this.text.resolution = res;
    }

    const padX = PAD_X_SCREEN / s;
    const padY = PAD_Y_SCREEN / s;
    const textW = this.measureWidth(font);
    const textH = this.measureHeight(font);
    const w = textW + padX * 2;
    const h = textH + padY * 2;
    this.bg.clear();
    this.bg.roundRect(-w / 2, 0, w, h, Math.min(4 / s, h / 2)).fill({ color: SELECTION_COLOR });
    this.root.position.set(this.anchor.x, this.anchor.y);
    this.root.visible = true;
    if (this.text) this.text.position.set(-textW / 2, padY);
    markRender();
  }

  hide(): void {
    if (!this.root.visible) return;
    this.root.visible = false;
  }

  /** Text 惰性创建：jsdom/无 Canvas 2D 时构造或测量抛错即只保留背景 */
  private ensureText(): void {
    if (this.text || this.textUnavailable) return;
    try {
      this.text = new Text({
        text: '',
        style: {
          fill: 0xffffff,
          fontSize: FONT_SCREEN,
          fontWeight: '600',
          fontFamily: CANVAS_FONT_SANS,
        },
      });
      this.root.addChild(this.text);
    } catch {
      this.textUnavailable = true;
    }
  }

  private measureWidth(font: number): number {
    try {
      if (this.text && this.text.width > 0) return this.text.width;
    } catch {
      // 无 Canvas 2D 的测量失败走估算
    }
    return Math.max(1, this.label.length * font * 0.62);
  }

  private measureHeight(font: number): number {
    try {
      if (this.text && this.text.height > 0) return this.text.height;
    } catch {
      // 同上
    }
    return font * 1.25;
  }
}

function anchorOf(rect: IRect, rotation: number, scale: number): { x: number; y: number } {
  if (rotation === 0) {
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height + GAP_SCREEN / scale };
  }
  const corners = rotatedRectCorners(rect, rotation);
  let minX = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of corners) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { x: (minX + maxX) / 2, y: maxY + GAP_SCREEN / scale };
}
