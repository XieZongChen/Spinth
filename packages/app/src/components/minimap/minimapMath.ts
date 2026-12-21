import type { IMinimapItem } from '@spinth/core';

export interface IWorldRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface IMinimapTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
}

/** 世界包围盒 = items ∪ viewport（无元素时以 viewport 为界）+ padding，等比塞进画布。 */
export function computeMinimapTransform(
  items: readonly IMinimapItem[],
  viewport: IWorldRect,
  width: number,
  height: number,
  padding = 6,
): IMinimapTransform {
  let minX = viewport.x;
  let minY = viewport.y;
  let maxX = viewport.x + viewport.width;
  let maxY = viewport.y + viewport.height;
  for (const it of items) {
    minX = Math.min(minX, it.x);
    minY = Math.min(minY, it.y);
    maxX = Math.max(maxX, it.x + it.width);
    maxY = Math.max(maxY, it.y + it.height);
  }
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  const scale = Math.min((width - padding * 2) / w, (height - padding * 2) / h);
  return {
    scale,
    offsetX: (width - w * scale) / 2 - minX * scale,
    offsetY: (height - h * scale) / 2 - minY * scale,
  };
}

export function worldToMinimap(
  x: number,
  y: number,
  t: IMinimapTransform,
): { x: number; y: number } {
  return { x: t.offsetX + x * t.scale, y: t.offsetY + y * t.scale };
}

export function minimapToWorld(
  x: number,
  y: number,
  t: IMinimapTransform,
): { x: number; y: number } {
  return { x: (x - t.offsetX) / t.scale, y: (y - t.offsetY) / t.scale };
}

/** 当前视口在 minimap 中的矩形（给 2D canvas 画高亮框）。 */
export function viewportMinimapRect(
  viewport: IWorldRect,
  t: IMinimapTransform,
): { x: number; y: number; width: number; height: number } {
  const p = worldToMinimap(viewport.x, viewport.y, t);
  return { x: p.x, y: p.y, width: viewport.width * t.scale, height: viewport.height * t.scale };
}
