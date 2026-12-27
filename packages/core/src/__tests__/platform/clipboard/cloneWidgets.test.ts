import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import {
  cloneWidgetsByOffset,
  collectSnapshots,
  insertSnapshots,
} from '../../../platform/clipboard/cloneWidgets';
import type { IFrameLookup } from '../../../types';

/**
 * 单一克隆内核（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：
 * 连线引用重映射、容器 parentId 桶映射、组语义（整组新 groupId / 部分清除）、
 * points 平移、容器先入批与单捕获窗收口。
 */

interface Widget {
  id: string;
  type: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  zOrder?: string;
  groupId?: string;
  parentId?: string;
  points?: Array<[number, number]>;
  startNodeId?: string | null;
  endNodeId?: string | null;
  [k: string]: unknown;
}

function makeHarness(widgets: Widget[]) {
  const byId = new Map(widgets.map((w) => [w.id, { ...w }]));
  const added: Array<Record<string, unknown>> = [];
  const log: string[] = [];
  const selected: string[] = [];
  let z = 0;
  const frames: IFrameLookup = {
    isFrame: (id) => byId.get(id)?.type === 'FRAME',
    childIds: (fid) => widgets.filter((w) => w.parentId === fid).map((w) => w.id),
    expandForCascade: (ids) => {
      const out: string[] = [];
      for (const id of ids) {
        out.push(id);
        if (byId.get(id)?.type === 'FRAME') {
          for (const w of widgets) if (w.parentId === id && !out.includes(w.id)) out.push(w.id);
        }
      }
      return out;
    },
    reconcileParents: () => {},
    adoptByLanding: vi.fn(() => log.push('adoptByLanding')),
    computeLayerClamps: () => [],
    createMarqueeFrameFilter: () => null,
  };
  const engine = {
    getModelById: (id: string) =>
      byId.has(id)
        ? {
            toJSON: () => ({ ...byId.get(id) }),
            capabilities: { groupable: false },
          }
        : undefined,
    getAll: () => [],
    add: (w: Record<string, unknown>) => {
      added.push({ ...w });
      z++;
    },
    genInitialOrder: () => `z${String(z).padStart(3, '0')}`,
    transact: (fn: () => void) => {
      log.push('tx:begin');
      fn();
      log.push('tx:end');
    },
  };
  const vmEngine = {
    getVmById: (id: string) => {
      const d = byId.get(id);
      return d
        ? {
            id,
            type: d.type,
            getBounds: () => ({
              x: d.x,
              y: d.y,
              width: d.width ?? 0,
              height: d.height ?? 0,
            }),
          }
        : undefined;
    },
    getAllVms: () => [...byId.keys()].map((id) => ({ id })),
  };
  const history = {
    stopCapturing: vi.fn(() => log.push('stopCapturing')),
  };
  const selector = {
    selected$: new BehaviorSubject<string[]>([]),
    setSelected: vi.fn((ids: string[]) => {
      selected.splice(0, selected.length, ...ids);
    }),
  };
  const host = {
    engine: engine as never,
    vmEngine: vmEngine as never,
    history: history as never,
    getFrames: () => frames,
  };
  const commandHost = { ...host, selector: selector as never };
  return {
    host,
    commandHost,
    frames,
    engine,
    vmEngine,
    history,
    selector,
    added,
    log,
    selected,
    /** 模拟剪切/跨文档：源模型与 VM 已不存在，但快照仍在调用方手里 */
    removeLive(ids: string[]) {
      for (const id of ids) byId.delete(id);
    },
  };
}

const SHAPES: Widget[] = [
  { id: 's1', type: 'SHAPE', x: 10, y: 10, width: 40, height: 20 },
  { id: 's2', type: 'SHAPE', x: 100, y: 10, width: 40, height: 20 },
];

describe('cloneWidgets 引用重映射', () => {
  it('形状 + 内部连线：新线端点指向新副本，points 同步平移', () => {
    const h = makeHarness([
      ...SHAPES,
      {
        id: 'l1',
        type: 'LINE',
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        points: [
          [30, 20],
          [120, 20],
        ],
        startNodeId: 's1',
        endNodeId: 's2',
      },
    ]);
    const newIds = cloneWidgetsByOffset(h.commandHost, ['s1', 's2', 'l1'], 24, 24);
    expect(newIds).toHaveLength(3);
    const line = h.added.find((w) => w.type === 'LINE')!;
    const shapes = h.added.filter((w) => w.type === 'SHAPE');
    expect(shapes).toHaveLength(2);
    expect(shapes.map((s) => s.id)).toContain(line.startNodeId);
    expect(shapes.map((s) => s.id)).toContain(line.endNodeId);
    expect(line.startNodeId).not.toBe('s1');
    expect(line.points).toEqual([
      [54, 44],
      [144, 44],
    ]);
    expect(h.selector.setSelected).toHaveBeenCalledWith(newIds);
    expect(h.selected).toEqual(newIds);
  });

  it('批外端点解绑为 null（只复制线）', () => {
    const h = makeHarness([
      ...SHAPES,
      {
        id: 'l1',
        type: 'LINE',
        x: 0,
        y: 0,
        points: [
          [30, 20],
          [120, 20],
        ],
        startNodeId: 's1',
        endNodeId: 's2',
      },
    ]);
    cloneWidgetsByOffset(h.commandHost, ['l1'], 10, 10);
    const line = h.added[0]!;
    expect(line.startNodeId).toBeNull();
    expect(line.endNodeId).toBeNull();
  });

  it('三档建序：乱序 [ACTIVATION, LINE, SHAPE, LIFELINE, FRAME] 落库为 FRAME → LIFELINE → 原相对序', () => {
    const h = makeHarness([
      { id: 'act1', type: 'ACTIVATION', x: 50, y: 100, width: 12, height: 60, lifelineId: 'll1' },
      {
        id: 'ln1',
        type: 'LINE',
        x: 0,
        y: 0,
        points: [
          [10, 10],
          [80, 10],
        ],
        startNodeId: 'sh1',
        endNodeId: null,
      },
      { id: 'sh1', type: 'SHAPE', x: 10, y: 10, width: 40, height: 20 },
      { id: 'll1', type: 'LIFELINE', x: 40, y: 20, width: 80, height: 240 },
      { id: 'fr1', type: 'FRAME', x: 0, y: 0, width: 300, height: 200 },
    ]);
    const snapshots = collectSnapshots(h.host, ['act1', 'ln1', 'sh1', 'll1', 'fr1']);
    insertSnapshots(h.host, snapshots, 20, 30);

    expect(h.added.map((w) => w.type)).toEqual([
      'FRAME',
      'LIFELINE',
      'ACTIVATION',
      'LINE',
      'SHAPE',
    ]);
    const newLifeline = h.added[1]!;
    const newActivation = h.added[2]!;
    expect(newActivation.lifelineId).toBe(newLifeline.id);
    expect(newActivation.lifelineId).not.toBe('ll1');
  });

  it('ACTIVATION 批外生命线移除 lifelineId 自有键（区别于 LINE 的 null）', () => {
    const h = makeHarness([
      { id: 'll1', type: 'LIFELINE', x: 40, y: 20, width: 80, height: 240 },
      { id: 'act1', type: 'ACTIVATION', x: 50, y: 100, width: 12, height: 60, lifelineId: 'll1' },
    ]);
    cloneWidgetsByOffset(h.commandHost, ['act1'], 10, 10);
    const bar = h.added[0]!;
    expect(bar.type).toBe('ACTIVATION');
    expect('lifelineId' in bar).toBe(false);
  });
});

describe('cloneWidgets 容器与组语义', () => {
  it('容器带子：子 parentId 指向新容器，容器先入批', () => {
    const h = makeHarness([
      { id: 'f1', type: 'FRAME', x: 0, y: 0, width: 300, height: 200 },
      { id: 'c1', type: 'SHAPE', parentId: 'f1', x: 20, y: 40, width: 50, height: 50 },
    ]);
    cloneWidgetsByOffset(h.commandHost, ['f1'], 24, 24);
    expect(h.added.map((w) => w.type)).toEqual(['FRAME', 'SHAPE']);
    const frame = h.added[0]!;
    const child = h.added[1]!;
    expect(child.parentId).toBe(frame.id);
    expect(String(frame.zOrder) < String(child.zOrder)).toBe(true);
    expect(h.frames.adoptByLanding).toHaveBeenCalledTimes(1);
    expect(h.log).toEqual([
      'stopCapturing',
      'tx:begin',
      'tx:end',
      'tx:begin',
      'adoptByLanding',
      'tx:end',
      'stopCapturing',
    ]);
  });

  it('整组复制：副本生成同一个新 groupId，源组不变', () => {
    const h = makeHarness([
      { id: 's1', type: 'SHAPE', x: 0, y: 0, groupId: 'g1' },
      { id: 's2', type: 'SHAPE', x: 100, y: 0, groupId: 'g1' },
    ]);
    cloneWidgetsByOffset(h.commandHost, ['s1', 's2'], 24, 24);
    const gids = h.added.map((w) => w.groupId);
    expect(gids[0]).toBeTruthy();
    expect(gids[1]).toBe(gids[0]);
    expect(gids[0]).not.toBe('g1');
  });

  it('只复制部分组员：副本清除 groupId', () => {
    const h = makeHarness([
      { id: 's1', type: 'SHAPE', x: 0, y: 0, groupId: 'g1' },
      { id: 's2', type: 'SHAPE', x: 100, y: 0, groupId: 'g1' },
    ]);
    cloneWidgetsByOffset(h.commandHost, ['s1'], 24, 24);
    expect('groupId' in h.added[0]!).toBe(false);
  });

  it('剪切整组后粘贴（源组已无存活成员）：副本仍生成同一个新 groupId', () => {
    const h = makeHarness([
      { id: 's1', type: 'SHAPE', x: 0, y: 0, groupId: 'g1' },
      { id: 's2', type: 'SHAPE', x: 100, y: 0, groupId: 'g1' },
    ]);
    const snapshots = collectSnapshots(h.host, ['s1', 's2']);
    h.removeLive(['s1', 's2']);
    const ids = insertSnapshots(h.host, snapshots, 24, 24);
    expect(ids).toHaveLength(2);
    const gids = h.added.map((w) => w.groupId);
    expect(gids[0]).toBeTruthy();
    expect(gids[1]).toBe(gids[0]);
    expect(gids[0]).not.toBe('g1');
  });

  it('单件快照（画布无原组成员）：副本清除 groupId', () => {
    const h = makeHarness([
      { id: 's1', type: 'SHAPE', x: 0, y: 0, groupId: 'g1' },
      { id: 's2', type: 'SHAPE', x: 100, y: 0, groupId: 'g1' },
    ]);
    const snapshots = collectSnapshots(h.host, ['s1']);
    h.removeLive(['s1', 's2']);
    insertSnapshots(h.host, snapshots, 24, 24);
    expect('groupId' in h.added[0]!).toBe(false);
  });

  it('批外父容器的副本不保留 parentId 自有键', () => {
    const h = makeHarness([{ id: 'c1', type: 'SHAPE', parentId: 'missing-frame', x: 10, y: 10 }]);
    cloneWidgetsByOffset(h.commandHost, ['c1'], 5, 5);
    expect('parentId' in h.added[0]!).toBe(false);
  });
});

describe('cloneWidgets 边界', () => {
  it('空批不写库、不调 stopCapturing', () => {
    const h = makeHarness([]);
    expect(cloneWidgetsByOffset(h.commandHost, [], 24, 24)).toEqual([]);
    expect(h.log).toEqual([]);
    expect(h.history.stopCapturing).not.toHaveBeenCalled();
    expect(h.selector.setSelected).not.toHaveBeenCalled();
  });

  it('collectSnapshots 跳过缺失模型/VM；insertSnapshots 空快照短路', () => {
    const h = makeHarness(SHAPES);
    expect(collectSnapshots(h.host, ['missing', 's1'])).toHaveLength(1);
    expect(insertSnapshots(h.host, [], 0, 0)).toEqual([]);
  });

  it('无容器语义：不 open 第二个事务', () => {
    const h = makeHarness(SHAPES);
    const host = { ...h.host, getFrames: () => null };
    const ids = insertSnapshots(host, collectSnapshots(host, ['s1']), 5, 5);
    expect(ids).toHaveLength(1);
    expect(h.log).toEqual(['tx:begin', 'tx:end', 'stopCapturing']);
  });
});
