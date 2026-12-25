import { describe, expect, it } from 'vitest';
import {
  LOCAL_ARC_STEP_RING2,
  LOCAL_ARC_STEP_RING3,
  RADIAL_RADII,
  RADIAL_VIEWPORT_PAD,
  buildSectorPath,
  cartesianToClockDeg,
  clampRadialCenter,
  hitTestRadialPoint,
  isAngleInSector,
  layoutRingSectors,
  normalizeDeg,
  polarToCartesian,
} from '../components/radialMenu/radialMenuMath';

describe('同心圆轮盘几何与极坐标命中', () => {
  it('钟表角度与笛卡尔坐标双向一致（0° = 12 点顺时针）', () => {
    expect(cartesianToClockDeg(0, -50)).toBeCloseTo(0, 5);
    expect(cartesianToClockDeg(50, 0)).toBeCloseTo(90, 5);
    expect(cartesianToClockDeg(0, 50)).toBeCloseTo(180, 5);
    expect(cartesianToClockDeg(-50, 0)).toBeCloseTo(270, 5);

    const north = polarToCartesian(100, 0);
    expect(north.x).toBeCloseTo(0, 5);
    expect(north.y).toBeCloseTo(-100, 5);

    const east = polarToCartesian(100, 90);
    expect(east.x).toBeCloseTo(100, 5);
    expect(east.y).toBeCloseTo(0, 5);
  });

  it('跨 0°/360° 扇区角度判定无断缝', () => {
    expect(normalizeDeg(-22.5)).toBe(337.5);
    expect(isAngleInSector(0, -22.5, 22.5)).toBe(true);
    expect(isAngleInSector(350, -22.5, 22.5)).toBe(true);
    expect(isAngleInSector(22.4, -22.5, 22.5)).toBe(true);
    expect(isAngleInSector(22.5, -22.5, 22.5)).toBe(false);
    expect(isAngleInSector(337.4, -22.5, 22.5)).toBe(false);
  });

  it('圆心夹取按 3 圈最大外径一次性锁定并兼容 720×450 视口', () => {
    // 常规视口角落夹取
    const topLeft = clampRadialCenter(10, 10, 1440, 900);
    expect(topLeft.x).toBe(RADIAL_VIEWPORT_PAD.x);
    expect(topLeft.y).toBe(RADIAL_VIEWPORT_PAD.top);
    expect(topLeft.captionPlacement).toBe('bottom');

    const bottomRight = clampRadialCenter(1430, 890, 1440, 900);
    expect(bottomRight.x).toBe(1440 - RADIAL_VIEWPORT_PAD.x);
    expect(bottomRight.y).toBe(900 - RADIAL_VIEWPORT_PAD.bottom);
    expect(bottomRight.captionPlacement).toBe('bottom');

    // 720×450（桌面 200% 缩放）下 3 圈外径 320px 仍可完整容纳
    const zoomed = clampRadialCenter(50, 440, 720, 450);
    expect(zoomed.x).toBeGreaterThanOrEqual(RADIAL_RADII.ring3Outer);
    expect(zoomed.x).toBeLessThanOrEqual(720 - RADIAL_RADII.ring3Outer);
    expect(zoomed.y).toBeGreaterThanOrEqual(RADIAL_RADII.ring3Outer);
    expect(zoomed.y).toBeLessThanOrEqual(450 - RADIAL_RADII.ring3Outer);

    // 极窄视口居中回退，不出现 NaN 或反转区间
    const tiny = clampRadialCenter(20, 20, 300, 300);
    expect(tiny.x).toBe(150);
    expect(tiny.y).toBe(150);
  });

  it('<= 6 项启用局部扇弧居中对齐；>= 7 项铺满 360° 且第 0 项居中对齐中心角', () => {
    const local = layoutRingSectors(['a', 'b', 'c'], {
      innerRadius: RADIAL_RADII.ring2Inner,
      outerRadius: RADIAL_RADII.ring2Outer,
      centerDeg: 90,
      localStepDeg: LOCAL_ARC_STEP_RING2,
    });
    expect(local).toHaveLength(3);
    expect(local[0]!.startDeg).toBeCloseTo(90 - (3 * LOCAL_ARC_STEP_RING2) / 2, 5);
    expect(local[1]!.midDeg).toBeCloseTo(90, 5);
    expect(local[2]!.endDeg).toBeCloseTo(90 + (3 * LOCAL_ARC_STEP_RING2) / 2, 5);

    const full = layoutRingSectors(['i0', 'i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7', 'i8', 'i9'], {
      innerRadius: RADIAL_RADII.ring2Inner,
      outerRadius: RADIAL_RADII.ring2Outer,
      centerDeg: 45,
      localStepDeg: LOCAL_ARC_STEP_RING2,
      alignNearest: true,
    });
    expect(full).toHaveLength(10);
    const first = full.find((s) => s.item === 'i0');
    expect(first?.midDeg).toBeCloseTo(45, 5);
    // 10 个元素覆盖所有唯一 itemIndex
    expect(new Set(full.map((s) => s.itemIndex)).size).toBe(10);
  });

  it('极坐标命中正确区分中心死区、1/2/3 圈、局部扇弧空白与圈外', () => {
    const ring1 = layoutRingSectors(['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'], {
      innerRadius: RADIAL_RADII.ring1Inner,
      outerRadius: RADIAL_RADII.ring1Outer,
      centerDeg: 0,
    });
    const ring2 = layoutRingSectors(['s0', 's1', 's2'], {
      innerRadius: RADIAL_RADII.ring2Inner,
      outerRadius: RADIAL_RADII.ring2Outer,
      centerDeg: 90,
      localStepDeg: LOCAL_ARC_STEP_RING2,
    });
    const ring3 = layoutRingSectors(['e0', 'e1', 'e2', 'e3'], {
      innerRadius: RADIAL_RADII.ring3Inner,
      outerRadius: RADIAL_RADII.ring3Outer,
      centerDeg: 90,
      localStepDeg: LOCAL_ARC_STEP_RING3,
    });

    expect(hitTestRadialPoint(0, 0, { ring1, ring2, ring3 }).ring).toBe('center');
    expect(hitTestRadialPoint(10, 10, { ring1, ring2, ring3 }).ring).toBe('center');

    // 第 1 圈 12 点钟方向命中 c0
    const hitR1 = hitTestRadialPoint(0, -50, { ring1, ring2, ring3 });
    expect(hitR1.ring).toBe('ring1');
    expect(ring1[hitR1.sectorIndex]?.item).toBe('c0');

    // 第 2 圈 3 点钟方向命中局部扇弧中项 s1
    const hitR2 = hitTestRadialPoint(95, 0, { ring1, ring2, ring3 });
    expect(hitR2.ring).toBe('ring2');
    expect(ring2[hitR2.sectorIndex]?.item).toBe('s1');

    // 第 2 圈 9 点钟方向（局部扇弧空白侧）sectorIndex 为 -1
    const missR2 = hitTestRadialPoint(-95, 0, { ring1, ring2, ring3 });
    expect(missR2.ring).toBe('ring2');
    expect(missR2.sectorIndex).toBe(-1);

    // 第 3 圈 3 点钟方向命中
    const hitR3 = hitTestRadialPoint(140, 0, { ring1, ring2, ring3 });
    expect(hitR3.ring).toBe('ring3');
    expect(hitR3.sectorIndex).toBeGreaterThanOrEqual(0);

    // 无第 3 圈时，半径 140 归入 outside
    expect(hitTestRadialPoint(140, 0, { ring1, ring2, ring3: [] }).ring).toBe('outside');
    // 超过第 3 圈外径归入 outside
    expect(hitTestRadialPoint(180, 0, { ring1, ring2, ring3 }).ring).toBe('outside');
  });

  it('buildSectorPath 输出合法闭合 SVG 路径指令', () => {
    const d = buildSectorPath(28, 70, -22.5, 22.5);
    expect(d).toMatch(/^M .+ A 70\.00 70\.00 0 0 1 .+ L .+ A 28\.00 28\.00 0 0 0 .+ Z$/);
  });
});
