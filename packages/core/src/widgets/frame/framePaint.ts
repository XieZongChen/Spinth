import type { Graphics } from 'pixi.js';
import { FRAME_HEADER_LEFT, FRAME_HEADER_TOP } from './frameGeometry';

/** 与 SHAPE 同源的手工虚线规格：8px 实 + 8px 空 */
const DASH = 8;

export function drawFrameBody(
  g: Graphics,
  w: number,
  h: number,
  radius: number,
  color: number,
): void {
  g.roundRect(0, 0, w, h, radius).fill({ color });
}

export function drawFrameBorder(
  g: Graphics,
  w: number,
  h: number,
  style: 'solid' | 'dashed' | 'none',
  width: number,
  color: number,
  radius: number,
): void {
  if (style === 'none') return;
  if (style === 'solid') {
    g.roundRect(0, 0, w, h, radius).stroke({ width, color });
    return;
  }
  g.setStrokeStyle({ width, color, cap: 'round' });
  const r = Math.min(radius, w / 2, h / 2);
  dashedLine(g, r, 0, w - r, 0);
  dashedLine(g, w, r, w, h - r);
  dashedLine(g, w - r, h, r, h);
  dashedLine(g, 0, h - r, 0, r);
}

/** 标题带极淡微底（仅非泳道容器且实体填充时调用） */
export function drawFrameHeaderTint(
  g: Graphics,
  side: 'top' | 'left',
  w: number,
  h: number,
  radius: number,
): void {
  const band = side === 'top' ? Math.min(FRAME_HEADER_TOP, h) : Math.min(FRAME_HEADER_LEFT, w);
  if (band <= 0) return;
  const r = Math.min(radius, band / 2);
  if (side === 'top') g.roundRect(0, 0, w, band, r).fill({ color: 0x0f172a, alpha: 0.025 });
  else g.roundRect(0, 0, band, h, r).fill({ color: 0x0f172a, alpha: 0.025 });
}

/** 标题带分隔线：圆角容器从直边起止，避免压过弧角 */
export function drawFrameSeparator(
  g: Graphics,
  side: 'top' | 'left',
  w: number,
  h: number,
  color: number,
  radius: number,
): void {
  const band = side === 'top' ? Math.min(FRAME_HEADER_TOP, h) : Math.min(FRAME_HEADER_LEFT, w);
  if (band <= 0 || (side === 'top' ? h - band < 1 : w - band < 1)) return;
  const r = Math.min(radius, w / 2, h / 2);
  g.setStrokeStyle({ width: 1, color, alpha: 0.65 });
  if (side === 'top')
    g.moveTo(r, band)
      .lineTo(w - r, band)
      .stroke();
  else
    g.moveTo(band, r)
      .lineTo(band, h - r)
      .stroke();
}

function dashedLine(g: Graphics, x1: number, y1: number, x2: number, y2: number): void {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len <= 0) return;
  const n = Math.max(1, Math.floor(len / DASH));
  for (let i = 0; i < n; i += 2) {
    const t1 = i / n;
    const t2 = Math.min((i + 1) / n, 1);
    g.moveTo(x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1);
    g.lineTo(x1 + (x2 - x1) * t2, y1 + (y2 - y1) * t2);
    g.stroke();
  }
}
