import { describe, expect, it, vi } from 'vitest';
import { bboxAnchor, type IHostGeom, type IRect, type JoinDir } from '../../../common/geometry';
import type { ILineAnchorData } from '../../../widgets/line/draw/lineQuickAddService';
import { computeEdgePortSlots } from '../../../widgets/line/anchor/linePortSpread';
import { LineAnchorFollowService } from '../../../widgets/line/anchor/lineAnchorFollowService';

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

describe('computeEdgePortSlots 同边多连线智能分组（同类汇合、异类收紧分开）', () => {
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

  it('同边同样式多线（同向 + 同虚实 + 同端头）共享边中点 0.5 汇合，不拆散', () => {
    const geoms = new Map([
      ['a', box(0, 0)],
      ['b', box(0, 120)],
      ['c', box(0, 240)],
      ['dst', box(320, 120, 140, 120)],
    ]);
    const slots = computeEdgePortSlots(
      [
        line('l1', { startNodeId: 'a', startJoin: 'right', endNodeId: 'dst', endJoin: 'left' }),
        line('l2', { startNodeId: 'b', startJoin: 'right', endNodeId: 'dst', endJoin: 'left' }),
        line('l3', { startNodeId: 'c', startJoin: 'right', endNodeId: 'dst', endJoin: 'left' }),
      ],
      (id) => geoms.get(id) ?? null,
    );
    expect(slots.endPort.size).toBe(0);
  });

  it('同边异类连线（如实心菱形组合 + 虚线依赖）按对端坐标升序收紧分开，消除交叉', () => {
    const geoms = new Map([
      ['order', box(200, 0, 200, 120)],
      ['item', box(380, 240, 200, 120)],
      ['gateway', box(20, 240, 200, 120)],
    ]);
    // 故意把连向右侧的组合线排在前面，验证排序按对端 X 升序（左侧得 0.34，右侧得 0.66）
    const slots = computeEdgePortSlots(
      [
        {
          ...line('l_comp', {
            startNodeId: 'order',
            startJoin: 'bottom',
            endNodeId: 'item',
            endJoin: 'top',
          }),
          startArrow: 'diamond',
          endArrow: 'none',
          dashed: false,
        },
        {
          ...line('l_dep', {
            startNodeId: 'order',
            startJoin: 'bottom',
            endNodeId: 'gateway',
            endJoin: 'top',
          }),
          startArrow: 'none',
          endArrow: 'arrow',
          dashed: true,
        },
      ],
      (id) => geoms.get(id) ?? null,
    );
    expect(slots.startPort.get('l_dep')).toBeCloseTo(0.34, 2);
    expect(slots.startPort.get('l_comp')).toBeCloseTo(0.66, 2);
    expect(slots.endPort.size).toBe(0);
  });

  it('同边进出混排视为异类，自动分开防箭头重叠', () => {
    const geoms = new Map([
      ['a', box(0, 0, 140, 80)],
      ['b', box(300, 0, 140, 80)],
      ['c', box(300, 160, 140, 80)],
    ]);
    const slots = computeEdgePortSlots(
      [
        line('in1', { startNodeId: 'b', startJoin: 'left', endNodeId: 'a', endJoin: 'right' }),
        line('out1', { startNodeId: 'a', startJoin: 'right', endNodeId: 'c', endJoin: 'left' }),
      ],
      (id) => geoms.get(id) ?? null,
    );
    expect(slots.endPort.get('in1')).toBeCloseTo(0.34, 2);
    expect(slots.startPort.get('out1')).toBeCloseTo(0.66, 2);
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
        {
          ...line('p1', {
            startNodeId: 'a',
            startJoin: 'right',
            startPort: 0.2,
            endNodeId: 'b',
            endJoin: 'left',
          }),
          dashed: false,
        },
        {
          ...line('p2', { startNodeId: 'a', startJoin: 'right', endNodeId: 'b', endJoin: 'left' }),
          dashed: true,
        },
        // 自环豁免
        {
          ...line('loop1', { startNodeId: 'a', startJoin: 'top', endNodeId: 'a', endJoin: 'top' }),
          dashed: false,
        },
        {
          ...line('loop2', { startNodeId: 'a', startJoin: 'top', endNodeId: 'a', endJoin: 'top' }),
          dashed: true,
        },
        // 短边（40 < 48）豁免
        {
          ...line('t1', {
            startNodeId: 'a',
            startJoin: 'bottom',
            endNodeId: 'tiny',
            endJoin: 'left',
          }),
          dashed: false,
        },
        {
          ...line('t2', {
            startNodeId: 'b',
            startJoin: 'bottom',
            endNodeId: 'tiny',
            endJoin: 'left',
          }),
          dashed: true,
        },
        // 轴宿主豁免
        {
          ...line('ax1', {
            startNodeId: 'a',
            startJoin: 'right',
            endNodeId: 'life',
            endJoin: 'left',
          }),
          dashed: false,
        },
        {
          ...line('ax2', {
            startNodeId: 'b',
            startJoin: 'left',
            endNodeId: 'life',
            endJoin: 'left',
          }),
          dashed: true,
        },
      ],
      (id) => geoms.get(id) ?? null,
      (id) => id === 'life',
    );
    expect(slots.startPort.has('p1')).toBe(false);
    expect(slots.startPort.has('loop1')).toBe(false);
    expect(slots.endPort.has('t1')).toBe(false);
    expect(slots.endPort.has('ax1')).toBe(false);
    expect(slots.endPort.has('ax2')).toBe(false);
    // b.left 有实线 p1 和虚线 p2 两条异类非显式 endPort 入边，应正常分开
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
    const follow = new LineAnchorFollowService(engine as never, vmEngine as never, {} as never);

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
