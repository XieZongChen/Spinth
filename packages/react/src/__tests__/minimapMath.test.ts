import { describe, expect, it } from 'vitest';
import {
  computeMinimapTransform,
  minimapToWorld,
  viewportMinimapRect,
  worldToMinimap,
} from '../components/minimap/minimapMath';

const items = [
  { x: 0, y: 0, width: 100, height: 50, color: '#fff' },
  { x: 200, y: 100, width: 100, height: 50, color: '#000' },
];
const viewport = { x: 20, y: 10, width: 100, height: 80 };

describe('minimapMath', () => {
  it('items ∪ viewport 等比投影 + 世界/画布往返', () => {
    const t = computeMinimapTransform(items, viewport, 176, 112);
    expect(t.scale).toBeGreaterThan(0);
    expect(t.scale).toBeLessThanOrEqual(176 / 300);
    const p = worldToMinimap(200, 120, t);
    const w = minimapToWorld(p.x, p.y, t);
    expect(w.x).toBeCloseTo(200, 6);
    expect(w.y).toBeCloseTo(120, 6);
  });

  it('viewport 矩形按同一变换映射', () => {
    const t = computeMinimapTransform([], viewport, 176, 112);
    const r = viewportMinimapRect(viewport, t);
    expect(r.width).toBeCloseTo(viewport.width * t.scale, 6);
    expect(r.height).toBeCloseTo(viewport.height * t.scale, 6);
  });
});
