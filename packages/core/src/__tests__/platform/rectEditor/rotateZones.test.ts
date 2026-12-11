import { describe, expect, it } from 'vitest';
import {
  formatAngle,
  ROTATE_ZONE_OFFSET,
  rotateZoneCenters,
} from '../../../platform/rectEditor/rotateZones';

describe('四角外侧旋转热区', () => {
  it('θ=0 四角中心沿对角线外斜 16；θ=90 随角旋转', () => {
    const r = { x: 100, y: 100, width: 80, height: 40 };
    const z = rotateZoneCenters(r, 0, 1);
    const corners = [
      [z.nw, { x: 100, y: 100 }],
      [z.ne, { x: 180, y: 100 }],
      [z.se, { x: 180, y: 140 }],
      [z.sw, { x: 100, y: 140 }],
    ] as const;
    for (const [p, c] of corners) {
      expect(Math.hypot(p.x - c.x, p.y - c.y)).toBeCloseTo(ROTATE_ZONE_OFFSET, 5);
    }
    const rot = rotateZoneCenters(r, Math.PI / 2, 1);
    expect(rot.nw.x).toBeGreaterThan(100);
    expect(rot.nw.y).toBeLessThan(100);
  });

  it('角度格式化归一到 -180..180', () => {
    expect(formatAngle(0)).toBe('0°');
    expect(formatAngle(Math.PI / 2)).toBe('90°');
    expect(formatAngle(-Math.PI / 4)).toBe('-45°');
    expect(formatAngle(Math.PI * 2)).toBe('0°');
  });
});
