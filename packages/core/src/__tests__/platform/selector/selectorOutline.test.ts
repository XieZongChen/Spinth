import { BehaviorSubject, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Graphics } from 'pixi.js';
import { SelectorService } from '../../../platform/selector/selectorService';
import type { IPoint, IRect } from '../../../common/geometry';

/**
 * 选区蒙层按探针分发（docs/04-widgets-and-diagrams/sequence-diagram.md）：单选件实现了
 * getSelectionOutline 时蒙层画轮廓而不是 bbox 圆角框；跟随时的目标矩形交回探针现算
 * （以方法形式调用，this = vm）；无探针 / 多选仍是 union 圆角框。真 SelectorService +
 * 真 SelectionVm（mindDragWiring 同款夹具），画了什么用 Graphics 原型 spy 读回。
 */

/** ┬ 形轮廓：头区 (r.x, r.y, r.width, 36) ∪ 轴带（中线 ± 6，自头区底边到底边） */
function outlineOf(r: IRect): IPoint[] {
  const mid = r.x + r.width / 2;
  const headBottom = r.y + 36;
  return [
    { x: r.x, y: r.y },
    { x: r.x + r.width, y: r.y },
    { x: r.x + r.width, y: headBottom },
    { x: mid + 6, y: headBottom },
    { x: mid + 6, y: r.y + r.height },
    { x: mid - 6, y: r.y + r.height },
    { x: mid - 6, y: headBottom },
    { x: r.x, y: headBottom },
  ];
}

const flat = (ps: IPoint[]): number[] => ps.flatMap((p) => [p.x, p.y]);

function stubVm(id: string, type: string, withOutline: boolean, rect: IRect) {
  return {
    id,
    type,
    root: { zOrder: 'a0' },
    getBounds: () => rect,
    getLocalRect: () => rect,
    hitTestPoint: () => true,
    hitTestRect: () => true,
    onStateChanged$: new Subject(),
    onSelected$: new BehaviorSubject(false),
    ...(withOutline
      ? { getSelectionOutline: vi.fn((r?: IRect): IPoint[] => outlineOf(r ?? rect)) }
      : {}),
  };
}

function makeSelector(vms: ReturnType<typeof stubVm>[]) {
  const layerChildren: Graphics[] = [];
  const selector = new SelectorService(
    {
      viewport: {
        optionLayer: { addChild: (c: Graphics) => layerChildren.push(c) },
        vpScale$: { value: 1 },
        registerGlobalEventListener: () => {},
      } as never,
      vmEngine: {
        getAllVms: () => vms,
        getVmById: (id: string) => vms.find((v) => v.id === id),
        getVmByPoint: () => [],
        getVmByRect: () => [],
      } as never,
      engine: {
        onModelCreated$: new Subject(),
        onModelRemoved$: new Subject(),
        transact: (fn: () => void) => fn(),
        removeByIds: vi.fn(),
      } as never,
      history: { stopCapturing: vi.fn() } as never,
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
  // layerChildren：[0] = SelectorVm（框选），[1] = 克隆虚影，[2] = SelectionVm（选区框）的 graphics
  return { selector, frame: layerChildren[2]! };
}

const BASE: IRect = { x: 0, y: 0, width: 100, height: 200 };

describe('选区蒙层按探针分发（docs/04-widgets-and-diagrams/sequence-diagram.md）', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('单选有轮廓探针的件：蒙层画轮廓多边形、不画 bbox 圆角框；选区框探针值仍是并集', () => {
    const poly = vi.spyOn(Graphics.prototype, 'poly');
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const vm = stubVm('l1', 'LIFELINE', true, BASE);
    const { selector, frame } = makeSelector([vm]);
    selector.setSelected(['l1']);
    expect(frame.visible).toBe(true);
    expect(roundRect).not.toHaveBeenCalled();
    expect(poly).toHaveBeenCalledTimes(1);
    expect(poly.mock.calls[0]![0]).toEqual(flat(outlineOf(BASE)));
    expect(selector.__selectionFrame).toEqual(BASE);
  });

  it('跟随（updateSelectionFrame）：目标矩形交回探针现算——以方法形式调用，this = vm', () => {
    const poly = vi.spyOn(Graphics.prototype, 'poly');
    const vm = stubVm('l1', 'LIFELINE', true, BASE);
    const { selector } = makeSelector([vm]);
    selector.setSelected(['l1']);
    const target: IRect = { x: 10, y: 20, width: 300, height: 50 };
    selector.updateSelectionFrame(target);
    const probe = vm.getSelectionOutline as ReturnType<typeof vi.fn>;
    expect(probe).toHaveBeenCalledTimes(2);
    expect(probe.mock.calls[1]![0]).toEqual(target);
    expect(probe.mock.instances[1]).toBe(vm);
    expect(poly.mock.calls[1]![0]).toEqual(flat(outlineOf(target)));
    expect(selector.__selectionFrame).toEqual(target);
  });

  it('无探针的件：蒙层仍是 bbox 圆角框', () => {
    const poly = vi.spyOn(Graphics.prototype, 'poly');
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const vm = stubVm('s1', 'SHAPE', false, BASE);
    const { selector } = makeSelector([vm]);
    selector.setSelected(['s1']);
    expect(roundRect).toHaveBeenCalledTimes(1);
    expect(roundRect.mock.calls[0]![0]).toBe(BASE.x);
    expect(poly).not.toHaveBeenCalled();
  });

  it('多选（含带探针的件）：仍画 union 圆角框，不问探针', () => {
    const poly = vi.spyOn(Graphics.prototype, 'poly');
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const a = stubVm('l1', 'LIFELINE', true, BASE);
    const b = stubVm('s1', 'SHAPE', false, { x: 150, y: 50, width: 100, height: 100 });
    const { selector } = makeSelector([a, b]);
    selector.setSelected(['l1', 's1']);
    expect(roundRect).toHaveBeenCalledTimes(1);
    expect(poly).not.toHaveBeenCalled();
    expect(a.getSelectionOutline).not.toHaveBeenCalled();
    expect(selector.__selectionFrame).toEqual({ x: 0, y: 0, width: 250, height: 200 });
  });
});
