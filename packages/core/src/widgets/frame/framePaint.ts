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
  style: 'solid' | 'dashed' | 'none' | undefined,
  width: number,
  color: number,
  radius: number,
): void {
  if (style === 'none') return;
  // 缺省与 FrameSchema 默认值一致 = solid（旧文档/调试 add 缺键不走虚线）
  if (style !== 'dashed') {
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
  const r = Math.min(radius, w / 2, h / 2);
  // 仅外侧两角圆角；贴分隔线的内侧两角保持直角，避免弧形缺口
  if (side === 'top') {
    if (band >= h) {
      g.roundRect(0, 0, w, band, r).fill({ color: 0x0f172a, alpha: 0.025 });
      return;
    }
    g.moveTo(0, band)
      .lineTo(0, r)
      .quadraticCurveTo(0, 0, r, 0)
      .lineTo(w - r, 0)
      .quadraticCurveTo(w, 0, w, r)
      .lineTo(w, band)
      .closePath()
      .fill({ color: 0x0f172a, alpha: 0.025 });
    return;
  }
  if (band >= w) {
    g.roundRect(0, 0, band, h, r).fill({ color: 0x0f172a, alpha: 0.025 });
    return;
  }
  g.moveTo(band, 0)
    .lineTo(r, 0)
    .quadraticCurveTo(0, 0, 0, r)
    .lineTo(0, h - r)
    .quadraticCurveTo(0, h, r, h)
    .lineTo(band, h)
    .closePath()
    .fill({ color: 0x0f172a, alpha: 0.025 });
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
  const total = side === 'top' ? h : w;
  const d = Math.min(band, total - band);
  const inset = d < r ? r - Math.sqrt(Math.max(0, r * r - (r - d) * (r - d))) : 0;
  g.setStrokeStyle({ width: 1, color, alpha: 0.65 });
  if (side === 'top')
    g.moveTo(inset, band)
      .lineTo(w - inset, band)
      .stroke();
  else
    g.moveTo(band, inset)
      .lineTo(band, h - inset)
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
