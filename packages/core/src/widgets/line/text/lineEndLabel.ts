import { Container, Text } from 'pixi.js';
import { hexToNum } from '../../../common/color';
import { defaultLineTextColor } from '../../../platform/textEngine/theme';
import { pathLength, pointAtRatio } from '../route/lineMath';
import type { IPt } from '../route/lineMathTypes';
import type { LineData } from '../../../types';

/**
 * 连线两端标签（多重性，specs/uml-er.md §3.2 / docs/08 §6.1）：
 * 锚点单源 + 惰性常驻 Text 精灵 + 编辑框几何。标签不切线、不镂空——
 * 端点附近线段短，镂空会把线切碎；固定端距 + 法向偏移足够。
 */

export const LINE_END_LABEL_FONT_SIZE = 11;
/** 单行像素行高（Pixi 与 plain 编辑器同源，防编辑瞬间重影） */
export const LINE_END_LABEL_LINE_HEIGHT = 11;
export const END_LABEL_ALONG = 24;
export const END_LABEL_RATIO_CAP = 0.22;
export const END_LABEL_OFFSET = 6;
export const END_LABEL_MAX_CHARS = 64;
export const END_LABEL_EDIT_MIN_WIDTH = 56;
export const END_LABEL_EDIT_MAX_WIDTH = 240;

export type LineEnd = 'start' | 'end';

export type LineEndLabelStyle = Pick<LineData, 'startLabel' | 'endLabel' | 'textColor'>;

const ZERO: IPt = { x: 0, y: 0 };

/**
 * 端点标签锚点（世界坐标，返回精灵中心）：
 * 从起点（end='start'）或终点反向（end='end'）沿有效路径走
 * d = min(24, totalLen * 0.22)，再沿视觉上方左侧法向偏移 boxHeight/2 + 6。
 * 屏幕系 y 向下，路径朝左时翻转——右→左的线标签仍在视觉上方；竖直线段
 * 退化为沿线一侧（与 textAnchorOf 的 above 约定一致）。退化路径端点 + 默认法向。
 */
export function endLabelAnchorOf(pts: readonly IPt[], end: LineEnd, boxHeight: number): IPt {
  const endpoint = pts.length === 0 ? ZERO : end === 'start' ? pts[0]! : pts[pts.length - 1]!;
  const off = Math.max(0, boxHeight) / 2 + END_LABEL_OFFSET;
  if (pts.length < 2) return { x: endpoint.x, y: endpoint.y - off };
  const path = end === 'start' ? pts : [...pts].reverse();
  const total = pathLength(path as IPt[]);
  if (total <= 1e-6) return { x: endpoint.x, y: endpoint.y - off };
  const along = Math.min(END_LABEL_ALONG, total * END_LABEL_RATIO_CAP);
  const { point, dir } = pointAtRatio(path as IPt[], along / total);
  const len = Math.hypot(dir.x, dir.y) || 1;
  const sign = dir.x < 0 ? -1 : 1;
  return {
    x: point.x + (dir.y / len) * off * sign,
    y: point.y - (dir.x / len) * off * sign,
  };
}

/** 单行编辑框（以锚点为中心；宽度按当前文本估算，交给 plain 内核用） */
export function endLabelEditRect(
  pts: readonly IPt[],
  end: LineEnd,
  text: string,
): { x: number; y: number; width: number; height: number } {
  const height = LINE_END_LABEL_LINE_HEIGHT;
  const center = endLabelAnchorOf(pts, end, height);
  const width = Math.min(
    END_LABEL_EDIT_MAX_WIDTH,
    Math.max(END_LABEL_EDIT_MIN_WIDTH, text.length * 8 + 16),
  );
  return { x: center.x - width / 2, y: center.y - height / 2, width, height };
}

export function createLineEndLabelSprite(): Text {
  const node = new Text({
    text: '',
    style: {
      fontFamily: 'sans-serif',
      fontSize: LINE_END_LABEL_FONT_SIZE,
      lineHeight: LINE_END_LABEL_LINE_HEIGHT,
      fill: hexToNum(defaultLineTextColor()),
      align: 'center',
    },
  });
  node.anchor.set(0.5);
  node.visible = false;
  return node;
}

export function applyLineEndLabelStyle(sprite: Text, plain: string, color: string): void {
  if (sprite.text !== plain) sprite.text = plain;
  const fill = hexToNum(color);
  if (sprite.style.fill !== fill) sprite.style.fill = fill;
}

/** 两个惰性常驻标签精灵（无文字不创建；编辑该端时隐藏对应 sprite） */
export class LineEndLabelLayer {
  private readonly sprites: Record<LineEnd, Text | null> = { start: null, end: null };
  private readonly anchorMap: Record<LineEnd, IPt | null> = { start: null, end: null };
  private editing: LineEnd | null = null;

  constructor(private readonly parent: Container) {}

  get editingEnd(): LineEnd | null {
    return this.editing;
  }

  setEditing(end: LineEnd | null): void {
    this.editing = end;
  }

  spriteOf(end: LineEnd): Text | null {
    return this.sprites[end];
  }

  get anchors(): { start: IPt | null; end: IPt | null } {
    return {
      start: this.anchorMap.start ? { ...this.anchorMap.start } : null,
      end: this.anchorMap.end ? { ...this.anchorMap.end } : null,
    };
  }

  render(pts: readonly IPt[], style: LineEndLabelStyle): void {
    this.renderOne('start', pts, style.startLabel, style.textColor);
    this.renderOne('end', pts, style.endLabel, style.textColor);
  }

  dispose(): void {
    this.sprites.start = null;
    this.sprites.end = null;
  }

  private renderOne(
    end: LineEnd,
    pts: readonly IPt[],
    label: string | undefined,
    textColor: string | undefined,
  ): void {
    const plain = (label ?? '').trim();
    if (!plain) {
      const prev = this.sprites[end];
      if (prev) prev.visible = false;
      this.anchorMap[end] = null;
      return;
    }
    const sprite = this.ensureSprite(end);
    applyLineEndLabelStyle(sprite, plain, textColor ?? defaultLineTextColor());
    sprite.visible = this.editing !== end;
    // 锚点用固定像素行高（与编辑器 lineHeightPx 同源）；不读 Text 实测高，
    // 避免 jsdom/canvas 测量差异导致编辑框与画布标签错位
    const center = endLabelAnchorOf(pts, end, LINE_END_LABEL_LINE_HEIGHT);
    sprite.position.set(center.x, center.y);
    this.anchorMap[end] = center;
  }

  private ensureSprite(end: LineEnd): Text {
    let sprite = this.sprites[end];
    if (!sprite) {
      sprite = createLineEndLabelSprite();
      this.parent.addChild(sprite);
      this.sprites[end] = sprite;
    }
    return sprite;
  }
}
