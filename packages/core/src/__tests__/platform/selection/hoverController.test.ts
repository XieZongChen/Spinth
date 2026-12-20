// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Container, Graphics } from 'pixi.js';
import { BehaviorSubject, Subject } from 'rxjs';
import { getRenderId } from '../../../common/render';
import { SELECTION_COLOR, SELECTION_RADIUS } from '../../../common/selectionStyle';
import { HoverController } from '../../../platform/selection/hoverController';
import type { HoverGeometry } from '../../../platform/selection/hoverVm';
import type { CursorMode, ShapeType } from '../../../types';
import { ShapeVm } from '../../../widgets/shape/shapeVm';
import { StickyVm } from '../../../widgets/sticky/stickyVm';
import { CompartmentVm } from '../../../widgets/compartment/compartmentVm';
import { FrameVm } from '../../../widgets/frame/frameVm';
import { FRAME_CORNER_RADIUS } from '../../../widgets/frame/frameGeometry';
import { SymbolVm } from '../../../widgets/symbol/symbolVm';
import { LineVm } from '../../../widgets/line/lineVm';
import { PenVm } from '../../../widgets/pen/penVm';
import { MindMapVm } from '../../../widgets/tree/vm/treeMapVm';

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
  locked: boolean;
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
    locked: false,
  };
  const rect = { x: 10, y: 20, width: 100, height: 50 };
  let outline: Array<{ x: number; y: number }> | null = null;
  let hoverGeometry: HoverGeometry | null | undefined;
  const hoverWorlds: Array<{ x: number; y: number }> = [];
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
    getHoverGeometry: (world: { x: number; y: number }) => {
      hoverWorlds.push({ ...world });
      return hoverGeometry;
    },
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
    isLocked: () => state.locked,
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
    setHoverGeometry: (next: HoverGeometry | null | undefined) => {
      hoverGeometry = next;
    },
    hoverWorlds,
    move: (x = 50, y = 40) => observer?.({ x, y }),
    leave: () => observer?.(null),
  };
}

const graphicsOf = (layer: Container): Graphics => layer.children[0] as Graphics;

describe('HoverController 显隐与绘制', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('cursor 模式未选中命中：出现 1.5px/scale、alpha 0.78、零填充的圆角框', () => {
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const fill = vi.spyOn(Graphics.prototype, 'fill');
    const stroke = vi.spyOn(Graphics.prototype, 'stroke');
    const h = makeHarness();
    h.move();
    expect(h.controller.hoveredId).toBe('w1');
    expect(graphicsOf(h.optionLayer).visible).toBe(true);
    expect(roundRect).toHaveBeenCalledWith(10, 20, 100, 50, SELECTION_RADIUS);
    expect(fill).not.toHaveBeenCalled();
    expect(stroke).toHaveBeenCalledWith({ width: 1.5, color: SELECTION_COLOR, alpha: 0.78 });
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
    expect(stroke).toHaveBeenLastCalledWith({ width: 0.75, color: SELECTION_COLOR, alpha: 0.78 });
    h.controller.dispose();
  });

  it('未选中 LINE 通过 getHoverGeometry(path) 触发路径高亮', () => {
    const path = [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 40, y: 30 },
    ];
    const stroke = vi.spyOn(Graphics.prototype, 'stroke');
    const h = makeHarness();
    h.state.type = 'LINE';
    h.setHoverGeometry({ kind: 'path', points: path });
    h.move();
    expect(h.controller.hoveredId).toBe('w1');
    expect(h.hoverWorlds.at(-1)).toEqual({ x: 50, y: 40 });
    expect(stroke).toHaveBeenLastCalledWith({
      width: 2.5,
      color: SELECTION_COLOR,
      alpha: 0.45,
      cap: 'round',
      join: 'round',
    });
    h.controller.dispose();
  });

  it('getHoverGeometry 支持 rect radius / poly / ellipse / path 四原语', () => {
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const poly = vi.spyOn(Graphics.prototype, 'poly');
    const ellipse = vi.spyOn(Graphics.prototype, 'ellipse');
    const moveTo = vi.spyOn(Graphics.prototype, 'moveTo');
    const lineTo = vi.spyOn(Graphics.prototype, 'lineTo');
    const h = makeHarness();
    h.setHoverGeometry({
      kind: 'rect',
      rect: { x: 10, y: 20, width: 100, height: 50 },
      rotation: 0,
      radius: 12,
    });
    h.move();
    expect(roundRect).toHaveBeenLastCalledWith(10, 20, 100, 50, 12);

    h.setHoverGeometry({
      kind: 'poly',
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 0, y: 10 },
      ],
    });
    h.move();
    expect(poly).toHaveBeenLastCalledWith([0, 0, 10, 0, 0, 10]);

    h.setHoverGeometry({ kind: 'ellipse', cx: 30, cy: 40, rx: 8, ry: 5, rotation: 0 });
    h.move();
    expect(ellipse).toHaveBeenLastCalledWith(30, 40, 8, 5);

    h.setHoverGeometry({
      kind: 'path',
      points: [
        { x: 1, y: 2 },
        { x: 10, y: 20 },
        { x: 30, y: 5 },
      ],
    });
    h.move();
    expect(moveTo).toHaveBeenLastCalledWith(1, 2);
    expect(lineTo).toHaveBeenCalledWith(10, 20);
    expect(lineTo).toHaveBeenCalledWith(30, 5);
    h.controller.dispose();
  });

  it('旋转 ellipse 采样成闭合多边形；旋转 rect 继续用旋转四边形', () => {
    const poly = vi.spyOn(Graphics.prototype, 'poly');
    const ellipse = vi.spyOn(Graphics.prototype, 'ellipse');
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const h = makeHarness();
    h.setHoverGeometry({ kind: 'ellipse', cx: 30, cy: 40, rx: 8, ry: 5, rotation: Math.PI / 2 });
    h.move();
    expect(ellipse).not.toHaveBeenCalled();
    expect(poly).toHaveBeenCalledTimes(1);
    expect(poly.mock.calls[0]![0]).toHaveLength(64);

    h.state.rotation = Math.PI / 2;
    h.setHoverGeometry({
      kind: 'rect',
      rect: { x: 10, y: 20, width: 100, height: 50 },
      rotation: Math.PI / 2,
      radius: 12,
    });
    h.move();
    expect(roundRect).not.toHaveBeenCalled();
    expect(poly).toHaveBeenCalledTimes(2);
    h.controller.dispose();
  });

  it('getHoverGeometry 返回 null / 未实现：依次回落 getSelectionOutline 与 localRect 旋转四边形', () => {
    const poly = vi.spyOn(Graphics.prototype, 'poly');
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const h = makeHarness();
    h.setHoverGeometry(null);
    h.setOutline([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ]);
    h.move();
    expect(h.controller.hoveredId).toBe('w1');
    expect(poly).toHaveBeenCalledTimes(1);
    expect(roundRect).not.toHaveBeenCalled();

    h.setHoverGeometry(undefined);
    h.setOutline(null);
    h.state.rotation = Math.PI / 2;
    h.move();
    expect(poly).toHaveBeenCalledTimes(2);
    expect(roundRect).not.toHaveBeenCalled();
    h.controller.dispose();
  });
});

describe('图元 VM getHoverGeometry：Symbol / Line / Pen / TreeMap', () => {
  function symbolHover(symbol: string): HoverGeometry {
    const vm = new SymbolVm(null);
    vm.setState({ symbol, x: 10, y: 20, width: 100, height: 126, label: '' });
    vm.flushUpdate();
    return vm.getHoverGeometry();
  }

  it('SymbolVm：BPMN 事件贴合图标圆，网关贴合图标菱形', () => {
    const s = 100 / 48;
    expect(symbolHover('bpmn-start-event')).toEqual({
      kind: 'ellipse',
      cx: 60,
      cy: 70,
      rx: 20.5 * s,
      ry: 20.5 * s,
    });
    expect(symbolHover('bpmn-end-event')).toEqual({
      kind: 'ellipse',
      cx: 60,
      cy: 70,
      rx: 19.5 * s,
      ry: 19.5 * s,
    });
    expect(symbolHover('bpmn-gateway-exclusive')).toEqual({
      kind: 'poly',
      points: [
        { x: 10 + 24 * s, y: 20 + 3.5 * s },
        { x: 10 + 44.5 * s, y: 20 + 24 * s },
        { x: 10 + 24 * s, y: 20 + 44.5 * s },
        { x: 10 + 3.5 * s, y: 20 + 24 * s },
      ],
    });
    expect(symbolHover('net-server')).toEqual({
      kind: 'rect',
      rect: { x: 10, y: 20, width: 100, height: 126 },
      rotation: 0,
      radius: 8,
    });
  });

  it('LineVm：跟随有效路径与 root 预览偏移；PenVm：跟随采样点与偏移', () => {
    const line = new LineVm();
    line.setState({
      points: [
        [10, 20],
        [60, 90],
        [100, 50],
      ],
      lineType: 'STRAIGHT',
      text: '',
    });
    line.flushUpdate();
    expect(line.getHoverGeometry()).toEqual({
      kind: 'path',
      points: [
        { x: 10, y: 20 },
        { x: 100, y: 50 },
      ],
    });
    line.root.position.set(5, 7);
    expect(line.getHoverGeometry()).toEqual({
      kind: 'path',
      points: [
        { x: 15, y: 27 },
        { x: 105, y: 57 },
      ],
    });

    const pen = new PenVm();
    pen.setState({
      points: [
        [10, 20],
        [30, 40],
        [50, 60],
      ],
    });
    pen.flushUpdate();
    expect(pen.getHoverGeometry()).toEqual({
      kind: 'path',
      points: [
        { x: 10, y: 20 },
        { x: 30, y: 40 },
        { x: 50, y: 60 },
      ],
    });
    pen.root.position.set(3, 4);
    expect(pen.getHoverGeometry()?.kind).toBe('path');
    if (pen.getHoverGeometry()?.kind !== 'path') return;
    expect(pen.getHoverGeometry()).toEqual({
      kind: 'path',
      points: [
        { x: 13, y: 24 },
        { x: 33, y: 44 },
        { x: 53, y: 64 },
      ],
    });
  });

  it('TreeMapVm：命中节点返回该节点世界矩形与 presentation.radius，未命中/缺 world → null', () => {
    const vm = new MindMapVm();
    vm.root.position.set(100, 200);
    const node = {
      visible: true,
      rect: { x: 10, y: 20, width: 80, height: 30 },
      presentation: { radius: 12 },
    };
    (vm as unknown as { nodeVms: Map<string, unknown> }).nodeVms.set('n1', node);
    expect(vm.getHoverGeometry({ x: 120, y: 230 })).toEqual({
      kind: 'rect',
      rect: { x: 110, y: 220, width: 80, height: 30 },
      rotation: 0,
      radius: 12,
    });
    expect(vm.getHoverGeometry({ x: 900, y: 900 })).toBeNull();
    expect(vm.getHoverGeometry()).toBeNull();
  });
});

describe('图元 VM getHoverGeometry：Shape 与容器类', () => {
  function shapeHover(shapeType: ShapeType, rotation = 0): HoverGeometry | null {
    const vm = new ShapeVm(null);
    vm.setState({ shapeType, x: 10, y: 20, width: 100, height: 60, rotation, text: '' });
    vm.flushUpdate();
    return vm.getHoverGeometry();
  }

  it('ShapeVm：diamond / triangle-up / hexagon → poly，ellipse → ellipse', () => {
    expect(shapeHover('diamond')).toEqual({
      kind: 'poly',
      points: [
        { x: 60, y: 20 },
        { x: 110, y: 50 },
        { x: 60, y: 80 },
        { x: 10, y: 50 },
      ],
    });
    expect(shapeHover('triangle-up')).toEqual({
      kind: 'poly',
      points: [
        { x: 60, y: 20 },
        { x: 110, y: 80 },
        { x: 10, y: 80 },
      ],
    });
    expect(shapeHover('hexagon')).toEqual({
      kind: 'poly',
      points: [
        { x: 35, y: 20 },
        { x: 85, y: 20 },
        { x: 110, y: 50 },
        { x: 85, y: 80 },
        { x: 35, y: 80 },
        { x: 10, y: 50 },
      ],
    });
    expect(shapeHover('ellipse')).toEqual({
      kind: 'ellipse',
      cx: 60,
      cy: 50,
      rx: 50,
      ry: 30,
      rotation: 0,
    });
  });

  it('ShapeVm：round-rect / stadium 带圆角 rect，其余回落 null', () => {
    expect(shapeHover('round-rect')).toEqual({
      kind: 'rect',
      rect: { x: 10, y: 20, width: 100, height: 60 },
      rotation: 0,
      radius: 12,
    });
    expect(shapeHover('stadium')).toEqual({
      kind: 'rect',
      rect: { x: 10, y: 20, width: 100, height: 60 },
      rotation: 0,
      radius: 30,
    });
    expect(shapeHover('rect')).toBeNull();
  });

  it('ShapeVm：旋转多边形的顶点绕中心旋转', () => {
    const rotated = shapeHover('diamond', Math.PI / 2);
    expect(rotated?.kind).toBe('poly');
    if (rotated?.kind !== 'poly') return;
    expect(rotated.points[0]!.x).toBeCloseTo(90);
    expect(rotated.points[0]!.y).toBeCloseTo(50);
    expect(rotated).not.toEqual(shapeHover('diamond'));
  });

  it('StickyVm / CompartmentVm / FrameVm：圆角与多泳道直角轮廓', () => {
    const sticky = new StickyVm(null);
    sticky.setState({ x: 10, y: 20, width: 100, height: 80, text: '' });
    sticky.flushUpdate();
    expect(sticky.getHoverGeometry()).toEqual({
      kind: 'rect',
      rect: { x: 10, y: 20, width: 100, height: 80 },
      rotation: 0,
      radius: 8,
    });

    const compartment = new CompartmentVm();
    compartment.setState({ x: 10, y: 20, width: 200, height: 132 });
    compartment.flushUpdate();
    expect(compartment.getHoverGeometry()).toEqual({
      kind: 'rect',
      rect: { x: 10, y: 20, width: 200, height: 132 },
      rotation: 0,
      radius: 8,
    });

    const frame = new FrameVm();
    frame.setState({ x: 10, y: 20, width: 300, height: 200 });
    frame.flushUpdate();
    expect(frame.getHoverGeometry()).toEqual({
      kind: 'rect',
      rect: { x: 10, y: 20, width: 300, height: 200 },
      rotation: 0,
      radius: FRAME_CORNER_RADIUS,
    });

    const lanes = new FrameVm();
    lanes.setState({
      x: 10,
      y: 20,
      width: 300,
      height: 200,
      headerSide: 'left',
      lanes: ['A', 'B'],
    });
    lanes.flushUpdate();
    expect(lanes.getHoverGeometry()).toEqual({
      kind: 'rect',
      rect: { x: 10, y: 20, width: 300, height: 200 },
      rotation: 0,
      radius: 0,
    });
  });

  it('锁定元素悬停：绘制中性灰虚线轮廓，与未锁蓝框区分', () => {
    const setStrokeStyle = vi.spyOn(Graphics.prototype, 'setStrokeStyle');
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    const h = makeHarness();
    h.state.locked = true;

    h.move();
    expect(h.controller.hoveredId).toBe('w1');
    expect(setStrokeStyle).toHaveBeenCalledWith({
      width: 1.5,
      color: 0x64748b,
      alpha: 0.78,
    });
    expect(roundRect).not.toHaveBeenCalled();

    h.state.locked = false;
    h.move();
    expect(roundRect).toHaveBeenCalledTimes(1);
    h.controller.dispose();
  });
});
