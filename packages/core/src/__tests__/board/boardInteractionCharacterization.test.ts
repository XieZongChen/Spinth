// @vitest-environment jsdom
import { Container } from 'pixi.js';
import { BehaviorSubject, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { BoardSDK } from '../../board/boardSdk';
import type { ICoreServices } from '../../board/assembly/boardAssemblyCore';
import {
  assembleInteraction,
  type IInteractionServices,
} from '../../board/assembly/boardAssemblyInteraction';
import { assembleTools } from '../../board/assembly/boardAssemblyTools';
import { mergeBoardServices } from '../../board/assembly/boardComposition';
import { createDeferredSequenceLookup } from '../../board/assembly/widgetRuntime';
import type { IHostGeom, IPoint, IRect } from '../../common/geometry';
import { LOCKED_HINT_CODE } from '../../platform/selector/lockOps';
import { SpatialIndexService } from '../../platform/spatial/spatialIndexService';
import {
  WIDGET_REGISTRY,
  type CursorMode,
  type IAxisAnchor,
  type IBaseWidgetVm,
} from '../../types';
import { mindViewportStub } from '../helpers/mindViewportStub';

type WidgetType = keyof typeof WIDGET_REGISTRY;

/**
 * 交互与工具装配层行为特征锁：
 * 基于真实 assembleInteraction / assembleTools 接线，锁定指针手势优先链、
 * 13 类控件三条编辑激活入口（双击 / onActivate / Enter）以及拖拽/缩放/旋转
 * 松手重路由与复写重置契约。
 */

interface FakeModelRecord {
  id: string;
  type: WidgetType;
  data: Record<string, unknown>;
  update: ReturnType<typeof vi.fn>;
}

interface FakeVmRecord {
  id: string;
  type: WidgetType;
  rect: IRect;
  rotation: number;
  isAxisMessage?: () => boolean;
  anchorFollowHosts?: () => string[];
  getAxisAnchor?: (geom?: IHostGeom) => IAxisAnchor | null;
}

function createAssembledHarness() {
  const sdk = new BoardSDK();
  const yDoc = new Y.Doc();
  const yWidgets = yDoc.getMap('widgets');
  const models = new Map<string, FakeModelRecord>();
  const vms = new Map<string, IBaseWidgetVm>();
  let pointHitVm: IBaseWidgetVm | null = null;

  const optionLayer = new Container();
  const widgetLayer = new Container();
  const vp = new Container();
  const canvas = document.createElement('canvas');
  document.body.appendChild(canvas);

  const editable$ = new BehaviorSubject<boolean>(true);
  const cursorMode$ = new BehaviorSubject<CursorMode>('cursor');
  const curPos$ = new BehaviorSubject<IPoint | null>(null);
  const vpScale$ = new BehaviorSubject<number>(1);
  const vpBounds$ = new BehaviorSubject<IRect>({ x: 0, y: 0, width: 800, height: 600 });
  const mindStub = mindViewportStub();

  const viewport = {
    editable$,
    cursorMode$,
    curPos$,
    vpScale$,
    vpBounds$,
    vp,
    optionLayer,
    widgetLayer,
    container: canvas,
    isPanning: false,
    renderer: null,
    bindInputGates: vi.fn(() => ({ dispose: vi.fn() })),
    registerGlobalEventListener: vi.fn(),
    observePointer: vi.fn(() => () => {}),
    setCursorMode: vi.fn((mode: CursorMode) => cursorMode$.next(mode)),
    dispatchGestureCancel: vi.fn(),
    setHoverCursor: vi.fn(),
    markRender: vi.fn(),
    toWorld: vi.fn((p: IPoint) => ({ x: p.x, y: p.y })),
    clientToWorld: vi.fn((x: number, y: number) => ({ x, y })),
    getPageBounds: vi.fn(() => ({ x: 0, y: 0, width: 800, height: 600 })),
    replayLastPointerMove: vi.fn(() => false),
    dispose: vi.fn(),
    ...mindStub,
  };

  const engine = {
    yDoc,
    yWidgets,
    wsProvider: null,
    onModelCreated$: new Subject<string[]>(),
    onModelRemoved$: new Subject<string[]>(),
    onModelUpdated$: new Subject<string[]>(),
    getModelById: vi.fn((id: string) => {
      const rec = models.get(id);
      if (!rec) return undefined;
      return {
        id: rec.id,
        capabilities: WIDGET_REGISTRY[rec.type].capabilities,
        hasRoot: () => false,
        toJSON: () => ({ ...rec.data }),
        update: rec.update,
      };
    }),
    getAll: vi.fn(() =>
      [...models.values()].map((rec) => ({
        id: rec.id,
        capabilities: WIDGET_REGISTRY[rec.type].capabilities,
        hasRoot: () => false,
        toJSON: () => ({ ...rec.data }),
        update: rec.update,
      })),
    ),
    transact: vi.fn((fn: () => void) => fn()),
    dispose: vi.fn(),
  };

  const vmEngine = {
    onVmCreated$: new Subject<IBaseWidgetVm>(),
    onVmRemoved$: new Subject<string[]>(),
    getVmById: vi.fn((id: string) => vms.get(id)),
    getAllVms: vi.fn(() => [...vms.values()]),
    getVmByPoint: vi.fn(() => (pointHitVm ? [pointHitVm] : [])),
    getVmsInRect: vi.fn(() => []),
    dispose: vi.fn(),
  };

  const spatial = new SpatialIndexService();

  const core = {
    engine,
    viewport,
    assetStore: { close: vi.fn() },
    imageTextures: { dispose: vi.fn() },
    textRender: { dispose: vi.fn() },
    spatial,
    vmEngine,
    sequenceLookup: createDeferredSequenceLookup(),
  } as unknown as ICoreServices;

  const config = { docId: 'test-doc' };
  const ia: IInteractionServices = assembleInteraction(sdk, core, config);
  const tools = assembleTools(sdk, core, ia, config);
  const services = mergeBoardServices(
    core,
    { projectFile: {} as never, storageStatus: {} as never },
    ia,
    tools,
  );
  sdk.services = services;

  function registerWidget(
    spec: FakeVmRecord & { locked?: boolean; extra?: Record<string, unknown> },
  ) {
    const modelUpdate = vi.fn((patch: Record<string, unknown>) => {
      const rec = models.get(spec.id);
      if (rec) Object.assign(rec.data, patch);
    });
    models.set(spec.id, {
      id: spec.id,
      type: spec.type,
      data: {
        id: spec.id,
        type: spec.type,
        x: spec.rect.x,
        y: spec.rect.y,
        width: spec.rect.width,
        height: spec.rect.height,
        ...(spec.locked ? { locked: true } : {}),
        ...(spec.extra ?? {}),
      },
      update: modelUpdate,
    });
    const vm = {
      id: spec.id,
      type: spec.type,
      root: new Container(),
      capabilities: WIDGET_REGISTRY[spec.type].capabilities,
      onStateChanged$: new Subject(),
      onSelected$: new Subject<boolean>(),
      getLocalRect: () => ({ ...spec.rect }),
      getBounds: () => ({ ...spec.rect }),
      getRotation: () => spec.rotation,
      getHostGeom: (): IHostGeom => ({ rect: { ...spec.rect }, rotation: spec.rotation }),
      getAnchorPoint: () => ({ x: spec.rect.x, y: spec.rect.y }),
      ...(spec.type === 'LINE'
        ? {
            hitTestEndLabel: () => null,
            isAnchored: () => false,
            isAxisMessage: spec.isAxisMessage ?? (() => false),
            state: {
              points: [
                [spec.rect.x, spec.rect.y],
                [spec.rect.x + spec.rect.width, spec.rect.y + spec.rect.height],
              ],
            },
          }
        : {}),
      ...(spec.anchorFollowHosts ? { anchorFollowHosts: spec.anchorFollowHosts } : {}),
      ...(spec.getAxisAnchor ? { getAxisAnchor: spec.getAxisAnchor } : {}),
    } as unknown as IBaseWidgetVm;
    vms.set(spec.id, vm);
    return { vm, modelUpdate };
  }

  return {
    sdk,
    ia,
    services,
    canvas,
    viewport,
    registerWidget,
    setPointHit: (vm: IBaseWidgetVm | null) => {
      pointHitVm = vm;
    },
    clearWidgets: () => {
      models.clear();
      vms.clear();
      pointHitVm = null;
    },
    dispose: () => {
      sdk.dispose();
      canvas.remove();
      yDoc.destroy();
    },
  };
}

let h: ReturnType<typeof createAssembledHarness>;

beforeEach(() => {
  h = createAssembledHarness();
});

afterEach(() => {
  h.dispose();
});

describe('指针手势优先链（生命线浮层 > 泳道浮层 > 连线端点）', () => {
  it('按 sequence → frame → line 顺序下探，任一命中即短路后续', () => {
    const world: IPoint = { x: 120, y: 80 };
    const calls: string[] = [];
    const seqSpy = vi.spyOn(h.services.sequence, 'handleLifelineGestureDown');
    const frameSpy = vi.spyOn(h.ia.frame, 'handleLaneGestureDown');
    const lineSpy = vi.spyOn(h.ia.lineService, 'handleGestureDown');

    // 1. 生命线浮层命中 → 短路泳道与连线
    seqSpy.mockImplementation(() => {
      calls.push('sequence');
      return true;
    });
    frameSpy.mockImplementation(() => {
      calls.push('frame');
      return false;
    });
    lineSpy.mockImplementation(() => {
      calls.push('line');
      return false;
    });
    expect(h.ia.gestureArbiter.handlePointerDown(world)).toBe(true);
    expect(calls).toEqual(['sequence']);

    // 2. 生命线未命中、泳道命中 → 短路连线
    calls.length = 0;
    seqSpy.mockImplementation(() => {
      calls.push('sequence');
      return false;
    });
    frameSpy.mockImplementation(() => {
      calls.push('frame');
      return true;
    });
    expect(h.ia.gestureArbiter.handlePointerDown(world)).toBe(true);
    expect(calls).toEqual(['sequence', 'frame']);

    // 3. 生命线与泳道均未命中、连线命中 → 返回 true
    calls.length = 0;
    frameSpy.mockImplementation(() => {
      calls.push('frame');
      return false;
    });
    lineSpy.mockImplementation(() => {
      calls.push('line');
      return true;
    });
    expect(h.ia.gestureArbiter.handlePointerDown(world)).toBe(true);
    expect(calls).toEqual(['sequence', 'frame', 'line']);

    // 4. 三者均未命中 → 返回 false
    calls.length = 0;
    lineSpy.mockImplementation(() => {
      calls.push('line');
      return false;
    });
    expect(h.ia.gestureArbiter.handlePointerDown(world)).toBe(false);
    expect(calls).toEqual(['sequence', 'frame', 'line']);
  });
});

describe('13 类控件编辑入口矩阵（双击 / onActivate / 键盘 Enter）', () => {
  const ALL_TYPES = Object.keys(WIDGET_REGISTRY) as WidgetType[];
  const DBLCLICK_AND_ENTER_TYPES = new Set<WidgetType>(['TEXT', 'STICKY', 'SHAPE']);

  it('SelectorDblClick：仅 TEXT / STICKY / SHAPE 触发选中并进入文本编辑', () => {
    const enterText = vi.spyOn(h.ia.textService, 'enterEdit').mockImplementation(() => {});
    const enterLineText = vi.spyOn(h.ia.lineService, 'enterTextEdit').mockImplementation(() => {});
    const setSelected = vi.spyOn(h.ia.selector, 'setSelected');

    for (const type of ALL_TYPES) {
      enterText.mockClear();
      setSelected.mockClear();
      const id = `dbl-${type}`;
      const { vm } = h.registerWidget({
        id,
        type,
        rect: { x: 0, y: 0, width: 100, height: 60 },
        rotation: 0,
      });
      h.setPointHit(vm);

      h.canvas.dispatchEvent(
        new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: 50, clientY: 30 }),
      );

      if (DBLCLICK_AND_ENTER_TYPES.has(type)) {
        expect(setSelected, `dblclick ${type}`).toHaveBeenCalledWith([id]);
        expect(enterText, `dblclick ${type}`).toHaveBeenCalledWith(id);
      } else {
        expect(setSelected, `dblclick ${type}`).not.toHaveBeenCalled();
        expect(enterText, `dblclick ${type}`).not.toHaveBeenCalled();
      }
      if (type === 'LINE') {
        expect(enterLineText).toHaveBeenCalledWith(id, { x: 50, y: 30 });
      }
      enterLineText.mockClear();
    }
  });

  it('selector.onActivate：未锁定时按类型分派目标编辑入口；锁定时统一发 LOCKED_HINT_CODE 并阻断', () => {
    const enterText = vi.spyOn(h.ia.textService, 'enterEdit').mockImplementation(() => {});
    const enterFrame = vi.spyOn(h.ia.frame, 'enterTitleEdit').mockImplementation(() => true);
    const enterComp = vi.spyOn(h.ia.compartment, 'enterEditAt').mockImplementation(() => true);
    const enterLifeline = vi
      .spyOn(h.services.lifeline, 'enterLabelEdit')
      .mockImplementation(() => true);
    const enterTree = vi
      .spyOn(h.services.treeService, 'enterNodeEditAt')
      .mockImplementation(() => true);

    const world: IPoint = { x: 40, y: 25 };

    for (const type of ALL_TYPES) {
      enterText.mockClear();
      enterFrame.mockClear();
      enterComp.mockClear();
      enterLifeline.mockClear();
      enterTree.mockClear();

      const id = `act-${type}`;
      h.registerWidget({
        id,
        type,
        rect: { x: 0, y: 0, width: 100, height: 60 },
        rotation: 0,
      });

      h.ia.editRouter.activate(id, world);

      expect(enterText, `onActivate ${type}`).toHaveBeenCalledTimes(type === 'SYMBOL' ? 1 : 0);
      if (type === 'SYMBOL') expect(enterText).toHaveBeenCalledWith(id);

      expect(enterFrame, `onActivate ${type}`).toHaveBeenCalledTimes(type === 'FRAME' ? 1 : 0);
      if (type === 'FRAME') expect(enterFrame).toHaveBeenCalledWith(id, world);

      expect(enterComp, `onActivate ${type}`).toHaveBeenCalledTimes(type === 'COMPARTMENT' ? 1 : 0);
      if (type === 'COMPARTMENT') expect(enterComp).toHaveBeenCalledWith(id, world);

      expect(enterLifeline, `onActivate ${type}`).toHaveBeenCalledTimes(
        type === 'LIFELINE' ? 1 : 0,
      );
      if (type === 'LIFELINE') expect(enterLifeline).toHaveBeenCalledWith(id, world);

      const isTree = type === 'MIND_MAP' || type === 'ORG_CHART';
      expect(enterTree, `onActivate ${type}`).toHaveBeenCalledTimes(isTree ? 1 : 0);
      if (isTree) expect(enterTree).toHaveBeenCalledWith(id, world);

      // 锁定态：全部 13 类均发出 LOCKED_HINT_CODE 且阻断任何编辑入口
      enterText.mockClear();
      enterFrame.mockClear();
      enterComp.mockClear();
      enterLifeline.mockClear();
      enterTree.mockClear();

      const lockedId = `locked-${type}`;
      h.registerWidget({
        id: lockedId,
        type,
        rect: { x: 0, y: 0, width: 100, height: 60 },
        rotation: 0,
        locked: true,
      });

      h.ia.editRouter.activate(lockedId, world);

      const hintPayload = h.sdk.defaultToolOptions$.value._hint?.payload;
      expect(hintPayload, `locked hint ${type}`).toBeTruthy();
      expect(JSON.parse(hintPayload!).text, `locked hint code ${type}`).toBe(LOCKED_HINT_CODE);
      expect(enterText).not.toHaveBeenCalled();
      expect(enterFrame).not.toHaveBeenCalled();
      expect(enterComp).not.toHaveBeenCalled();
      expect(enterLifeline).not.toHaveBeenCalled();
      expect(enterTree).not.toHaveBeenCalled();
    }
  });

  it('键盘 enterEditSelection：仅 TEXT / STICKY / SHAPE 返回 true 并进入文本编辑，且受单选/模式闸门约束', () => {
    const enterText = vi.spyOn(h.ia.textService, 'enterEdit').mockImplementation(() => {});
    const handlers = (
      h.services.keyboard as unknown as { handlers: { enterEditSelection(): boolean } }
    ).handlers;

    for (const type of ALL_TYPES) {
      enterText.mockClear();
      const id = `kbd-${type}`;
      h.registerWidget({
        id,
        type,
        rect: { x: 0, y: 0, width: 100, height: 60 },
        rotation: 0,
      });
      h.ia.selector.selected$.next([id]);

      const ok = handlers.enterEditSelection();
      if (DBLCLICK_AND_ENTER_TYPES.has(type)) {
        expect(ok, `enterEditSelection ${type}`).toBe(true);
        expect(enterText, `enterEditSelection ${type}`).toHaveBeenCalledWith(id);
      } else {
        expect(ok, `enterEditSelection ${type}`).toBe(false);
        expect(enterText, `enterEditSelection ${type}`).not.toHaveBeenCalled();
      }
    }

    // 多选与非 cursor 模式下返回 false
    enterText.mockClear();
    h.ia.selector.selected$.next(['kbd-SHAPE', 'kbd-TEXT']);
    expect(handlers.enterEditSelection()).toBe(false);
    h.ia.selector.selected$.next(['kbd-SHAPE']);
    h.viewport.cursorMode$.next('hand');
    expect(handlers.enterEditSelection()).toBe(false);
    expect(enterText).not.toHaveBeenCalled();
  });
});

describe('松手重路由与复写重置（拖拽 / 缩放 / 旋转）', () => {
  it('onDragCommitted：零位移仍通知 duplicate 但不重路由；LINE 仅轴消息 refreshLine；anchorFollowHosts 展开重路由', () => {
    const dupDrag = vi.spyOn(h.services.duplicate, 'onDragCommitted');
    const reattach = vi.spyOn(h.ia.lineService, 'reattach').mockImplementation(() => {});
    const refreshLine = vi.spyOn(h.ia.lineService, 'refreshLine').mockImplementation(() => {});

    h.registerWidget({
      id: 'shape-1',
      type: 'SHAPE',
      rect: { x: 10, y: 20, width: 80, height: 40 },
      rotation: 0,
    });
    h.registerWidget({
      id: 'line-axis',
      type: 'LINE',
      rect: { x: 0, y: 0, width: 100, height: 0 },
      rotation: 0,
      isAxisMessage: () => true,
    });
    h.registerWidget({
      id: 'line-plain',
      type: 'LINE',
      rect: { x: 0, y: 0, width: 100, height: 0 },
      rotation: 0,
      isAxisMessage: () => false,
    });
    h.registerWidget({
      id: 'lifeline-1',
      type: 'LIFELINE',
      rect: { x: 200, y: 0, width: 80, height: 240 },
      rotation: 0,
    });
    h.registerWidget({
      id: 'act-1',
      type: 'ACTIVATION',
      rect: { x: 234, y: 80, width: 12, height: 60 },
      rotation: 0,
      anchorFollowHosts: () => ['act-1', 'lifeline-1'],
    });

    // 1. 零位移：仍通知 duplicate，但不触发 reattach / refreshLine
    (
      h.ia.selector as unknown as {
        dragCommittedSubject: Subject<{ ids: string[]; dx: number; dy: number }>;
      }
    ).dragCommittedSubject.next({ ids: ['shape-1'], dx: 0, dy: 0 });
    expect(dupDrag).toHaveBeenCalledWith(['shape-1'], 0, 0);
    expect(reattach).not.toHaveBeenCalled();
    expect(refreshLine).not.toHaveBeenCalled();

    // 2. 非零位移：轴消息 LINE 走 refreshLine、普通 LINE 跳过、普通件 reattach 自身、带 anchorFollowHosts 展开宿主
    dupDrag.mockClear();
    (
      h.ia.selector as unknown as {
        dragCommittedSubject: Subject<{ ids: string[]; dx: number; dy: number }>;
      }
    ).dragCommittedSubject.next({
      ids: ['shape-1', 'line-axis', 'line-plain', 'act-1'],
      dx: 12,
      dy: 8,
    });
    expect(dupDrag).toHaveBeenCalledWith(['shape-1', 'line-axis', 'line-plain', 'act-1'], 12, 8);
    expect(refreshLine).toHaveBeenCalledTimes(1);
    expect(refreshLine).toHaveBeenCalledWith('line-axis');
    expect(reattach).toHaveBeenCalledTimes(3);
    expect(reattach).toHaveBeenNthCalledWith(1, 'shape-1', {
      rect: { x: 10, y: 20, width: 80, height: 40 },
      rotation: 0,
    });
    expect(reattach).toHaveBeenNthCalledWith(2, 'act-1', {
      rect: { x: 234, y: 80, width: 12, height: 60 },
      rotation: 0,
    });
    expect(reattach).toHaveBeenNthCalledWith(3, 'lifeline-1', {
      rect: { x: 200, y: 0, width: 80, height: 240 },
      rotation: 0,
    });
  });

  it('onResizeCommitted：重置 duplicate、先 rewirePortsAfterResize 再 reattach，并展开 anchorFollowHosts（去重自身）', () => {
    const dupReset = vi.spyOn(h.services.duplicate, 'reset');
    const reattach = vi.spyOn(h.ia.lineService, 'reattach').mockImplementation(() => {});

    h.registerWidget({
      id: 'lifeline-host',
      type: 'LIFELINE',
      rect: { x: 100, y: 0, width: 80, height: 100 },
      rotation: 0,
      getAxisAnchor: (geom) => {
        const r = geom?.rect ?? { x: 100, y: 0, width: 80, height: 100 };
        return { x: r.x + r.width / 2, top: r.y, bottom: r.y + r.height };
      },
      anchorFollowHosts: () => ['lifeline-host', 'follow-target'],
    });
    h.registerWidget({
      id: 'follow-target',
      type: 'SHAPE',
      rect: { x: 300, y: 40, width: 60, height: 40 },
      rotation: 0,
    });
    const { modelUpdate: lineUpdate } = h.registerWidget({
      id: 'anchored-line',
      type: 'LINE',
      rect: { x: 0, y: 0, width: 0, height: 0 },
      rotation: 0,
      extra: {
        startNodeId: 'lifeline-host',
        startPort: 0.5,
        endNodeId: null,
      },
    });

    const start: IRect = { x: 100, y: 0, width: 80, height: 100 };
    const next: IRect = { x: 100, y: 0, width: 80, height: 200 };
    (
      h.ia.rectEditor as unknown as {
        resizeCommittedSubject: Subject<{ id: string; next: IRect; start: IRect }>;
      }
    ).resizeCommittedSubject.next({ id: 'lifeline-host', next, start });

    expect(dupReset).toHaveBeenCalledTimes(1);
    // 轴高从 100 拉到 200，原 y=50（port=0.5）在新轴上应重写为 port=0.25，且早于 reattach 写入
    expect(lineUpdate).toHaveBeenCalledWith({ startPort: 0.25 });
    expect(lineUpdate.mock.invocationCallOrder[0]!).toBeLessThan(
      reattach.mock.invocationCallOrder[0]!,
    );
    expect(reattach).toHaveBeenCalledTimes(2);
    expect(reattach).toHaveBeenNthCalledWith(1, 'lifeline-host', { rect: next, rotation: 0 });
    expect(reattach).toHaveBeenNthCalledWith(2, 'follow-target', {
      rect: { x: 300, y: 40, width: 60, height: 40 },
      rotation: 0,
    });
  });

  it('onRotateCommitted：重置 duplicate，并以手势传入的 theta 参数（而非 vm 旧 rotation）调 reattach', () => {
    const dupReset = vi.spyOn(h.services.duplicate, 'reset');
    const reattach = vi.spyOn(h.ia.lineService, 'reattach').mockImplementation(() => {});

    h.registerWidget({
      id: 'rot-shape',
      type: 'SHAPE',
      rect: { x: 50, y: 60, width: 100, height: 50 },
      rotation: 0.1,
    });

    (
      h.ia.rectEditor as unknown as {
        rotateCommittedSubject: Subject<{ id: string; theta: number }>;
      }
    ).rotateCommittedSubject.next({ id: 'rot-shape', theta: 1.25 });

    expect(dupReset).toHaveBeenCalledTimes(1);
    expect(reattach).toHaveBeenCalledTimes(1);
    expect(reattach).toHaveBeenCalledWith('rot-shape', {
      rect: { x: 50, y: 60, width: 100, height: 50 },
      rotation: 1.25,
    });
  });
});
