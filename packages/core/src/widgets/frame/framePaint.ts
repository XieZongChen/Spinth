import type { Graphics } from 'pixi.js';
import { DASH_LENGTH, drawDashedLine } from '../../common/dashedStroke';
import type { IFrameLaneLayout } from './frameGeometry';
import {
  FRAME_HEADER_ACCENT_H,
  FRAME_HEADER_ACCENT_W,
  FRAME_HEADER_LEFT,
  FRAME_HEADER_TOP,
  FRAME_PAD_X,
  FRAME_TITLE_MIN_SIZE,
} from './frameGeometry';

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
  // 缺省与 FrameSchema 默认值一致 = solid（字段缺省 / 调试 add 缺键不走虚线）
  if (style !== 'dashed') {
    g.roundRect(0, 0, w, h, radius).stroke({ width, color });
    return;
  }
  g.setStrokeStyle({ width, color, cap: 'round' });
  const r = Math.min(radius, w / 2, h / 2);
  drawDashedLine(g, r, 0, w - r, 0, DASH_LENGTH);
  drawDashedLine(g, w, r, w, h - r, DASH_LENGTH);
  drawDashedLine(g, w - r, h, r, h, DASH_LENGTH);
  drawDashedLine(g, 0, h - r, 0, r, DASH_LENGTH);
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
      g.roundRect(0, 0, w, band, r).fill({ color: 0x0f172a, alpha: 0.045 });
      return;
    }
    g.moveTo(0, band)
      .lineTo(0, r)
      .quadraticCurveTo(0, 0, r, 0)
      .lineTo(w - r, 0)
      .quadraticCurveTo(w, 0, w, r)
      .lineTo(w, band)
      .closePath()
      .fill({ color: 0x0f172a, alpha: 0.045 });
    return;
  }
  if (band >= w) {
    g.roundRect(0, 0, band, h, r).fill({ color: 0x0f172a, alpha: 0.045 });
    return;
  }
  g.moveTo(band, 0)
    .lineTo(r, 0)
    .quadraticCurveTo(0, 0, 0, r)
    .lineTo(0, h - r)
    .quadraticCurveTo(0, h, r, h)
    .lineTo(band, h)
    .closePath()
    .fill({ color: 0x0f172a, alpha: 0.045 });
}

/** 标题带左侧克制归属竖条（仅非多泳道容器，一眼区隔分组域与普通卡片） */
export function drawFrameHeaderAccent(
  g: Graphics,
  side: 'top' | 'left',
  w: number,
  h: number,
  color: number,
): void {
  if (w < FRAME_TITLE_MIN_SIZE || h < FRAME_TITLE_MIN_SIZE) return;
  const bandH = side === 'top' ? Math.min(FRAME_HEADER_TOP, h) : h;
  const pillH = Math.min(FRAME_HEADER_ACCENT_H, bandH - 6);
  if (pillH <= 0) return;
  const y = (bandH - pillH) / 2;
  g.roundRect(FRAME_PAD_X, y, FRAME_HEADER_ACCENT_W, pillH, FRAME_HEADER_ACCENT_W / 2).fill({
    color,
    alpha: 0.85,
  });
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
  g.setStrokeStyle({ width: 1, color, alpha: 0.45 });
  if (side === 'top')
    g.moveTo(inset, band)
      .lineTo(w - inset, band)
      .stroke();
  else
    g.moveTo(band, inset)
      .lineTo(band, h - inset)
      .stroke();
}

/**
 * 多泳道分隔线（docs/04-widgets-and-diagrams/bpmn.md）：
 * - left（行泳道）：池列右边线 + 泳道列右边线（全高），各道间水平线从泳道列起贯通到右缘；
 * - top（列泳道）：池带底线（y=28）与泳道带底线（y=56）横贯全宽，各道间竖直分隔线
 *   自 y=28 贯通到底（表头格与内容区共用同一条线）。
 * 全部不出容器边界。
 */
export function drawFrameLaneSeparators(
  g: Graphics,
  layout: IFrameLaneLayout,
  w: number,
  h: number,
  color: number,
): void {
  g.setStrokeStyle({ width: 1, color });
  if (layout.side === 'left') {
    const a = Math.min(layout.laneHeaderX, w);
    const b = Math.min(layout.laneHeaderX + layout.laneHeaderWidth, w);
    for (const x of a === b ? [a] : [a, b]) {
      if (x > 0 && x < w) g.moveTo(x, 0).lineTo(x, h).stroke();
    }
    if (a >= w) return;
    for (const y of layout.dividerYs) {
      if (y <= 0 || y >= h) continue;
      g.moveTo(a, y).lineTo(w, y).stroke();
    }
    return;
  }
  const topBand = layout.poolHeaderRect.height;
  const bandBottom = layout.laneHeaderBandRect.y + layout.laneHeaderBandRect.height;
  for (const y of topBand === bandBottom ? [topBand] : [topBand, bandBottom]) {
    if (y <= 0 || y >= h) continue;
    g.moveTo(0, y).lineTo(w, y).stroke();
  }
  for (const x of layout.dividerXs) {
    if (x <= 0 || x >= w) continue;
    g.moveTo(x, topBand).lineTo(x, h).stroke();
  }
}

/** 锁定容器标题栏常驻小锁图标（位于标题带内，未选中也可见；点标题栏即可选中解锁） */
export function drawFrameLockIcon(
  g: Graphics,
  side: 'top' | 'left',
  w: number,
  h: number,
  color: number,
): void {
  if (w < FRAME_TITLE_MIN_SIZE || h < FRAME_TITLE_MIN_SIZE) return;
  const iconW = 9;
  const bodyH = 6.5;
  const shackleH = 3.5;
  const totalH = bodyH + shackleH;
  const x = side === 'top' ? w - FRAME_PAD_X - iconW : (Math.min(FRAME_HEADER_LEFT, w) - iconW) / 2;
  const y =
    side === 'top'
      ? (Math.min(FRAME_HEADER_TOP, h) - totalH) / 2 + shackleH
      : FRAME_PAD_X + shackleH;
  g.roundRect(x, y, iconW, bodyH, 1.5).fill({ color, alpha: 0.65 });
  g.moveTo(x + iconW * 0.22, y)
    .lineTo(x + iconW * 0.22, y - shackleH * 0.55)
    .arc(x + iconW * 0.5, y - shackleH * 0.55, iconW * 0.28, Math.PI, 0, false)
    .lineTo(x + iconW * 0.78, y)
    .stroke({ width: 1.35, color, alpha: 0.65 });
}
