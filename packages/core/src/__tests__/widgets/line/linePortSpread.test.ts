import { describe, expect, it } from 'vitest';
import type { IHostGeom } from '../../../common/geometry';
import type { ILineAnchorData } from '../../../widgets/line/draw/lineQuickAdd';
import { computeEdgePortSlots } from '../../../widgets/line/anchor/linePortSpread';

function line(id: string, patch: Partial<ILineAnchorData>): ILineAnchorData & { id: string } {
  return {
    id,
    startNodeId: null,
    endNodeId: null,
    startJoin: null,
    endJoin: null,
    points: [
      [0, 0],
      [100, 0],
    ],
    lineType: 'ELBOWED',
    pinned: false,
    ...patch,
  };
}

const box = (x: number, y: number, width = 140, height = 72): IHostGeom => ({
  rect: { x, y, width, height },
  rotation: 0,
});

describe('computeEdgePortSlots 同边多连线自动分散', () => {
  it('单线不产生槽位覆盖（默认 0.5 居中）', () => {
    const geoms = new Map([
      ['a', box(0, 100)],
      ['b', box(300, 100)],
    ]);
    const slots = computeEdgePortSlots(
      [line('l1', { startNodeId: 'a', startJoin: 'right', endNodeId: 'b', endJoin: 'left' })],
      (id) => geoms.get(id) ?? null,
    );
    expect(slots.startPort.size).toBe(0);
    expect(slots.endPort.size).toBe(0);
  });

  it('同边 2 条线按对端正交坐标升序分配，消除交叉（上方对端得较小 t）', () => {
    const geoms = new Map([
      ['src', box(0, 100)],
      ['low', box(300, 240)],
      ['high', box(300, 20)],
    ]);
    // 故意把连向下方的 l1 排在前面，验证排序按对端 Y 而非输入序
    const slots = computeEdgePortSlots(
      [
        line('l1', { startNodeId: 'src', startJoin: 'right', endNodeId: 'low', endJoin: 'left' }),
        line('l2', { startNodeId: 'src', startJoin: 'right', endNodeId: 'high', endJoin: 'left' }),
      ],
      (id) => geoms.get(id) ?? null,
    );
    expect(slots.startPort.get('l2')).toBeCloseTo(1 / 3, 3);
    expect(slots.startPort.get('l1')).toBeCloseTo(2 / 3, 3);
    expect(slots.endPort.size).toBe(0);
  });

  it('同边 3 条入边均匀分布为 0.25 / 0.5 / 0.75，防叠箭头', () => {
    const geoms = new Map([
      ['a', box(0, 0)],
      ['b', box(0, 120)],
      ['c', box(0, 240)],
      ['dst', box(320, 120, 140, 120)],
    ]);
    const slots = computeEdgePortSlots(
      [
        line('l3', { startNodeId: 'c', startJoin: 'right', endNodeId: 'dst', endJoin: 'left' }),
        line('l1', { startNodeId: 'a', startJoin: 'right', endNodeId: 'dst', endJoin: 'left' }),
        line('l2', { startNodeId: 'b', startJoin: 'right', endNodeId: 'dst', endJoin: 'left' }),
      ],
      (id) => geoms.get(id) ?? null,
    );
    expect(slots.endPort.get('l1')).toBe(0.25);
    expect(slots.endPort.get('l2')).toBe(0.5);
    expect(slots.endPort.get('l3')).toBe(0.75);
  });

  it('显式 port / 自环 / 轴宿主 / 短边（<48px）全部豁免', () => {
    const geoms = new Map([
      ['a', box(0, 0, 140, 80)],
      ['b', box(300, 0, 140, 80)],
      ['tiny', box(300, 200, 40, 40)],
      ['life', box(500, 0, 120, 380)],
    ]);
    const slots = computeEdgePortSlots(
      [
        // 显式 startPort 不参与自动分散 → 同边仅剩 1 条自动线，也不分散
        line('p1', {
          startNodeId: 'a',
          startJoin: 'right',
          startPort: 0.2,
          endNodeId: 'b',
          endJoin: 'left',
        }),
        line('p2', { startNodeId: 'a', startJoin: 'right', endNodeId: 'b', endJoin: 'left' }),
        // 自环豁免
        line('loop1', { startNodeId: 'a', startJoin: 'top', endNodeId: 'a', endJoin: 'top' }),
        line('loop2', { startNodeId: 'a', startJoin: 'top', endNodeId: 'a', endJoin: 'top' }),
        // 短边（40 < 48）豁免
        line('t1', { startNodeId: 'a', startJoin: 'bottom', endNodeId: 'tiny', endJoin: 'left' }),
        line('t2', { startNodeId: 'b', startJoin: 'bottom', endNodeId: 'tiny', endJoin: 'left' }),
        // 轴宿主豁免
        line('ax1', { startNodeId: 'a', startJoin: 'right', endNodeId: 'life', endJoin: 'left' }),
        line('ax2', { startNodeId: 'b', startJoin: 'left', endNodeId: 'life', endJoin: 'left' }),
      ],
      (id) => geoms.get(id) ?? null,
      (id) => id === 'life',
    );
    expect(slots.startPort.has('p1')).toBe(false);
    expect(slots.startPort.has('loop1')).toBe(false);
    expect(slots.endPort.has('t1')).toBe(false);
    expect(slots.endPort.has('ax1')).toBe(false);
    expect(slots.endPort.has('ax2')).toBe(false);
    // b.left 有 p1 和 p2 两条非显式 endPort 的入边，应正常分散
    expect(slots.endPort.get('p1')).toBeDefined();
    expect(slots.endPort.get('p2')).toBeDefined();
    expect(slots.endPort.get('p1')).not.toBe(slots.endPort.get('p2'));
  });
});
