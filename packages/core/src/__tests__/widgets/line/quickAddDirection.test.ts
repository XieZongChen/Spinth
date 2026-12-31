import { describe, expect, it, vi } from 'vitest';
import type { IRect } from '../../../common/geometry';
import {
  LineQuickAddService,
  QUICK_ADD_DIRECTION_JOIN,
  revealPanDelta,
} from '../../../widgets/line/draw/lineQuickAddService';

/** 键盘四向连续建图（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：
 *  与点击连接点同一管线（草稿线 + plan + 单撤销），外加视口边缘跟随。 */

const SRC_RECT: IRect = { x: 100, y: 100, width: 120, height: 80 };

function anchorAt(rect: IRect, join: string, t = 0.5) {
  if (join === 'right') return { x: rect.x + rect.width, y: rect.y + t * rect.height };
  if (join === 'left') return { x: rect.x, y: rect.y + t * rect.height };
  if (join === 'top') return { x: rect.x + t * rect.width, y: rect.y };
  return { x: rect.x + t * rect.width, y: rect.y + rect.height };
}

function makeBench(
  opts: {
    locked?: boolean;
    rotation?: number;
    selected?: string[];
    client?: { width: number; height: number };
  } = {},
) {
  const models = new Map<string, Record<string, unknown>>();
  models.set('src', {
    id: 'src',
    type: 'SHAPE',
    shapeType: 'rect',
    color: '#ffffff',
    borderColor: '#000000',
    width: SRC_RECT.width,
    height: SRC_RECT.height,
    x: SRC_RECT.x,
    y: SRC_RECT.y,
    zOrder: 'a0',
    ...(opts.locked ? { locked: true } : {}),
  });
  const created: Array<Record<string, unknown>> = [];
  const engine = {
    getModelById: (id: string) => {
      const data = models.get(id);
      if (!data) return undefined;
      return {
        toJSON: () => data,
        update: (patch: Record<string, unknown>) => Object.assign(data, patch),
      };
    },
    add: (data: Record<string, unknown>) => {
      models.set(String(data.id), { ...data });
      created.push(data);
      return { id: String(data.id) };
    },
    genInitialOrder: () => 'a9',
  };
  const vmOf = (id: string) => {
    const d = models.get(id);
    if (!d) return undefined;
    const rect = {
      x: Number(d.x ?? 0),
      y: Number(d.y ?? 0),
      width: Number(d.width ?? 0),
      height: Number(d.height ?? 0),
    };
    return {
      id,
      type: String(d.type),
      getBounds: () => ({ ...rect }),
      getHostGeom: () => ({ rect: { ...rect }, rotation: 0 }),
      getRotation: () => (id === 'src' ? (opts.rotation ?? 0) : 0),
      getAnchorPoint: (join: string, t = 0.5) => anchorAt(rect, join, t),
    };
  };
  const vmEngine = {
    getVmById: (id: string) => vmOf(id),
    getVmsInRect: () => [],
    getAllVms: () =>
      ['src', ...created.map((c) => String(c.id))].map((id) => ({ id, type: 'SHAPE' })),
  };
  const selected$ = { value: opts.selected ?? ['src'] };
  const setSelected = vi.fn((ids: string[]) => {
    selected$.value = ids;
  });
  const panBy = vi.fn();
  const stopCapturing = vi.fn();
  const viewport = {
    vpScale$: { value: 1 },
    worldToClient: (p: { x: number; y: number }) => ({ ...p }),
    toScreen: (p: { x: number; y: number }) => ({ ...p }),
    getClientSize: () => opts.client ?? { width: 1024, height: 768 },
    panBy,
  };
  const sessionState: { startAnchor: unknown } = { startAnchor: null };
  const session = {
    beginFromQuickAdd: (_id: string, anchor: unknown) => {
      sessionState.startAnchor = anchor;
    },
    get startAnchor() {
      return sessionState.startAnchor as {
        nodeId: string;
        join: 'right';
        point: { x: number; y: number };
      } | null;
    },
    endSession: vi.fn(),
    queueMove: vi.fn(),
    settle: vi.fn(),
  };
  const qa = new LineQuickAddService(
    {
      viewport: viewport as never,
      engine: engine as never,
      vmEngine: vmEngine as never,
      selector: { selected$, setSelected } as never,
      history: { stopCapturing } as never,
    },
    {
      session: session as never,
      hideOverlays: vi.fn(),
      getDefaultLineType: () => 'ELBOWED',
      getDefaultStrokeWidth: () => 2,
      getDefaultShapeType: () => 'rect',
      onSettled: vi.fn(),
    } as never,
  );
  return { qa, created, setSelected, panBy, stopCapturing, session, models };
}

describe('方向 → 连接边映射', () => {
  it('上下左右对应 top/bottom/left/right', () => {
    expect(QUICK_ADD_DIRECTION_JOIN).toEqual({
      up: 'top',
      down: 'bottom',
      left: 'left',
      right: 'right',
    });
  });
});

describe('quickAddInDirection：建线 + 建件 + 选中 + 单捕获窗', () => {
  it('向右：草稿线 + 继承源样式的新件，选中新件，落定后延后收口', async () => {
    const bench = makeBench();
    expect(bench.qa.quickAddInDirection('right')).toBe(true);
    const line = bench.created[0]!;
    const node = bench.created[1]!;
    expect(line).toMatchObject({
      type: 'LINE',
      startNodeId: 'src',
      startArrow: 'none',
      endArrow: 'solid',
    });
    expect(node).toMatchObject({ type: 'SHAPE', color: '#ffffff', borderColor: '#000000' });
    // 落位：源右缘 anchor(220,140) + GAP 110 → 新件中心 x=330
    expect(node.x).toBe(330);
    expect(bench.session.endSession).toHaveBeenCalledTimes(1);
    expect(bench.setSelected).toHaveBeenCalledWith([node.id]);
    // stopCapturing 延后一拍（并入同一撤销窗）
    await new Promise((r) => setTimeout(r, 0));
    expect(bench.stopCapturing).toHaveBeenCalledTimes(1);
    expect(bench.panBy).not.toHaveBeenCalled(); // 新件在视口内
  });

  it('四个方向各自从对应边生长', () => {
    for (const [dir, join] of Object.entries(QUICK_ADD_DIRECTION_JOIN)) {
      const bench = makeBench();
      expect(bench.qa.quickAddInDirection(dir as 'up')).toBe(true);
      const line = bench.created[0]!;
      expect(line.startJoin).toBe(join);
    }
  });

  it('新件越出视口右缘：按最小屏幕位移平移（边缘跟随）', () => {
    const bench = makeBench({ client: { width: 400, height: 300 } });
    expect(bench.qa.quickAddInDirection('right')).toBe(true);
    // 新件屏幕右缘 330+120=450 > 400-24=376 → dx = -74
    expect(bench.panBy).toHaveBeenCalledWith(-74, 0);
  });
});

describe('quickAddInDirection：资格守卫零写', () => {
  it('多选 / 锁定 / 旋转 / 不可 Quick-Add → false 且零落库', () => {
    const multi = makeBench({ selected: ['src', 'other'] });
    expect(multi.qa.quickAddInDirection('right')).toBe(false);
    const locked = makeBench({ locked: true });
    expect(locked.qa.quickAddInDirection('right')).toBe(false);
    const rotated = makeBench({ rotation: 0.3 });
    expect(rotated.qa.quickAddInDirection('right')).toBe(false);
    const none = makeBench({ selected: [] });
    expect(none.qa.quickAddInDirection('left')).toBe(false);
    for (const b of [multi, locked, rotated, none]) {
      expect(b.created).toEqual([]);
      expect(b.setSelected).not.toHaveBeenCalled();
    }
  });
});

describe('revealPanDelta（纯函数）', () => {
  const size = { width: 1000, height: 800 };
  it('已完整可见 → 零平移', () => {
    expect(
      revealPanDelta({ x: 100, y: 100, width: 200, height: 100 }, (p) => ({ ...p }), size),
    ).toEqual({
      dx: 0,
      dy: 0,
    });
  });

  it('越界四向各取最小位移（留 24px 边距）', () => {
    const identity = (p: { x: number; y: number }) => ({ ...p });
    expect(revealPanDelta({ x: 900, y: 100, width: 300, height: 100 }, identity, size)).toEqual({
      dx: 1000 - 24 - 1200,
      dy: 0,
    });
    expect(revealPanDelta({ x: -100, y: 100, width: 200, height: 100 }, identity, size)).toEqual({
      dx: 24 - -100,
      dy: 0,
    });
    expect(revealPanDelta({ x: 100, y: 750, width: 200, height: 100 }, identity, size)).toEqual({
      dx: 0,
      dy: 800 - 24 - 850,
    });
    expect(revealPanDelta({ x: 100, y: -50, width: 200, height: 100 }, identity, size)).toEqual({
      dx: 0,
      dy: 24 - -50,
    });
  });

  it('零尺寸视口 / 缩放感知（toScreen 恒等即 1:1）安全', () => {
    expect(
      revealPanDelta({ x: 10, y: 10, width: 10, height: 10 }, (p) => ({ ...p }), {
        width: 0,
        height: 0,
      }),
    ).toEqual({
      dx: 0,
      dy: 0,
    });
  });
});
