import type { Graphics } from 'pixi.js';
import type { LineData } from '../../../types';
import { hexToNum } from '../../../common/color';
import { ELBOW_RADIUS, segmentDirection } from './lineGeometry';
import { slicePathByDash } from './linePath';
import type { IPt } from './lineMathTypes';

/** 线身描边（自 lineVm 原样搬出，docs/03-render-and-interaction/connectors-and-routing.md）：直/ELBOWED 圆角/CURVE
 *  都走同一条 `piece` 折线；虚线在描边前切分，相位跨拐点连续。 */

/** 虚线周期（视觉规格：与 shape dashed 同节奏） */
const DASH_PATTERN = [8, 6] as const;

export type ILineStrokeStyle = Pick<LineData, 'lineType' | 'dashed' | 'strokeWidth' | 'color'>;

export function strokeLinePath(g: Graphics, piece: IPt[], style: ILineStrokeStyle): void {
  const segments = style.dashed
    ? slicePathByDash(piece, DASH_PATTERN[0], DASH_PATTERN[1])
    : [piece];
  for (const seg of segments) {
    if (style.lineType === 'ELBOWED') {
      strokeRounded(g, seg, style);
    } else if (style.lineType === 'CURVE' && seg.length > 2) {
      // 曲线：piece = flattenCurve 采样折线，逐点连线（弦高误差
      // <0.3% 视觉平滑；虚线切分同管线——slicePathByDash 天然可用）
      g.moveTo(seg[0]!.x, seg[0]!.y);
      for (let i = 1; i < seg.length; i++) {
        g.lineTo(seg[i]!.x, seg[i]!.y);
      }
      g.stroke({
        width: style.strokeWidth,
        color: hexToNum(style.color),
        cap: 'round',
        join: 'round',
      });
    } else {
      g.moveTo(seg[0]!.x, seg[0]!.y)
        .lineTo(seg[seg.length - 1]!.x, seg[seg.length - 1]!.y)
        .stroke({ width: style.strokeWidth, color: hexToNum(style.color), cap: 'round' });
    }
  }
}

/** ELBOWED：逐拐点 R8 二次贝塞尔圆角（首尾端点精确，箭头贴齐） */
function strokeRounded(g: Graphics, seg: IPt[], style: ILineStrokeStyle): void {
  const color = hexToNum(style.color);
  if (seg.length === 2) {
    g.moveTo(seg[0]!.x, seg[0]!.y)
      .lineTo(seg[1]!.x, seg[1]!.y)
      .stroke({ width: style.strokeWidth, color, cap: 'round' });
    return;
  }
  g.moveTo(seg[0]!.x, seg[0]!.y);
  for (let i = 1; i + 1 < seg.length; i++) {
    const prev = seg[i - 1]!;
    const c = seg[i]!;
    const next = seg[i + 1]!;
    const inDir = segmentDirection(prev, c);
    const outDir = segmentDirection(c, next);
    const prevLen = Math.hypot(c.x - prev.x, c.y - prev.y);
    const nextLen = Math.hypot(next.x - c.x, next.y - c.y);
    const rIn = Math.min(ELBOW_RADIUS, prevLen / 2);
    const rOut = Math.min(ELBOW_RADIUS, nextLen / 2);
    const before = { x: c.x - inDir.x * rIn, y: c.y - inDir.y * rIn };
    const after = { x: c.x + outDir.x * rOut, y: c.y + outDir.y * rOut };
    g.lineTo(before.x, before.y);
    g.quadraticCurveTo(c.x, c.y, after.x, after.y);
  }
  const last = seg[seg.length - 1]!;
  g.lineTo(last.x, last.y);
  g.stroke({ width: style.strokeWidth, color, cap: 'round', join: 'round' });
}
