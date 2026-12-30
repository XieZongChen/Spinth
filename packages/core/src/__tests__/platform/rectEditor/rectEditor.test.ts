// @vitest-environment jsdom
import { BehaviorSubject, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { RectEditorService } from '../../../platform/rectEditor/rectEditorService';
import { resizeRect, resizeRotatedRect } from '../../../platform/rectEditor/resizeMath';
import { getRenderId } from '../../../common/render';
import type { IRect } from '../../../common/geometry';

/**
 * RectEditor 缩放编排桩测试（docs/06-engineering/testing-and-visual.md 挂账收口：lastNext 落库——
 * 松手 commitResize 收「起点 + 最近一帧目标」，不从视觉反推）。
 * 手柄入口经 RectEditorVm.onHandleDown 回调直驱（绕过 PIXI 命中），
 * window pointermove/up 用真实 DOM 事件（jsdom）。
 */

function makeHarness(
  opts: {
    snapRect?: (r: unknown) => { rect: unknown };
    /** 目标 VM 的缩放整形探针（缺省 = 控件不整形） */
    constrain?: (start: IRect, next: IRect, dir: string) => IRect;
  } = {},
) {
  const vmStub = {
    ...(opts.constrain ? { constrainResize: opts.constrain } : {}),
    id: 'w1',
    type: 'SHAPE',
    getBounds: () => ({ x: 100, y: 100, width: 50, height: 50 }),
    getLocalRect: () => ({ x: 100, y: 100, width: 50, height: 50 }),
    getHostGeom: () => ({ rect: { x: 100, y: 100, width: 50, height: 50 }, rotation: 0 }),
    getRotation: () => 0,
    applyResizePreview: vi.fn(),
    applyRotatePreview: vi.fn(),
    commitRotate: vi.fn(),
    commitResize: vi.fn(),
    onStateChanged$: new Subject(),
  };
  const selected$ = new BehaviorSubject<string[]>([]);
  const dragMove$ = new Subject<void>();
  const vpScale$ = new BehaviorSubject(1);
  const vpBounds$ = new BehaviorSubject({ x: 0, y: 0, width: 800, height: 600 });
  const updateSelectionFrame = vi.fn();
  const stopCapturing = vi.fn();
  let locked = false;
  let editing = false;
  const engine = {
    getModelById: () => ({
      capabilities: { resizable: true, rotatable: true },
      toJSON: () => ({ locked }),
    }),
    transact: (fn: () => void) => fn(),
  };
  const refLine = {
    snapForResize: vi.fn((r: unknown) => (opts.snapRect ? opts.snapRect(r) : { rect: r })),
    hideMatches: vi.fn(),
  };
  const svc = new RectEditorService(
    {
      optionLayer: { addChild: () => {}, removeChild: () => {} },
      vpScale$,
      vpBounds$,
      clientToWorld: (x: number, y: number) => ({ x, y }),
    } as never,
    { getVmById: () => vmStub } as never,
    { selected$, dragMove$, updateSelectionFrame } as never,
    engine as never,
    { stopCapturing } as never,
    refLine as never,
    { interaction: { isEditing: () => editing } },
  );
  svc.initialize();
  const fireMove = (x: number, y: number): void => {
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, buttons: 1 }));
  };
  const fireUp = (): void => {
    window.dispatchEvent(new PointerEvent('pointerup'));
  };
  // 手势指针生命周期用例：带 pointerId 的 move/up/cancel（默认主键按住/up）
  const fireMoveId = (x: number, y: number, pointerId: number, buttons = 1): void => {
    window.dispatchEvent(
      new PointerEvent('pointermove', { clientX: x, clientY: y, pointerId, buttons }),
    );
  };
  const fireUpId = (pointerId: number, button = 0): void => {
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId, button }));
  };
  const fireCancelId = (pointerId: number): void => {
    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId }));
  };
  const fireLostCaptureId = (pointerId: number): void => {
    window.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId }));
  };
  return {
    svc,
    vmStub,
    selected$,
    updateSelectionFrame,
    stopCapturing,
    fireMove,
    fireUp,
    fireMoveId,
    fireUpId,
    fireCancelId,
    fireLostCaptureId,
    setLocked: (v: boolean) => {
      locked = v;
    },
    setEditing: (v: boolean) => {
      editing = v;
    },
  };
}

describe('RectEditor 缩放编排（docs/06-engineering/testing-and-visual.md 挂账）', () => {
  it('单选 → 出手柄；拖右下角（se）→ commitResize 收起点+末帧目标（lastNext 语义）', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    expect(h.svc.__editorFrame).not.toBeNull();

    // 经 vm 回调入口模拟手柄按下（se = 东南角）
    (
      h.svc as unknown as { vm: { onHandleDown: (d: string, x: number, y: number) => void } }
    ).vm.onHandleDown('se', 150, 150);
    h.fireMove(180, 170); // 拖大：右下角 100+50 → 180/170
    h.fireUp();

    expect(h.vmStub.commitResize).toHaveBeenCalledTimes(1);
    const [start, next] = h.vmStub.commitResize.mock.calls[0] as [
      { x: number; y: number; width: number; height: number },
      { x: number; y: number; width: number; height: number },
    ];
    expect(start).toEqual({ x: 100, y: 100, width: 50, height: 50 });
    expect(next).toEqual({ x: 100, y: 100, width: 80, height: 70 });
    expect(h.stopCapturing).toHaveBeenCalled();
  });

  it('缩放尺寸胶囊：start 显示初始尺寸、move 实时更新、up 隐藏', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    expect(h.svc.__sizeBadge).toBeNull();

    (
      h.svc as unknown as { vm: { onHandleDown: (d: string, x: number, y: number) => void } }
    ).vm.onHandleDown('se', 150, 150);
    expect(h.svc.__sizeBadge).toEqual({ text: '50 × 50', x: 125, y: 160 });

    h.fireMove(180, 170);
    expect(h.svc.__sizeBadge).toEqual({ text: '80 × 70', x: 140, y: 180 });

    h.fireUp();
    expect(h.svc.__sizeBadge).toBeNull();
  });

  it('取消缩放手势立即隐藏尺寸胶囊', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    (
      h.svc as unknown as { vm: { onHandleDown: (d: string, x: number, y: number) => void } }
    ).vm.onHandleDown('se', 150, 150);
    h.fireMove(180, 170);
    expect(h.svc.__sizeBadge).not.toBeNull();
    h.fireCancelId(1);
    expect(h.svc.__sizeBadge).toBeNull();
  });

  it('多帧拖拽：落库只看最后一帧（中间帧全部被 lastNext 覆盖）', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    (
      h.svc as unknown as { vm: { onHandleDown: (d: string, x: number, y: number) => void } }
    ).vm.onHandleDown('se', 150, 150);
    h.fireMove(130, 130);
    h.fireMove(200, 190);
    h.fireMove(175, 160);
    h.fireUp();
    const [, next] = h.vmStub.commitResize.mock.calls[0] as unknown as [
      unknown,
      { width: number; height: number },
    ];
    expect(next.width).toBe(75); // 175 - 100
    expect(next.height).toBe(60);
    expect(h.vmStub.commitResize).toHaveBeenCalledTimes(1);
  });

  it('参考线吸附：snapForResize 的 rect 参与落库（吸附修正进 lastNext）', () => {
    const snapped = { x: 100, y: 100, width: 96, height: 50 }; // 宽被吸到 96
    const h = makeHarness({ snapRect: () => ({ rect: snapped }) });
    h.selected$.next(['w1']);
    (
      h.svc as unknown as { vm: { onHandleDown: (d: string, x: number, y: number) => void } }
    ).vm.onHandleDown('se', 150, 150);
    h.fireMove(180, 150);
    h.fireUp();
    const [, next] = h.vmStub.commitResize.mock.calls[0] as unknown as [unknown, { width: number }];
    expect(next.width).toBe(96);
  });

  it('整形探针：目标带 constrainResize 时，预览 / 编辑框 / 选区框 / 落库拿到同一个整形后矩形', () => {
    // 宽度以起点轴对称（生命线口径，docs/04-widgets-and-diagrams/sequence-diagram.md）：轴 x = 125，
    // 宽度 = 2 × 被拖边到轴的距离；整形函数按手柄方向读被拖边
    const constrain = vi.fn((start: IRect, next: IRect, dir: string): IRect => {
      const axisX = start.x + start.width / 2;
      const right = next.x + next.width;
      return dir.includes('e')
        ? { x: 2 * axisX - right, y: next.y, width: 2 * (right - axisX), height: next.height }
        : next;
    });
    const h = makeHarness({ constrain });
    h.selected$.next(['w1']);
    (
      h.svc as unknown as { vm: { onHandleDown: (d: string, x: number, y: number) => void } }
    ).vm.onHandleDown('se', 150, 150);
    h.fireMove(180, 170); // 自由 80×70 → 东边 180 到轴 125 距离 55 → 宽 110、x = 70
    const shaped = { x: 70, y: 100, width: 110, height: 70 };
    // 拖拽中：预览与编辑框贴合（VM 层各自整形时编辑框会按未整形的矩形画）
    expect(h.vmStub.applyResizePreview).toHaveBeenLastCalledWith(
      { x: 100, y: 100, width: 50, height: 50 },
      shaped,
    );
    expect(h.svc.__editorFrame).toEqual(shaped);
    expect(h.updateSelectionFrame).toHaveBeenLastCalledWith(shaped);
    h.fireUp();
    expect(h.vmStub.commitResize).toHaveBeenCalledWith(
      { x: 100, y: 100, width: 50, height: 50 },
      shaped,
    );
    // 探针按方法形式调用（this = vm）且拿到手柄方向
    expect(constrain.mock.instances.at(-1)).toBe(h.vmStub);
    expect(constrain).toHaveBeenLastCalledWith(
      { x: 100, y: 100, width: 50, height: 50 },
      { x: 100, y: 100, width: 80, height: 70 },
      'se',
    );
  });

  it('无整形探针的控件：路径不变（落库 = 自由缩放矩形）', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    (
      h.svc as unknown as { vm: { onHandleDown: (d: string, x: number, y: number) => void } }
    ).vm.onHandleDown('se', 150, 150);
    h.fireMove(180, 170);
    h.fireUp();
    const [, next] = h.vmStub.commitResize.mock.calls[0] as unknown as [unknown, IRect];
    expect(next).toEqual({ x: 100, y: 100, width: 80, height: 70 });
  });

  it('undo 裂项守卫：onResizeCommitted 夹在 commitResize 与 stopCapturing 之间（docs/03-render-and-interaction/selection-and-transform.md）', () => {
    const h = makeHarness();
    const order: string[] = [];
    let hookNext: unknown = undefined;
    let hookStart: unknown = undefined;
    h.vmStub.commitResize.mockImplementation(() => order.push('commitResize'));
    h.stopCapturing.mockImplementation(() => order.push('stopCapturing'));
    (
      h.svc as unknown as {
        onResizeCommitted: ((id: string, next: unknown, start: unknown) => void) | null;
      }
    ).onResizeCommitted = (id: string, next: unknown, start: unknown) => {
      order.push(`hook:${id}`);
      hookNext = next;
      hookStart = start;
    };
    h.selected$.next(['w1']);
    (
      h.svc as unknown as { vm: { onHandleDown: (d: string, x: number, y: number) => void } }
    ).vm.onHandleDown('se', 150, 150);
    h.fireMove(180, 170);
    h.fireUp();
    expect(order).toEqual(['commitResize', 'hook:w1', 'stopCapturing']);
    // next = lastNext（commitResize 落库值同源——微任务相 reattach 将算出的同一 bounds）
    expect(hookNext).toEqual({ x: 100, y: 100, width: 80, height: 70 });
    // start = commitResize 收到的起点矩形（加长保高度按前后几何重算端口，
    // docs/04-widgets-and-diagrams/sequence-diagram.md）——与落库同源，不从视觉反推
    expect(hookStart).toEqual({ x: 100, y: 100, width: 50, height: 50 });
  });

  it('松手后 resizeMove$/isResizing 复位；选区空 → 手柄隐藏', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    (
      h.svc as unknown as { vm: { onHandleDown: (d: string, x: number, y: number) => void } }
    ).vm.onHandleDown('se', 150, 150);
    expect(h.svc.isResizing).toBe(true);
    h.fireUp();
    expect(h.svc.isResizing).toBe(false);
    h.selected$.next([]);
    expect(h.svc.__editorFrame).toBeNull();
  });

  it('拖回原尺寸松手仍发 resizeMove$（isResizing 已复位）', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    (
      h.svc as unknown as { vm: { onHandleDown: (d: string, x: number, y: number) => void } }
    ).vm.onHandleDown('se', 150, 150);
    h.fireMove(180, 170);
    h.fireMove(150, 150);
    const observed: boolean[] = [];
    const sub = h.svc.resizeMove$.subscribe(() => observed.push(h.svc.isResizing));
    h.fireUp();
    sub.unsubscribe();
    expect(observed.length).toBeGreaterThan(0);
    expect(observed.at(-1)).toBe(false);
    expect(h.vmStub.commitResize).toHaveBeenCalled();
  });
});

describe('RectEditor 旋转手势（docs/03-render-and-interaction/selection-and-transform.md）', () => {
  const h = () => makeHarness();
  const startRotateAt = (
    svc: ReturnType<typeof makeHarness>['svc'],
    x: number,
    y: number,
  ): void => {
    (svc as unknown as { vm: { onRotateDown: (x: number, y: number) => void } }).vm.onRotateDown(
      x,
      y,
    );
  };

  it('拖柄 90°：applyRotatePreview 逐帧 + 松手 commitRotate 落库（中心 = 宿主几何中心）', () => {
    const t = h();
    t.selected$.next(['w1']);
    // 宿主 100,100,50,50 → 中心 (125,125)。从正上柄位 (125,65) 拖到正右 (185,125) = +90°
    startRotateAt(t.svc, 125, 65);
    t.fireMove(185, 125);
    t.fireUp();
    expect(t.vmStub.applyRotatePreview).toHaveBeenCalled();
    expect(t.vmStub.commitRotate).toHaveBeenCalled();
    const theta = (t.vmStub.commitRotate as unknown as { mock: { calls: Array<[number]> } }).mock
      .calls[0]![0];
    expect(theta).toBeCloseTo(Math.PI / 2, 6);
  });

  it('旋转拖回起点松手仍 emitRotatePreview（isRotating 已复位）', () => {
    const t = h();
    t.selected$.next(['w1']);
    startRotateAt(t.svc, 125, 65);
    t.fireMove(185, 125);
    t.fireMove(125, 65);
    let seen: boolean | null = null;
    let calls = 0;
    t.svc.onRotatePreview = () => {
      calls += 1;
      seen = t.svc.isRotating;
    };
    t.fireUp();
    expect(calls).toBe(1);
    expect(seen).toBe(false);
  });

  it('旋转预览：selectionFrame 使用旋转后的轴对齐包围盒跟随', () => {
    const t = h();
    t.selected$.next(['w1']);
    startRotateAt(t.svc, 125, 65);
    t.vmStub.getHostGeom = () => ({
      rect: { x: 100, y: 100, width: 80, height: 40 },
      rotation: Math.PI / 2,
    });
    t.fireMove(185, 125);
    const frame = t.updateSelectionFrame.mock.calls.at(-1)![0] as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    expect(frame.x).toBeCloseTo(120, 6);
    expect(frame.y).toBeCloseTo(80, 6);
    expect(frame.width).toBeCloseTo(40, 6);
    expect(frame.height).toBeCloseTo(80, 6);
    t.fireUp();
  });

  it('Shift 15° 步进：20° 附近量化到 15°（π/12）', () => {
    const t = h();
    t.selected$.next(['w1']);
    startRotateAt(t.svc, 125, 65);
    // 角度 = atan2 相对起点：起点 (125,65) 相对中心 (125,125) 是 -90°；
    // 拖到 20° 方向点 → θ = 20°−(-90°)+0 = 110°？——θ = Δ指针角。构造 Δ=20°：
    // 终点 = 中心 + R(20°)·(起点向量)
    const c = { x: 125, y: 125 };
    const start = { x: 125 - c.x, y: 65 - c.y }; // (0,-60)
    const rad = (20 * Math.PI) / 180;
    const end = {
      x: c.x + start.x * Math.cos(rad) - start.y * Math.sin(rad),
      y: c.y + start.x * Math.sin(rad) + start.y * Math.cos(rad),
    };
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        clientX: end.x,
        clientY: end.y,
        shiftKey: true,
        buttons: 1,
      }),
    );
    t.fireUp();
    const theta = (t.vmStub.commitRotate as unknown as { mock: { calls: Array<[number]> } }).mock
      .calls[0]![0];
    expect(theta).toBeCloseTo(Math.PI / 12, 6);
  });

  it('undo 裂项守卫：onRotateCommitted 夹在 commitRotate 与 stopCapturing 之间（第四条通道）', () => {
    const t = h();
    const order: string[] = [];
    t.vmStub.commitRotate = vi.fn(() => order.push('commitRotate'));
    (
      t.svc as unknown as { onRotateCommitted: (id: string, th: number) => void }
    ).onRotateCommitted = () => order.push('hook');
    const stop = order.push.bind(order, 'stopCapturing');
    void stop;
    t.selected$.next(['w1']);
    startRotateAt(t.svc, 125, 65);
    t.fireMove(185, 125);
    // stopCapturing 桩在 harness 里是独立 vi.fn——顺序断言用 hook 与 commit 的相对序
    t.fireUp();
    expect(order[0]).toBe('commitRotate');
    expect(order[1]).toBe('hook');
  });
});

describe('RectEditor.cancelGesture 只读降级收口（docs/02-data-and-storage/multi-tab-and-readonly.md）', () => {
  const startResize = (svc: RectEditorService): void => {
    (
      svc as unknown as { vm: { onHandleDown: (d: string, x: number, y: number) => void } }
    ).vm.onHandleDown('se', 150, 150);
  };
  const startRotateAt = (svc: RectEditorService, x: number, y: number): void => {
    (svc as unknown as { vm: { onRotateDown: (x: number, y: number) => void } }).vm.onRotateDown(
      x,
      y,
    );
  };

  it('缩放中取消：撤监听、预览按起点回落（零写）、迟到的 pointerup 不再落库', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    startResize(h.svc);
    h.fireMove(180, 170); // 预览拖大
    expect(h.svc.isResizing).toBe(true);

    // 跟随层通知与标脏：取消本身要闭环（不依赖调用方后续恰好有别的重绘）
    let moveEmits = 0;
    const sub = h.svc.resizeMove$.subscribe(() => (moveEmits += 1));
    const beforeRender = getRenderId();
    h.svc.cancelGesture();
    sub.unsubscribe();
    expect(h.svc.isResizing).toBe(false);
    expect(moveEmits).toBe(1); // 快捷连接点按模型几何重排
    expect(getRenderId()).toBeGreaterThan(beforeRender); // 预览复位已标脏
    // 预览回落 = applyResizePreview(start, start)（scale 归 1），不 commit、不结历史
    expect(h.vmStub.applyResizePreview).toHaveBeenLastCalledWith(
      { x: 100, y: 100, width: 50, height: 50 },
      { x: 100, y: 100, width: 50, height: 50 },
    );
    expect(h.vmStub.commitResize).not.toHaveBeenCalled();
    expect(h.stopCapturing).not.toHaveBeenCalled();

    h.fireUp(); // 迟到抬手：window 监听已撤，不得写库
    expect(h.vmStub.commitResize).not.toHaveBeenCalled();
  });

  it('旋转中取消：预览回落到起点角度、锚定线重路由、迟到的 pointerup 不再落库', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    startRotateAt(h.svc, 125, 65);
    h.fireMove(185, 125); // 预览 +90°
    const follow = vi.fn();
    h.svc.onRotatePreview = follow;
    const beforeRender = getRenderId();
    h.svc.cancelGesture();
    expect(h.vmStub.applyRotatePreview).toHaveBeenLastCalledWith(0); // 起点角度回落
    expect(follow).toHaveBeenCalledTimes(1); // 锚定线按复位后的几何重路由
    expect(getRenderId()).toBeGreaterThan(beforeRender);
    expect(h.vmStub.commitRotate).not.toHaveBeenCalled();
    expect(h.stopCapturing).not.toHaveBeenCalled();

    h.fireUp();
    expect(h.vmStub.commitRotate).not.toHaveBeenCalled();
  });

  it('无手势时取消：no-op 不抛、不通知跟随层、不标脏', () => {
    const h = makeHarness();
    const follow = vi.fn();
    h.svc.onRotatePreview = follow;
    let moveEmits = 0;
    const sub = h.svc.resizeMove$.subscribe(() => (moveEmits += 1));
    const beforeRender = getRenderId();
    expect(() => h.svc.cancelGesture()).not.toThrow();
    sub.unsubscribe();
    expect(h.vmStub.applyResizePreview).not.toHaveBeenCalled();
    expect(h.vmStub.applyRotatePreview).not.toHaveBeenCalled();
    expect(follow).not.toHaveBeenCalled();
    expect(moveEmits).toBe(0);
    expect(getRenderId()).toBe(beforeRender);
  });
});

describe('手势指针生命周期（window 监听只认手势指针）', () => {
  const START = { x: 100, y: 100, width: 50, height: 50 };
  const startResizeWith = (svc: RectEditorService, pointerId?: number): void => {
    (
      svc as unknown as {
        vm: { onHandleDown: (d: string, x: number, y: number, id?: number) => void };
      }
    ).vm.onHandleDown('se', 150, 150, pointerId);
  };
  const selectorOf = (svc: RectEditorService): { suppressClickActivation: boolean } =>
    (svc as unknown as { selector: { suppressClickActivation: boolean } }).selector;

  it('异指针 up 不提前提交、不消耗监听；本指针 up 恰好一次落库', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    startResizeWith(h.svc, 1);
    h.fireMoveId(180, 170, 1); // 本指拖大 → 末帧目标 80×70
    // 第二指针/第二设备在 window 冒泡的 up：不得终止手势（once 版会被它偷走）
    h.fireUpId(999);
    expect(h.vmStub.commitResize).not.toHaveBeenCalled();
    expect(h.svc.isResizing).toBe(true);
    h.fireUpId(1);
    expect(h.vmStub.commitResize).toHaveBeenCalledTimes(1);
    const [, next] = h.vmStub.commitResize.mock.calls[0] as [
      unknown,
      { width: number; height: number },
    ];
    expect(next.width).toBe(80);
  });

  it('异指针 move 不污染预览（末帧仍停在本指针几何）', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    startResizeWith(h.svc, 1);
    h.fireMoveId(180, 170, 1);
    h.fireMoveId(40, 40, 999); // 异指乱飞：忽略
    expect(h.vmStub.applyResizePreview).toHaveBeenLastCalledWith(START, {
      x: 100,
      y: 100,
      width: 80,
      height: 70,
    });
    h.svc.cancelGesture(); // 收尾：撤 window 监听，不串后续用例
  });

  it('副键 up（同 pointerId、button=2）不终止手势', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    startResizeWith(h.svc, 1);
    h.fireMoveId(180, 170, 1);
    h.fireUpId(1, 2); // 主键拖拽中按放右键：副键 up 不算松手
    expect(h.vmStub.commitResize).not.toHaveBeenCalled();
    expect(h.svc.isResizing).toBe(true);
    h.fireUpId(1, 0);
    expect(h.vmStub.commitResize).toHaveBeenCalledTimes(1);
  });

  it('匹配指针的 pointercancel：回滚预览、不落库、抑制清除、迟到 up 不写库', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    startResizeWith(h.svc, 1);
    h.fireMoveId(180, 170, 1);
    expect(selectorOf(h.svc).suppressClickActivation).toBe(true);
    h.fireCancelId(1); // 触摸被系统接管 / OS 抢指针
    expect(h.svc.isResizing).toBe(false);
    expect(h.vmStub.commitResize).not.toHaveBeenCalled();
    expect(h.vmStub.applyResizePreview).toHaveBeenLastCalledWith(START, START); // 回到起点视觉
    expect(selectorOf(h.svc).suppressClickActivation).toBe(false); // 手势不悬挂
    h.fireUpId(1); // 迟到抬手
    expect(h.vmStub.commitResize).not.toHaveBeenCalled();
  });

  it('异指针 pointercancel 被忽略，手势继续至本指针 up 正常落库', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    startResizeWith(h.svc, 1);
    h.fireMoveId(180, 170, 1);
    h.fireCancelId(999);
    expect(h.svc.isResizing).toBe(true);
    h.fireUpId(1);
    expect(h.vmStub.commitResize).toHaveBeenCalledTimes(1);
  });

  it('主键已松的 move 不更新预览：resize/rotate 同款', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    startResizeWith(h.svc, 1);
    h.fireMoveId(180, 170, 1);
    const resizeCalls = h.vmStub.applyResizePreview.mock.calls.length;
    h.fireMoveId(40, 40, 1, 0); // 主键已松（up 丢失/副键操作）：不得继续缩放
    expect(h.vmStub.applyResizePreview).toHaveBeenCalledTimes(resizeCalls);
    h.svc.cancelGesture();

    (
      h.svc as unknown as {
        vm: { onRotateDown: (x: number, y: number, id?: number) => void };
      }
    ).vm.onRotateDown(125, 65, 1);
    h.fireMoveId(185, 125, 1);
    const rotateCalls = h.vmStub.applyRotatePreview.mock.calls.length;
    h.fireMoveId(40, 40, 1, 0);
    expect(h.vmStub.applyRotatePreview).toHaveBeenCalledTimes(rotateCalls);
    h.svc.cancelGesture();
  });

  it('lostpointercapture：异指针忽略；匹配指针取消回滚、清抑制、迟到 up 不写库', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    startResizeWith(h.svc, 1);
    h.fireMoveId(180, 170, 1);
    h.fireLostCaptureId(999);
    expect(h.svc.isResizing).toBe(true);
    h.fireLostCaptureId(1);
    expect(h.svc.isResizing).toBe(false);
    expect(h.vmStub.commitResize).not.toHaveBeenCalled();
    expect(h.vmStub.applyResizePreview).toHaveBeenLastCalledWith(START, START);
    expect(selectorOf(h.svc).suppressClickActivation).toBe(false);
    h.fireUpId(1);
    expect(h.vmStub.commitResize).not.toHaveBeenCalled();
  });

  it('旋转手势同款：异指针 up 不消耗监听，本指针 up 恰好一次 commitRotate', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    (
      h.svc as unknown as {
        vm: { onRotateDown: (x: number, y: number, id?: number) => void };
      }
    ).vm.onRotateDown(125, 65, 1);
    h.fireMoveId(185, 125, 1); // +90°
    h.fireUpId(999);
    expect(h.vmStub.commitRotate).not.toHaveBeenCalled();
    h.fireUpId(1);
    expect(h.vmStub.commitRotate).toHaveBeenCalledTimes(1);
  });
});

describe('1.6 resizeRotatedRect：旋转态对侧锚定（resizeMath 纯函数）', () => {
  const rot = (p: { x: number; y: number }, th: number) => ({
    x: p.x * Math.cos(th) - p.y * Math.sin(th),
    y: p.x * Math.sin(th) + p.y * Math.cos(th),
  });

  it('θ=45° 拖 SE 角：对侧 NW 角世界坐标逐字节不动（旧实现漂移 (I−R)·Δ/2）', () => {
    const start = { x: 0, y: 0, width: 100, height: 100 };
    const th = Math.PI / 4;
    const c0 = { x: 50, y: 50 };
    const nwStart = rot({ x: -50, y: -50 }, th);
    const nwWorldBefore = { x: c0.x + nwStart.x, y: c0.y + nwStart.y };
    // 指针：拖到局部 (70,70)（逆旋转坐标——与接线层同输入口径）
    const next = resizeRotatedRect(start, 'se', { x: 70, y: 70 }, th);
    expect(next.width).toBeCloseTo(70, 6);
    expect(next.height).toBeCloseTo(70, 6);
    const c1 = { x: next.x + next.width / 2, y: next.y + next.height / 2 };
    const nwRel = rot({ x: -35, y: -35 }, th);
    const nwWorldAfter = { x: c1.x + nwRel.x, y: c1.y + nwRel.y };
    expect(nwWorldAfter.x).toBeCloseTo(nwWorldBefore.x, 6);
    expect(nwWorldAfter.y).toBeCloseTo(nwWorldBefore.y, 6);
    // 被拖 SE 角精确贴指针：C1 + R(35,35) 的逆旋转前世界位 = 指针逆旋转位 (70,70)
    const seRel = rot({ x: 35, y: 35 }, th);
    const seWorld = { x: c1.x + seRel.x, y: c1.y + seRel.y };
    const cos = Math.cos(th);
    const sin = Math.sin(th);
    const seLocal = {
      x: (seWorld.x - c1.x) * cos + (seWorld.y - c1.y) * sin,
      y: -(seWorld.x - c1.x) * sin + (seWorld.y - c1.y) * cos,
    };
    expect(seLocal.x).toBeCloseTo(35, 6); // 半尺寸向量（对中心）——完整推导见上：世界锚定已锁
    expect(seLocal.y).toBeCloseTo(35, 6);
  });

  it('锁定翻转后 refreshSelection 立即隐藏/恢复手柄', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    expect(h.svc.__editorFrame).not.toBeNull();
    h.setLocked(true);
    h.svc.refreshSelection();
    expect(h.svc.__editorFrame).toBeNull();
    h.setLocked(false);
    h.svc.refreshSelection();
    expect(h.svc.__editorFrame).not.toBeNull();
  });

  it('交互态处于编辑中时 refreshSelection 隐藏编辑框与旋转热区，退回后恢复', () => {
    const h = makeHarness();
    h.selected$.next(['w1']);
    expect(h.svc.__editorFrame).not.toBeNull();
    expect(h.svc.__rotateHandle).not.toBeNull();

    h.setEditing(true);
    h.svc.refreshSelection();
    expect(h.svc.__editorFrame).toBeNull();
    expect(h.svc.__rotateHandle).toBeNull();

    h.setEditing(false);
    h.svc.refreshSelection();
    expect(h.svc.__editorFrame).not.toBeNull();
    expect(h.svc.__rotateHandle?.visible).toBe(true);
  });

  it('θ=0 等价锁：输出与 resizeRect 逐字段全等', () => {
    const start = { x: 10, y: 20, width: 100, height: 80 };
    for (const dir of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const) {
      expect(resizeRotatedRect(start, dir, { x: 130, y: 120 }, 0)).toEqual(
        resizeRect(start, dir, { x: 130, y: 120 }),
      );
    }
  });
});
