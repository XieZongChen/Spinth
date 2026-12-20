import { describe, expect, it } from 'vitest';
import { computeGhostGeometry } from '../components/toolbar/toolGhostMath';

describe('computeGhostGeometry（1:1 幽灵）', () => {
  it('五类 1x 尺寸与居中偏移', () => {
    expect(computeGhostGeometry('sticky', 1)).toEqual({
      kind: 'outline',
      width: 180,
      height: 180,
      offsetX: -90,
      offsetY: -90,
    });
    expect(computeGhostGeometry('shape', 1)).toEqual({
      kind: 'outline',
      width: 140,
      height: 72,
      offsetX: -70,
      offsetY: -36,
    });
    expect(computeGhostGeometry('frame', 1)).toMatchObject({ width: 320, height: 220 });
    expect(computeGhostGeometry('mind', 1)).toMatchObject({ width: 140, height: 44 });
    expect(computeGhostGeometry('org', 1)).toMatchObject({ width: 140, height: 52 });
  });

  it('2x / 0.5x 等比缩放，偏移始终减半宽高', () => {
    const twice = computeGhostGeometry('shape', 2);
    expect(twice).toMatchObject({ width: 280, height: 144, offsetX: -140, offsetY: -72 });
    const half = computeGhostGeometry('shape', 0.5);
    expect(half).toMatchObject({ width: 70, height: 36, offsetX: -35, offsetY: -18 });
  });

  it('0.05x 短边抬到 28；8x 长边压到 480，比例不变', () => {
    const tiny = computeGhostGeometry('shape', 0.05);
    expect(tiny.height).toBeCloseTo(28, 6);
    expect(tiny.width).toBeCloseTo((140 / 72) * 28, 6);
    expect(tiny.width! / tiny.height!).toBeCloseTo(140 / 72, 6);

    const huge = computeGhostGeometry('shape', 8);
    expect(huge.width).toBeCloseTo(480, 6);
    expect(huge.height).toBeCloseTo((72 / 140) * 480, 6);
  });

  it('badge 工具固定 32×32 + (14,14)；未知模式同 badge', () => {
    expect(computeGhostGeometry('text', 8)).toEqual({
      kind: 'badge',
      width: 32,
      height: 32,
      offsetX: 14,
      offsetY: 14,
    });
    expect(computeGhostGeometry('unknown', 1).kind).toBe('badge');
  });
});
