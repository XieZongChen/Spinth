import type { Graphics } from 'pixi.js';
import type { IRect } from './geometry';

/** 手工虚线（pixi v8 Graphics 无原生 dash）：8 实 + 8 空是既有视觉规格 */
export const DASH_LENGTH = 8;

export interface IDashOptions {
  /** 最少切分段数（symbol 占位框用 2） */
  minDivisions?: number;
  /** 段数取整方式；symbol 用 round，frame/shape 用 floor */
  round?: boolean;
}

/** 沿一条直线画虚线段；调用方负责预先 setStrokeStyle */
export function drawDashedLine(
  g: Graphics,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  dash = DASH_LENGTH,
  opts: IDashOptions = {},
): void {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len <= 0) return;
  const raw = len / dash;
  const n = Math.max(opts.minDivisions ?? 1, opts.round ? Math.round(raw) : Math.floor(raw));
  for (let i = 0; i < n; i += 2) {
    const t1 = i / n;
    const t2 = Math.min((i + 1) / n, 1);
    g.moveTo(x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1);
    g.lineTo(x1 + (x2 - x1) * t2, y1 + (y2 - y1) * t2);
    g.stroke();
  }
}

/** 沿矩形四边画虚线；调用方负责预先 setStrokeStyle */
export function drawDashedRect(
  g: Graphics,
  rect: IRect,
  dash = DASH_LENGTH,
  opts: IDashOptions = {},
): void {
  const { x, y, width: w, height: h } = rect;
  drawDashedLine(g, x, y, x + w, y, dash, opts);
  drawDashedLine(g, x + w, y, x + w, y + h, dash, opts);
  drawDashedLine(g, x + w, y + h, x, y + h, dash, opts);
  drawDashedLine(g, x, y + h, x, y, dash, opts);
}
