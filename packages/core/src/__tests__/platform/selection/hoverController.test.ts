import { afterEach, describe, expect, it, vi } from 'vitest';
import { Container, Graphics } from 'pixi.js';
import { BehaviorSubject, Subject } from 'rxjs';
import { getRenderId } from '../../../common/render';
import { SELECTION_RADIUS } from '../../../common/selectionStyle';
import { HoverController } from '../../../platform/selection/hoverController';
import type { CursorMode } from '../../../types';

/**
 * 悬停轮廓编排（docs/03-render-and-interaction/selection-and-transform.md）：
 * 只读指针观察流 → 命中/抑制判定 → HoverVm 绘制。用 Graphics 原型 spy 读回
 * 绘制参数，用 getRenderId 验证同 id 同几何短路。
 */

interface IState {
  type: string;
  rotation: number;
  dragging: boolean;
  editing: string | null;
  pending: boolean;
  panning: boolean;
  busy: boolean;
}

function makeHarness() {
  const optionLayer = new Container();
  const cursorMode$ = new BehaviorSubject<CursorMode>('cursor');
  const editable$ = new BehaviorSubject(true);
  const vpScale$ = new BehaviorSubject(1);
  const selected$ = new BehaviorSubject<string[]>([]);
  const session$ = new Subject<void>();
  const state: IState = {
    type: 'SHAPE',
    rotation: 0,
    dragging: false,
    editing: null,
    pending: false,
    panning: false,
    busy: false,
  };
  const rect = { x: 10, y: 20, width: 100, height: 50 };
  let outline: Array<{ x: number; y: number }> | null = null;
  const vm = {
    id: 'w1',
    get type() {
      return state.type;
    },
    root: {
      get rotation() {
        return state.rotation;
      },
    },
    getLocalRect: () => ({ ...rect }),
    getSelectionOutline: () => outline,
  };
  let observer: ((world: { x: number; y: number } | null) => void) | null = null;
  const host = {
    viewport: {
      optionLayer,
      cursorMode$,
      editable$,
      vpScale$,
      observePointer: (cb: (world: { x: number; y: number } | null) => void) => {
        observer = cb;
        return () => {
          observer = null;
        };
      },
    },
    vmEngine: { getVmByPoint: () => [vm] },
    selector: {
      selected$,
      get isDragging() {
        return state.dragging;
      },
    },
    editingService: {
      get editingWidgetId() {
        return state.editing;
      },
      get richAttachPending() {
        return state.pending;
      },
      session$,
    },
    isViewportPanning: () => state.panning,
    isInteractionBusy: () => state.busy,
  };
  const controller = new HoverController(host as never);
  controller.initialize();
  return {
    controller,
    optionLayer,
    cursorMode$,
    editable$,
    vpScale$,
    selected$,
    session$,
    state,
    rect,
    vm,
    setOutline: (next: Array<{ x: number; y: number }> | null) => {
      outline = next;
    },
    move: (x = 50, y = 40) => observer?.({ x, y }),
    leave: () => observer?.(null),
  };
}

const graphicsOf = (layer: Container): Graphics => layer.children[0] as Graphics;

describe('HoverController 显隐与绘制', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('cursor 模式未选中命中：出现 1px/scale、alpha 0.65、零填充的圆角框', () => {
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const fill = vi.spyOn(Graphics.prototype, 'fill');
    const stroke = vi.spyOn(Graphics.prototype, 'stroke');
    const h = makeHarness();
    h.move();
    expect(h.controller.hoveredId).toBe('w1');
    expect(graphicsOf(h.optionLayer).visible).toBe(true);
    expect(roundRect).toHaveBeenCalledWith(10, 20, 100, 50, SELECTION_RADIUS);
    expect(fill).not.toHaveBeenCalled();
    expect(stroke).toHaveBeenCalledWith({ width: 1, color: 0x2878ff, alpha: 0.65 });
    h.controller.dispose();
  });

  it('已选中命中立即隐藏；取消选择后由下一次 move 恢复', () => {
    const h = makeHarness();
    h.move();
    expect(h.controller.hoveredId).toBe('w1');
    h.selected$.next(['w1']);
    expect(h.controller.hoveredId).toBeNull();
    h.move();
    expect(h.controller.hoveredId).toBeNull();
    h.selected$.next([]);
    h.move();
    expect(h.controller.hoveredId).toBe('w1');
    h.controller.dispose();
  });

  it('拖拽/只读/切工具/平移/编辑会话/离开画布均隐藏', () => {
    const h = makeHarness();
    h.move();
    h.state.dragging = true;
    h.move();
    expect(h.controller.hoveredId).toBeNull();
    h.state.dragging = false;
    h.move();
    expect(h.controller.hoveredId).toBe('w1');

    h.editable$.next(false);
    expect(h.controller.hoveredId).toBeNull();
    h.editable$.next(true);
    h.move();
    expect(h.controller.hoveredId).toBe('w1');

    h.cursorMode$.next('shape');
    expect(h.controller.hoveredId).toBeNull();
    h.cursorMode$.next('cursor');
    h.move();
    expect(h.controller.hoveredId).toBe('w1');

    h.state.panning = true;
    h.move();
    expect(h.controller.hoveredId).toBeNull();
    h.state.panning = false;

    h.state.editing = 'w1';
    h.session$.next();
    expect(h.controller.hoveredId).toBeNull();
    h.state.editing = null;

    h.move();
    h.leave();
    expect(h.controller.hoveredId).toBeNull();
    h.controller.dispose();
  });

  it('同 id 同几何短路：重复 move 不重绘、不推进 renderId', () => {
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const h = makeHarness();
    h.move();
    expect(roundRect).toHaveBeenCalledTimes(1);
    const before = getRenderId();
    h.move();
    h.move();
    expect(roundRect).toHaveBeenCalledTimes(1);
    expect(getRenderId()).toBe(before);

    h.rect.x = 30;
    h.move();
    expect(roundRect).toHaveBeenCalledTimes(2);
    h.controller.dispose();
  });

  it('缩放手势等非拖拽交互进行中：抑制并隐藏既有悬停轮廓', () => {
    const h = makeHarness();
    h.move();
    expect(h.controller.hoveredId).toBe('w1');
    expect(graphicsOf(h.optionLayer).visible).toBe(true);

    h.state.busy = true;
    h.move();
    expect(h.controller.hoveredId).toBeNull();
    expect(graphicsOf(h.optionLayer).visible).toBe(false);
    h.controller.dispose();
  });

  it('缩放变化重绘并同步线宽补偿', () => {
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const stroke = vi.spyOn(Graphics.prototype, 'stroke');
    const h = makeHarness();
    h.move();
    expect(roundRect).toHaveBeenCalledTimes(1);
    h.vpScale$.next(2);
    expect(roundRect).toHaveBeenCalledTimes(2);
    expect(stroke).toHaveBeenLastCalledWith({ width: 0.5, color: 0x2878ff, alpha: 0.65 });
    h.controller.dispose();
  });

  it('LINE 不画 bbox；轮廓探针画多边形；旋转件画旋转四边形', () => {
    const poly = vi.spyOn(Graphics.prototype, 'poly');
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const h = makeHarness();
    h.state.type = 'LINE';
    h.move();
    expect(h.controller.hoveredId).toBeNull();
    expect(poly).not.toHaveBeenCalled();
    expect(roundRect).not.toHaveBeenCalled();

    h.state.type = 'LIFELINE';
    h.setOutline([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ]);
    h.move();
    expect(h.controller.hoveredId).toBe('w1');
    expect(poly).toHaveBeenCalledTimes(1);
    expect(roundRect).not.toHaveBeenCalled();

    h.setOutline(null);
    h.state.rotation = Math.PI / 2;
    h.move();
    expect(poly).toHaveBeenCalledTimes(2);
    expect(roundRect).not.toHaveBeenCalled();
    h.controller.dispose();
  });
});
