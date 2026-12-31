import { BehaviorSubject, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Container, Graphics } from 'pixi.js';
import { SelectorService } from '../../../platform/selector/selectorService';
import { SELECTION_RADIUS } from '../../../common/selectionStyle';
import { SelectorClonePreview } from '../../../platform/selector/selectorClonePreview';

/**
 * Alt+拖拽克隆编排（docs/03-render-and-interaction/selection-and-transform.md）：
 * 拖拽期零 Yjs 写、原件不动、松手只调克隆钩子、取消零残留；
 * 同时锁 Alt+点击的延迟拆组与普通拖拽回归。
 */

interface IVm {
  id: string;
  type: string;
  rect: { x: number; y: number; width: number; height: number };
  root: { rotation: number };
  getLocalRect(): { x: number; y: number; width: number; height: number };
  getBounds(): { x: number; y: number; width: number; height: number };
  applyDragPreview: ReturnType<typeof vi.fn>;
  commitDrag: ReturnType<typeof vi.fn>;
  onSelected$: BehaviorSubject<boolean>;
  onStateChanged$: Subject<unknown>;
}

function vm(id: string, rect: IVm['rect'], type = 'SHAPE'): IVm {
  return {
    id,
    type,
    rect,
    root: { rotation: 0 },
    getLocalRect: () => ({ ...rect }),
    getBounds: () => ({ ...rect }),
    applyDragPreview: vi.fn(),
    commitDrag: vi.fn(),
    onSelected$: new BehaviorSubject(false),
    onStateChanged$: new Subject(),
  };
}

function makeHarness(vms: IVm[]) {
  let pressed = vms[0]!;
  const handlers: Record<string, ((e: unknown) => void) | undefined> = {};
  const layerChildren: Graphics[] = [];
  const transact = vi.fn((fn: () => void) => fn());
  const stopCapturing = vi.fn();
  const selector = new SelectorService(
    {
      viewport: {
        optionLayer: { addChild: (c: Graphics) => layerChildren.push(c) },
        vpScale$: { value: 1 },
        registerGlobalEventListener: (_mode: string, h: Record<string, (e: unknown) => void>) => {
          Object.assign(handlers, h);
        },
      } as never,
      vmEngine: {
        getAllVms: () => vms,
        getVmById: (id: string) => vms.find((v) => v.id === id),
        getVmByPoint: () => [pressed],
        getVmByRect: () => vms,
      } as never,
      engine: {
        onModelCreated$: new Subject(),
        onModelRemoved$: new Subject(),
        transact,
        removeByIds: vi.fn(),
      } as never,
      history: { stopCapturing } as never,
    },
    {
      refLine: {
        snapForDrag: vi.fn((_r: unknown, dx: number, dy: number) => ({
          dx,
          dy,
          matchedV: [],
          matchedH: [],
        })),
        snapForResize: vi.fn((rect: unknown) => ({ rect, matchedV: [], matchedH: [] })),
        hideMatches: vi.fn(),
      } as never,
    },
  );
  selector.initialize();
  const cloneHook = vi.fn();
  selector.cloneDragCommitted$.subscribe(({ ids, dx, dy }) => cloneHook(ids, dx, dy));
  const evt = (x: number, y: number, altKey = false): unknown => ({
    world: { x, y, clone: () => ({ x, y }) },
    screen: { x, y },
    shiftKey: false,
    metaKey: false,
    ctrlKey: false,
    altKey,
    raw: { x, y },
  });
  return {
    selector,
    cloneHook,
    transact,
    stopCapturing,
    handlers: () => handlers,
    evt,
    layerChildren,
    setPressed: (v: IVm) => (pressed = v),
  };
}

describe('Alt+拖拽克隆编排', () => {
  it('拖拽期零写库、原件不位移；松手只调克隆钩子（末帧吸附位移）', () => {
    const v = vm('w1', { x: 100, y: 100, width: 50, height: 50 });
    const h = makeHarness([v]);
    h.selector.setSelected(['w1']);

    h.handlers().onPointerDown?.(h.evt(125, 125, true));
    h.handlers().onPointerMove?.(h.evt(225, 175, true));
    expect(h.transact).not.toHaveBeenCalled();
    expect(v.commitDrag).not.toHaveBeenCalled();
    // 克隆态只允许 (0,0) 的复位预览，不得把原件拖到新位置
    const nonzero = v.applyDragPreview.mock.calls.some(
      (c) => (c[1] as number) !== 0 || (c[2] as number) !== 0,
    );
    expect(nonzero).toBe(false);
    expect(h.layerChildren[1]!.visible).toBe(true);
    expect(h.stopCapturing).not.toHaveBeenCalled();

    h.handlers().onPointerUp?.(h.evt(225, 175, true));
    expect(h.cloneHook).toHaveBeenCalledWith(['w1'], 100, 50);
    expect(v.commitDrag).not.toHaveBeenCalled();
    expect(h.transact).not.toHaveBeenCalled();
    expect(h.layerChildren[1]!.visible).toBe(false);
  });

  it('取消（pointercancel）：清虚影、原件复位、零写库零残留', () => {
    const v = vm('w1', { x: 100, y: 100, width: 50, height: 50 });
    const h = makeHarness([v]);
    h.selector.setSelected(['w1']);
    h.handlers().onPointerDown?.(h.evt(125, 125, true));
    h.handlers().onPointerMove?.(h.evt(225, 175, true));
    expect(h.layerChildren[1]!.visible).toBe(true);

    h.handlers().onPointerCancel?.(h.evt(225, 175, true));
    expect(h.layerChildren[1]!.visible).toBe(false);
    expect(h.cloneHook).not.toHaveBeenCalled();
    expect(h.transact).not.toHaveBeenCalled();
    const last = v.applyDragPreview.mock.calls.at(-1)!;
    expect(last[1]).toBe(0);
    expect(last[2]).toBe(0);
  });

  it('拖动中松开 Alt：回落普通移动预览并正常落库', () => {
    const v = vm('w1', { x: 100, y: 100, width: 50, height: 50 });
    const h = makeHarness([v]);
    h.selector.setSelected(['w1']);
    h.handlers().onPointerDown?.(h.evt(125, 125, true));
    h.handlers().onPointerMove?.(h.evt(225, 175, true));
    expect(h.layerChildren[1]!.visible).toBe(true);

    h.handlers().onPointerMove?.(h.evt(225, 175, false));
    expect(h.layerChildren[1]!.visible).toBe(false);
    const last = v.applyDragPreview.mock.calls.at(-1)!;
    expect(last[1]).toBe(100);
    expect(last[2]).toBe(50);

    h.handlers().onPointerUp?.(h.evt(225, 175, false));
    expect(h.transact).toHaveBeenCalledTimes(1);
    expect(v.commitDrag).toHaveBeenCalledTimes(1);
    expect(h.cloneHook).not.toHaveBeenCalled();
  });

  it('无 Alt 起拖 → 途中按下 Alt：原件复位、虚影可见、松手走克隆', () => {
    const v = vm('w1', { x: 100, y: 100, width: 50, height: 50 });
    const h = makeHarness([v]);
    h.selector.setSelected(['w1']);

    h.handlers().onPointerDown?.(h.evt(125, 125, false));
    h.handlers().onPointerMove?.(h.evt(175, 145, false)); // 普通移动预览 dx 50/dy 20
    expect(v.applyDragPreview.mock.calls.at(-1)![1]).toBe(50);

    h.handlers().onPointerMove?.(h.evt(225, 175, true)); // 途中 Alt：复位并出虚影
    expect(h.layerChildren[1]!.visible).toBe(true);
    const last = v.applyDragPreview.mock.calls.at(-1)!;
    expect(last[1]).toBe(0);
    expect(last[2]).toBe(0);

    h.handlers().onPointerUp?.(h.evt(225, 175, true));
    expect(h.cloneHook).toHaveBeenCalledWith(['w1'], 100, 50);
    expect(v.commitDrag).not.toHaveBeenCalled();
    expect(h.transact).not.toHaveBeenCalled();
  });

  it('Alt+点击已选组：未拖动才降为单体直选，且不触发单击编辑', () => {
    const a = vm('w1', { x: 100, y: 100, width: 50, height: 50 });
    const b = vm('w2', { x: 200, y: 100, width: 50, height: 50 });
    const h = makeHarness([a, b]);
    h.setPressed(a);
    const activate = vi.fn();
    h.selector.activated$.subscribe(activate);
    h.selector.setSelected(['w1', 'w2']);

    h.handlers().onPointerDown?.(h.evt(125, 125, true));
    expect(h.selector.selected$.value).toEqual(['w1', 'w2']); // 按下不拆组
    h.handlers().onPointerUp?.(h.evt(125, 125, true));
    expect(h.selector.selected$.value).toEqual(['w1']);
    expect(activate).not.toHaveBeenCalled();
    expect(h.cloneHook).not.toHaveBeenCalled();
  });

  it('Alt+点击未选中件：原直选单体语义，未拖动不克隆', () => {
    const a = vm('w1', { x: 100, y: 100, width: 50, height: 50 });
    const b = vm('w2', { x: 200, y: 100, width: 50, height: 50 });
    const h = makeHarness([a, b]);
    h.setPressed(b);
    h.selector.setSelected(['w1']);

    h.handlers().onPointerDown?.(h.evt(225, 125, true));
    expect(h.selector.selected$.value).toEqual(['w2']);
    h.handlers().onPointerUp?.(h.evt(225, 125, true));
    expect(h.selector.selected$.value).toEqual(['w2']);
    expect(h.cloneHook).not.toHaveBeenCalled();
    expect(h.transact).not.toHaveBeenCalled();
  });

  it('普通拖拽（无 Alt）：仍单事务落库，不进入克隆', () => {
    const v = vm('w1', { x: 100, y: 100, width: 50, height: 50 });
    const h = makeHarness([v]);
    h.selector.setSelected(['w1']);
    h.handlers().onPointerDown?.(h.evt(125, 125, false));
    h.handlers().onPointerMove?.(h.evt(225, 175, false));
    h.handlers().onPointerUp?.(h.evt(225, 175, false));
    expect(h.transact).toHaveBeenCalledTimes(1);
    expect(v.commitDrag).toHaveBeenCalledWith({ x: 100, y: 100, width: 50, height: 50 }, 100, 50);
    expect(h.cloneHook).not.toHaveBeenCalled();
  });
});

describe('SelectorClonePreview 绘制', () => {
  it('矩形画圆角虚影、旋转件画四边形，hide 收起', () => {
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const poly = vi.spyOn(Graphics.prototype, 'poly');
    const layer = new Container();
    const preview = new SelectorClonePreview(layer, () => 1);

    preview.show([{ rect: { x: 0, y: 0, width: 10, height: 10 }, rotation: 0 }], 5, 5);
    expect(preview.visible).toBe(true);
    expect(roundRect).toHaveBeenCalledWith(5, 5, 10, 10, SELECTION_RADIUS);
    expect(poly).not.toHaveBeenCalled();

    preview.show([{ rect: { x: 0, y: 0, width: 10, height: 10 }, rotation: Math.PI / 2 }], 5, 5);
    expect(poly).toHaveBeenCalledTimes(1);
    preview.hide();
    expect(preview.visible).toBe(false);
    vi.restoreAllMocks();
  });
});
