import { describe, expect, it } from 'vitest';
import { computeMultiResize } from '../../../platform/rectEditor/multiResizeMath';

const group = { x: 100, y: 100, width: 200, height: 100 };
const members = [
  { id: 'a', start: { x: 100, y: 100, width: 40, height: 40 } },
  { id: 'b', start: { x: 260, y: 160, width: 40, height: 40 } },
];

describe('多选联合等比缩放数学', () => {
  it('se 角锚 nw：统一 k 保持宽高比与相对位移', () => {
    const out = computeMultiResize(group, members, 'se', { x: 400, y: 250 });
    expect(out.scale).toBeCloseTo(1.5, 5);
    expect(out.groupRect).toEqual({ x: 100, y: 100, width: 300, height: 150 });
    expect(out.members[1]!.next.x).toBeCloseTo(340, 5);
    expect(out.members[1]!.next.width).toBeCloseTo(60, 5);
  });

  it('nw 角锚 se：左上角移动，成员按同一 k', () => {
    const out = computeMultiResize(group, members, 'nw', { x: 150, y: 125 });
    expect(out.scale).toBeCloseTo(0.75, 5);
    expect(out.groupRect.x).toBeCloseTo(150, 5);
    expect(out.groupRect.width).toBeCloseTo(150, 5);
  });

  it('最小成员尺寸钳制防翻转/退化', () => {
    const out = computeMultiResize(group, members, 'se', { x: 100, y: 100 }, 20);
    expect(out.scale).toBeGreaterThanOrEqual(0.5);
    for (const m of out.members) {
      expect(m.next.width).toBeGreaterThanOrEqual(20);
      expect(m.next.height).toBeGreaterThanOrEqual(20);
    }
  });
});
