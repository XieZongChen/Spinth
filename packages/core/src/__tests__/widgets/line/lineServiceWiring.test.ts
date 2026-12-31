// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, Subject } from 'rxjs';
import { LineService } from '../../../widgets/line/lineService';
import { LineQuickAddService } from '../../../widgets/line/draw/lineQuickAddService';
import { LineAnchorFollowService } from '../../../widgets/line/anchor/lineAnchorFollowService';
import { LineEndpointDragService } from '../../../widgets/line/handles/lineEndpointDragService';
import { LineTextSlideService } from '../../../widgets/line/text/lineTextSlideService';

/**
 * LineService 的装配护栏（docs/04-widgets-and-diagrams/sequence-diagram.md 前置重构）：
 * ① `'line'` 模式注册的处理器就是只读属性 `drawHandlers`——多图元工具的转发者
 *    要拿到同一个对象按当前图元种类分发（一个 CursorMode 只能注册一组处理器）；
 * ② 协作者的释放顺序——`Disposable.dispose` 按登记序正向遍历，协作者构造迁工厂
 *    时最容易悄悄改变的就是它。桩与 lineDrawFlush.test 同款（走真 initialize）。
 */

function makeService() {
  let registered: Record<string, ((e: unknown) => void) | undefined> | undefined;
  const viewport = {
    registerGlobalEventListener: (_m: string, h: Record<string, (e: unknown) => void>) => {
      registered = h;
    },
    setCursorMode: () => {},
    optionLayer: { addChild: () => {}, removeChild: () => {} },
    toScreen: (p: { x: number; y: number }) => ({ x: p.x, y: p.y }),
    toWorld: (p: { x: number; y: number }) => p,
    vpScale$: new BehaviorSubject(1),
    vpBounds$: new BehaviorSubject({ x: 0, y: 0, width: 2000, height: 2000 }),
  };
  const engine = {
    onModelRemoved$: new Subject<string[]>(),
    add: vi.fn((data: { id: string }) => ({ id: data.id })),
    removeByIds: () => {},
    genInitialOrder: () => 'a0',
    getModelById: () => undefined,
    transact: (fn: () => void) => fn(),
  };
  const vmEngine = {
    getVmByPoint: () => [],
    getVmsInRect: () => [],
    getVmById: () => undefined,
    getAllVms: () => [],
  };
  const selector = {
    selected$: new BehaviorSubject<string[]>([]),
    setSelected: vi.fn(),
    dragMove$: new Subject(),
  };
  const history = { stopCapturing: vi.fn(), undo: vi.fn(), redo: vi.fn() };
  const editing = {
    begin: vi.fn(),
    exitActive: vi.fn(),
    editingWidgetId: null,
    activeKernel: null,
    session$: new Subject(),
  };
  const svc = new LineService(
    {
      viewport: viewport as never,
      engine: engine as never,
      vmEngine: vmEngine as never,
      selector: selector as never,
      history: history as never,
    },
    { editing: editing as never },
  );
  svc.initialize();
  return { svc, registered };
}

describe('LineService 装配：drawHandlers 与协作者释放顺序', () => {
  it("initialize() 注册到 'line' 模式的就是 drawHandlers——同一引用，五个成员齐全", () => {
    const { svc, registered } = makeService();
    const drawHandlers = (svc as unknown as { drawHandlers?: unknown }).drawHandlers;
    expect(registered).toBe(drawHandlers);
    for (const key of [
      'onPointerCancel',
      'onPointerDown',
      'onPointerMove',
      'onPointerUp',
      'onPointerUpOutside',
    ]) {
      expect(typeof registered?.[key], key).toBe('function');
    }
    svc.dispose();
  });

  it('dispose 按登记序释放协作者：quickAdd → anchorFollow → endpointDragCtl → segTextSlide', () => {
    const { svc } = makeService();
    const internals = svc as unknown as Record<string, unknown>;
    const spies = [
      vi.spyOn(internals.quickAdd as LineQuickAddService, 'dispose'),
      vi.spyOn(internals.anchorFollow as LineAnchorFollowService, 'dispose'),
      vi.spyOn(internals.endpointDragCtl as LineEndpointDragService, 'dispose'),
      vi.spyOn(internals.segTextSlide as LineTextSlideService, 'dispose'),
    ];
    svc.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    const calls = spies.map((spy) => spy.mock.invocationCallOrder[0]!);
    expect([...calls].sort((a, b) => a - b)).toEqual(calls); // 调用序即列表序
  });
});

/** 双击守卫夹具：锁定 / 自由线 / 已锚定 pinned 三种形态共用（内部拐点 = (200,100)） */
function makeDblClickService(opts: {
  locked?: boolean;
  startNodeId?: string | null;
  endNodeId?: string | null;
}) {
  const startNodeId = opts.startNodeId === undefined ? 'N1' : opts.startNodeId;
  const endNodeId = opts.endNodeId ?? null;
  const POINTS: Array<[number, number]> = [
    [0, 0],
    [0, 100],
    [200, 100],
    [200, 200],
  ];
  const model = {
    toJSON: () => ({
      id: 'L1',
      type: 'LINE',
      lineType: 'ELBOWED',
      pinned: true,
      startNodeId,
      endNodeId,
      startJoin: 'right',
      endJoin: null,
      points: POINTS,
      ...(opts.locked ? { locked: true } : {}),
    }),
    update: vi.fn(),
  };
  const lineVm = {
    id: 'L1',
    type: 'LINE',
    state: { points: POINTS, lineType: 'ELBOWED' },
    hitTestEndLabel: () => null,
  };
  const nodeVm = {
    id: 'N1',
    type: 'SHAPE',
    getHostGeom: () => ({ rect: { x: -40, y: 40, width: 40, height: 40 }, rotation: 0 }),
    getAnchorPoint: () => ({ x: 0, y: 60 }),
  };
  const viewport = {
    registerGlobalEventListener: () => {},
    editable$: new BehaviorSubject(true),
    cursorMode$: new BehaviorSubject('cursor'),
    clientToWorld: (x: number, y: number) => ({ x, y }),
    worldToClient: (x: number, y: number) => ({ x, y }),
    vpScale$: new BehaviorSubject(1),
    vpBounds$: new BehaviorSubject({ x: 0, y: 0, width: 2000, height: 2000 }),
    setCursorMode: () => {},
    optionLayer: { addChild: () => {}, removeChild: () => {} },
    toScreen: (p: { x: number; y: number }) => p,
    toWorld: (p: { x: number; y: number }) => p,
  };
  const engine = {
    onModelRemoved$: new Subject<string[]>(),
    add: vi.fn((data: { id: string }) => ({ id: data.id })),
    removeByIds: () => {},
    genInitialOrder: () => 'a0',
    getModelById: (id: string) => (id === 'L1' ? model : undefined),
    transact: (fn: () => void) => fn(),
  };
  const vmEngine = {
    getVmByPoint: () => [lineVm],
    getVmsInRect: () => [],
    getVmById: (id: string) => (id === 'L1' ? lineVm : id === 'N1' ? nodeVm : undefined),
    getAllVms: () => [lineVm, nodeVm],
  };
  // 选区置空再 initialize：BehaviorSubject 首帧会驱动浮层 refreshHandles（真 PIXI 手柄
  // 需要完整 VM 表面），本组只关心双击守卫
  const selector = {
    selected$: new BehaviorSubject<string[]>([]),
    setSelected: vi.fn(),
    dragMove$: new Subject(),
  };
  const history = { stopCapturing: vi.fn(), undo: vi.fn(), redo: vi.fn() };
  const editing = {
    begin: vi.fn(),
    exitActive: vi.fn(),
    editingWidgetId: null,
    activeKernel: null,
    session$: new Subject(),
  };
  const svc = new LineService(
    {
      viewport: viewport as never,
      engine: engine as never,
      vmEngine: vmEngine as never,
      selector: selector as never,
      history: history as never,
    },
    { editing: editing as never },
  );
  svc.initialize();
  // 手柄浮层不参与本组断言：换成记录桩，避免 PIXI 手柄依赖桩 VM 的其余表面
  (
    svc as unknown as {
      overlay: { refreshHandles(ids: string[]): void; dispose(): void } | null;
    }
  ).overlay = { refreshHandles: vi.fn(), dispose: () => {} };
  selector.selected$.next(['L1']);
  return { svc, model, history };
}

/** 画布上的原生 dblclick（onLineDblClick 只认 HTMLCanvasElement 目标） */
function dblClickAt(world: { x: number; y: number }): void {
  const canvas = document.createElement('canvas');
  document.body.appendChild(canvas);
  canvas.dispatchEvent(
    new MouseEvent('dblclick', { clientX: world.x, clientY: world.y, bubbles: true }),
  );
  canvas.remove();
}

describe('双击内部拐点恢复自动路由：锁定 / 自由线守卫', () => {
  it('已锁定 pinned 折线：零写入、不结撤销项', () => {
    const h = makeDblClickService({ locked: true });
    const enterTextEdit = vi.spyOn(h.svc, 'enterTextEdit').mockImplementation(() => {});
    dblClickAt({ x: 200, y: 100 }); // 内部拐点 pts[2]
    expect(h.model.update).not.toHaveBeenCalled();
    expect(h.history.stopCapturing).not.toHaveBeenCalled();
    // 锁定不吞双击：交回文字编辑入口（real 方法内部再按锁早退）
    expect(enterTextEdit).toHaveBeenCalled();
    h.svc.dispose();
  });

  it('自由 pinned 折线：不吞双击，交回文字编辑入口（零写入）', () => {
    const h = makeDblClickService({ startNodeId: null, endNodeId: null });
    const enterTextEdit = vi.spyOn(h.svc, 'enterTextEdit').mockImplementation(() => {});
    dblClickAt({ x: 200, y: 100 });
    expect(enterTextEdit).toHaveBeenCalled();
    expect(h.model.update).not.toHaveBeenCalled();
    expect(h.history.stopCapturing).not.toHaveBeenCalled();
    h.svc.dispose();
  });

  it('已锚定 pinned 折线命中拐点：单事务恢复自动路由，不进文字编辑', () => {
    const h = makeDblClickService({});
    const enterTextEdit = vi.spyOn(h.svc, 'enterTextEdit').mockImplementation(() => {});
    dblClickAt({ x: 200, y: 100 });
    expect(enterTextEdit).not.toHaveBeenCalled();
    expect(h.model.update).toHaveBeenCalledTimes(1);
    expect(h.history.stopCapturing).toHaveBeenCalledTimes(1);
    h.svc.dispose();
  });

  it('未命中内部拐点：不重路由，文字编辑入口接管', () => {
    const h = makeDblClickService({});
    const enterTextEdit = vi.spyOn(h.svc, 'enterTextEdit').mockImplementation(() => {});
    dblClickAt({ x: 100, y: 50 }); // 首段中点，非拐点
    expect(h.model.update).not.toHaveBeenCalled();
    expect(enterTextEdit).toHaveBeenCalled();
    h.svc.dispose();
  });
});
