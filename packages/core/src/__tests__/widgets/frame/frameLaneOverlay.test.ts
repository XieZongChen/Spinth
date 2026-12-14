// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Container, Graphics } from 'pixi.js';
import { BehaviorSubject, Subject } from 'rxjs';
import { FrameLaneOverlay } from '../../../widgets/frame/frameLaneOverlay';
import { setTextTheme } from '../../../platform/textEngine/theme';

/** 容器泳道浮层（docs/04-widgets-and-diagrams/containers-and-frames.md）：光标独占守卫、
 *  模式/可写态即时隐显、分隔线高亮指纹。指针事件经组合根 selector hook 转发，这里直测刷新与绘制。 */

type FrameState = Record<string, unknown>;

const BASE: FrameState = {
  id: 'f1',
  type: 'FRAME',
  zOrder: 'a0',
  title: '池',
  color: '#ffffff',
  borderStyle: 'solid',
  headerSide: 'left',
  lanes: ['A', 'B'],
  x: 0,
  y: 0,
  width: 320,
  height: 220,
};

function makeFixture(opts: { data?: FrameState; selected?: string[] } = {}) {
  const optionLayer = new Container();
  const cursorMode$ = new BehaviorSubject<unknown>('cursor');
  const editable$ = new BehaviorSubject(true);
  const vpScale$ = new BehaviorSubject(1);
  const selected$ = new BehaviorSubject<string[]>(opts.selected ?? []);
  const dragMove$ = new Subject<void>();
  const setHoverCursor = vi.fn();
  const state$ = new Subject<void>();
  const pointerCbs: Array<(world: { x: number; y: number } | null) => void> = [];
  const store = { data: { ...BASE, ...opts.data } };
  const model = {
    toJSON: () => store.data,
  };
  const engine = { getModelById: (id: string) => (id === store.data.id ? model : undefined) };
  const vmEngine = {
    getVmById: (id: string) => (id === store.data.id ? { onStateChanged$: state$ } : undefined),
  };
  const selector = { selected$, dragMove$, suppressNextClickActivation: vi.fn() };
  const host = {
    isBusy: () => false,
    appendLane: vi.fn(),
    createSiblingPool: vi.fn(),
    commitLaneRatios: vi.fn(),
  };
  const viewport = {
    optionLayer,
    cursorMode$,
    editable$,
    vpScale$,
    setHoverCursor,
    observePointer: (cb: (world: { x: number; y: number } | null) => void) => {
      pointerCbs.push(cb);
      return () => {
        const i = pointerCbs.indexOf(cb);
        if (i >= 0) pointerCbs.splice(i, 1);
      };
    },
    clientToWorld: (x: number, y: number) => ({ x, y }),
  };
  const overlay = new FrameLaneOverlay(
    viewport as never,
    engine as never,
    vmEngine as never,
    selector as never,
    host as never,
  );
  overlay.initialize();
  const move = (world: { x: number; y: number } | null): void => {
    for (const cb of [...pointerCbs]) cb(world);
  };
  return { overlay, store, state$, setHoverCursor, cursorMode$, editable$, move };
}

describe('悬停光标独占（不覆盖 LineHoverOverlay / RectEditor 的光标）', () => {
  it('未选中容器时移动指针：绝不调用 setHoverCursor（含 null）', () => {
    const f = makeFixture({ selected: [] });
    f.move({ x: 200, y: 110 }); // 分隔线位置
    f.move({ x: 132, y: 242 }); // 追加钮位置
    f.move(null);
    expect(f.setHoverCursor).not.toHaveBeenCalled();
    f.overlay.dispose();
  });

  it('选中非容器件时同样不碰光标', () => {
    const f = makeFixture({ selected: ['line-1'] });
    f.move({ x: 300, y: 110 });
    expect(f.setHoverCursor).not.toHaveBeenCalled();
    f.overlay.dispose();
  });

  it('悬停分隔线设一次 ns-resize；离开只复位一次；后续移动不再写 null', () => {
    const f = makeFixture({ selected: ['f1'] });
    f.move({ x: 200, y: 110 }); // 分隔线带 104..116
    expect(f.setHoverCursor).toHaveBeenLastCalledWith('ns-resize');
    f.move({ x: 200, y: 60 }); // 内容区（未命中任何部件）
    expect(f.setHoverCursor).toHaveBeenLastCalledWith(null);
    expect(f.setHoverCursor.mock.calls.filter((c) => c[0] === null)).toHaveLength(1);
    f.move({ x: 210, y: 70 });
    expect(f.setHoverCursor.mock.calls.filter((c) => c[0] === null)).toHaveLength(1);
    f.overlay.dispose();
  });

  it('锁定容器浮层隐藏且不设光标', () => {
    const f = makeFixture({ data: { locked: true }, selected: ['f1'] });
    f.move({ x: 200, y: 110 });
    f.move({ x: 132, y: 242 });
    expect(f.setHoverCursor).not.toHaveBeenCalled();
    f.overlay.dispose();
  });
});

describe('模式 / 可写态即时隐显（指针不动也不残留）', () => {
  it('切到 shape 工具：按钮清空、光标复位、之后移动不再出 pointer', () => {
    const clear = vi.spyOn(Graphics.prototype, 'clear');
    const f = makeFixture({ selected: ['f1'] });
    f.move({ x: 132, y: 242 }); // 追加钮 122..142 × 232..252
    expect(f.setHoverCursor).toHaveBeenLastCalledWith('pointer');
    const before = clear.mock.calls.length;
    f.cursorMode$.next('shape');
    expect(clear.mock.calls.length).toBeGreaterThan(before);
    expect(f.setHoverCursor).toHaveBeenLastCalledWith(null);
    const calls = f.setHoverCursor.mock.calls.length;
    f.move({ x: 132, y: 242 });
    expect(f.setHoverCursor.mock.calls.length).toBe(calls); // 隐藏后不再接管
    clear.mockRestore();
    f.overlay.dispose();
  });

  it('只读降级：立即隐藏并复位光标', () => {
    const f = makeFixture({ selected: ['f1'] });
    f.move({ x: 132, y: 242 });
    expect(f.setHoverCursor).toHaveBeenLastCalledWith('pointer');
    f.editable$.next(false);
    expect(f.setHoverCursor).toHaveBeenLastCalledWith(null);
    f.editable$.next(true);
    f.move({ x: 132, y: 242 });
    expect(f.setHoverCursor).toHaveBeenLastCalledWith('pointer');
    f.overlay.dispose();
  });
});

describe('分隔线高亮指纹（Undo / 等分后不停留旧坐标）', () => {
  it('悬停分隔线期间外部改 laneRatios：高亮按新坐标重绘', () => {
    const moveTo = vi.spyOn(Graphics.prototype, 'moveTo');
    const f = makeFixture({ selected: ['f1'] });
    f.move({ x: 200, y: 110 }); // 等分：分隔线 y=110
    moveTo.mockClear();
    // 模拟 Undo / 等分：比例驱动分隔线移到 112（仍在 6px 悬停容差内）
    f.store.data = { ...f.store.data, laneRatios: [112, 108] };
    f.state$.next();
    const hits = moveTo.mock.calls.map((c) => [c[0], c[1]] as [number, number]);
    expect(hits.some(([x, y]) => x === 88 && y === 112)).toBe(true);
    moveTo.mockRestore();
    f.overlay.dispose();
  });

  it('分隔线离开悬停容差：高亮清空（不残留）', () => {
    const moveTo = vi.spyOn(Graphics.prototype, 'moveTo');
    const f = makeFixture({ selected: ['f1'] });
    f.move({ x: 200, y: 110 });
    f.store.data = { ...f.store.data, laneRatios: [180, 40] }; // 分隔线移到 180
    moveTo.mockClear();
    f.state$.next();
    const hits = moveTo.mock.calls.map((c) => [c[0], c[1]] as [number, number]);
    expect(hits.some(([, y]) => y === 180)).toBe(false);
    moveTo.mockRestore();
    f.overlay.dispose();
  });
});

describe('主题切换重绘', () => {
  afterEach(() => setTextTheme('light'));

  it('深色主题下刷新：替换为深色配对且不被绘制指纹短路', () => {
    const fill = vi.spyOn(Graphics.prototype, 'fill');
    const stroke = vi.spyOn(Graphics.prototype, 'stroke');
    const f = makeFixture({ selected: ['f1'] });
    f.move({ x: 200, y: 110 });
    fill.mockClear();
    stroke.mockClear();

    setTextTheme('dark');
    f.overlay.refresh();

    const fillColors = fill.mock.calls.map((c) => {
      const arg = c[0] as { color?: number } | number | undefined;
      return typeof arg === 'object' && arg ? arg.color : arg;
    });
    const strokeColors = stroke.mock.calls.map((c) => {
      const arg = c[0] as { color?: number } | number | undefined;
      return typeof arg === 'object' && arg ? arg.color : arg;
    });
    expect(fillColors).toContain(0x26262f);
    expect(strokeColors).toContain(0x45454f);

    fill.mockRestore();
    stroke.mockRestore();
    f.overlay.dispose();
  });
});
