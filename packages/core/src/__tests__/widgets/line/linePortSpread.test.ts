import { describe, expect, it, vi } from 'vitest';
import { bboxAnchor, type IHostGeom, type IRect, type JoinDir } from '../../../common/geometry';
import type { ILineAnchorData } from '../../../widgets/line/draw/lineQuickAdd';
import { computeEdgePortSlots } from '../../../widgets/line/anchor/linePortSpread';
import { LineAnchorFollow } from '../../../widgets/line/anchor/lineAnchorFollow';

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

  it('锚边翻面回归：翻离共享边后，翻面线与留守单线均回正中 0.5（不残留旧边槽位）', () => {
    const nodeRects = new Map<string, IRect>([
      ['A', { x: 60, y: 172, width: 120, height: 56 }],
      ['B', { x: 260, y: 164, width: 168, height: 72 }],
      ['C', { x: 508, y: 146, width: 164, height: 108 }],
    ]);
    // 复现临时翻面态：L1 曾被翻到 A.left -> B.right，与 L2 (B.right -> C.left) 同在 B.right
    const lineStore = new Map<string, Record<string, unknown>>([
      [
        'L1',
        {
          id: 'L1',
          type: 'LINE',
          startNodeId: 'A',
          startJoin: 'left',
          endNodeId: 'B',
          endJoin: 'right',
          lineType: 'ELBOWED',
          pinned: false,
          points: [
            [60, 200],
            [30, 200],
            [30, 0],
            [0, 0],
          ],
        },
      ],
      [
        'L2',
        {
          id: 'L2',
          type: 'LINE',
          startNodeId: 'B',
          startJoin: 'right',
          endNodeId: 'C',
          endJoin: 'left',
          lineType: 'ELBOWED',
          pinned: false,
          points: [
            [428, 200],
            [508, 200],
          ],
        },
      ],
    ]);
    const shapeModels = new Map<string, Record<string, unknown>>([
      ['A', { id: 'A', type: 'SHAPE', shapeType: 'stadium' }],
      ['B', { id: 'B', type: 'SHAPE', shapeType: 'round-rect' }],
      ['C', { id: 'C', type: 'SHAPE', shapeType: 'diamond' }],
    ]);
    const makeModel = (store: Map<string, Record<string, unknown>>, id: string) => ({
      toJSON: () => store.get(id),
      update: vi.fn((patch: Record<string, unknown>) => {
        store.set(id, { ...store.get(id), ...patch });
      }),
    });
    const engine = {
      getModelById: (id: string) =>
        lineStore.has(id)
          ? makeModel(lineStore, id)
          : shapeModels.has(id)
            ? makeModel(shapeModels, id)
            : undefined,
    };
    const shapeVm = (id: string) => ({
      id,
      type: 'SHAPE',
      getHostGeom: (): IHostGeom => ({ rect: nodeRects.get(id)!, rotation: 0 }),
      getAnchorPoint: (join: JoinDir, t = 0.5, g?: IHostGeom) =>
        bboxAnchor((g ?? { rect: nodeRects.get(id)! }).rect, join, t, 0),
    });
    const vmMap = new Map<string, unknown>([
      ['A', shapeVm('A')],
      ['B', shapeVm('B')],
      ['C', shapeVm('C')],
      ['L1', { id: 'L1', type: 'LINE' }],
      ['L2', { id: 'L2', type: 'LINE' }],
    ]);
    const vmEngine = {
      getVmById: (id: string) => vmMap.get(id),
      getAllVms: () => [...vmMap.values()],
      getVmsInRect: () => [],
    };
    const follow = new LineAnchorFollow(engine as never, vmEngine as never, {} as never);

    // B 落位后 reattach：L1 从 B.right 翻回 A.right -> B.left；两条线各自独占一边，均应直线居中 y=200
    follow.reattach('B', { rect: nodeRects.get('B')!, rotation: 0 });
    expect(lineStore.get('L1')!.startJoin).toBe('right');
    expect(lineStore.get('L1')!.endJoin).toBe('left');
    expect(lineStore.get('L1')!.points).toEqual([
      [180, 200],
      [260, 200],
    ]);
    expect(lineStore.get('L2')!.points).toEqual([
      [428, 200],
      [508, 200],
    ]);
  });
});
