// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { Container, Graphics } from 'pixi.js';
import { BehaviorSubject, Subject } from 'rxjs';
import { getRenderId } from '../../../common/render';
import { LifelineQuickOverlay } from '../../../widgets/sequence/lifelineQuickOverlay';

/** 并行生命线浮层（docs/04-widgets-and-diagrams/sequence-diagram.md §3.9）：显隐门控、
 *  头框右侧圆钮命中、悬停光标独占。 */

function makeFixture(
  opts: {
    type?: string;
    head?: 'box' | 'actor';
    locked?: boolean;
    selected?: string[];
    mode?: string;
    editable?: boolean;
  } = {},
) {
  const optionLayer = new Container();
  const cursorMode$ = new BehaviorSubject<unknown>(opts.mode ?? 'cursor');
  const editable$ = new BehaviorSubject(opts.editable ?? true);
  const vpScale$ = new BehaviorSubject(1);
  const selected$ = new BehaviorSubject<string[]>(opts.selected ?? ['L1']);
  const dragMove$ = new Subject<void>();
  const setHoverCursor = vi.fn();
  const state$ = new Subject<void>();
  const pointerCbs: Array<(w: { x: number; y: number } | null) => void> = [];
  const store = {
    id: 'L1',
    type: opts.type ?? 'LIFELINE',
    zOrder: 'a0',
    label: 'A',
    head: opts.head,
    x: 100,
    y: 100,
    width: 120,
    height: 520,
    ...(opts.locked ? { locked: true } : {}),
  };
  const engine = {
    getModelById: (id: string) => (id === store.id ? { toJSON: () => store } : undefined),
  };
  const vmEngine = {
    getVmById: (id: string) => (id === store.id ? { onStateChanged$: state$ } : undefined),
  };
  const selector = { selected$, dragMove$, suppressNextClickActivation: vi.fn() };
  const host = { isBusy: () => false, addParallelLifeline: vi.fn() };
  const viewport = {
    optionLayer,
    cursorMode$,
    editable$,
    vpScale$,
    setHoverCursor,
    observePointer: (cb: (w: { x: number; y: number } | null) => void) => {
      pointerCbs.push(cb);
      return () => {};
    },
  };
  const overlay = new LifelineQuickOverlay(
    viewport as never,
    engine as never,
    vmEngine as never,
    selector as never,
    host as never,
  );
  overlay.initialize();
  const move = (w: { x: number; y: number } | null): void => {
    for (const cb of [...pointerCbs]) cb(w);
  };
  return {
    overlay,
    store,
    state$,
    setHoverCursor,
    cursorMode$,
    editable$,
    vpScale$,
    selected$,
    move,
    host,
    selector,
  };
}

describe('显隐门控', () => {
  it('单选未锁生命线 + cursor 模式：钮在头框右缘 +12px 外（圆钮中心）', () => {
    const f = makeFixture();
    // box 头高 36：头框 100..200 y100..136；圆钮中心 x = 220 + 12 + 10 = 242, y = 118
    expect(f.overlay.handleGestureDown({ x: 242, y: 118 })).toBe(true);
    expect(f.host.addParallelLifeline).toHaveBeenCalledWith('L1');
    expect(f.selector.suppressNextClickActivation).toHaveBeenCalledTimes(1);
  });

  it('actor 头更高：圆钮纵向从头框中点下移', () => {
    const f = makeFixture({ head: 'actor' });
    expect(f.overlay.handleGestureDown({ x: 242, y: 118 })).toBe(false); // 旧点已不在圆内
    expect(f.overlay.handleGestureDown({ x: 242, y: 140 })).toBe(true); // 80 头高 → 中点 140
  });

  it('未选中 / 非生命线 / 锁定 / 只读 / 非 cursor 模式：不命中', () => {
    const none = makeFixture({ selected: [] });
    expect(none.overlay.handleGestureDown({ x: 242, y: 118 })).toBe(false);
    const shape = makeFixture({ type: 'SHAPE' });
    expect(shape.overlay.handleGestureDown({ x: 242, y: 118 })).toBe(false);
    const locked = makeFixture({ locked: true });
    expect(locked.overlay.handleGestureDown({ x: 242, y: 118 })).toBe(false);
    const ro = makeFixture({ editable: false });
    expect(ro.overlay.handleGestureDown({ x: 242, y: 118 })).toBe(false);
    const shapeMode = makeFixture({ mode: 'shape' });
    expect(shapeMode.overlay.handleGestureDown({ x: 242, y: 118 })).toBe(false);
  });
});

describe('悬停光标独占', () => {
  it('悬停圆钮设一次 pointer；离开复位一次；未接管时不碰光标', () => {
    const f = makeFixture({ selected: [] });
    f.move({ x: 242, y: 118 });
    expect(f.setHoverCursor).not.toHaveBeenCalled(); // 未选中：绝不覆盖其他服务光标
    const selected = makeFixture();
    selected.move({ x: 242, y: 118 });
    expect(selected.setHoverCursor).toHaveBeenLastCalledWith('pointer');
    selected.move({ x: 500, y: 500 });
    expect(selected.setHoverCursor.mock.calls.filter((c) => c[0] === null)).toHaveLength(1);
    selected.move({ x: 500, y: 500 });
    expect(selected.setHoverCursor.mock.calls.filter((c) => c[0] === null)).toHaveLength(1);
    selected.overlay.dispose();
  });
});

describe('按需渲染（markRender 指纹短路）', () => {
  // 用全局脏计数观测（vitest isolate:false——不得 mock 共享核心模块）
  const rendered = (): number => getRenderId();

  it('悬停进入/离开与隐藏各触发一次；同指纹热路径不重复重绘', () => {
    const f = makeFixture();
    const base = rendered();
    f.move({ x: 242, y: 118 }); // 悬停进入 → 重绘
    expect(rendered() - base).toBe(1);
    f.move({ x: 243, y: 118 }); // 同指纹（仍在钮内）→ 短路
    expect(rendered() - base).toBe(1);
    f.move({ x: 500, y: 500 }); // 离开 → hovered 变 → 重绘
    expect(rendered() - base).toBe(2);
    f.move({ x: 501, y: 500 }); // 同指纹 → 短路
    expect(rendered() - base).toBe(2);
    f.selected$.next([]); // 隐藏 → 清空 + 重绘
    expect(rendered() - base).toBe(3);
    f.selected$.next([]); // 已隐藏 → 零重绘
    expect(rendered() - base).toBe(3);
    f.overlay.dispose();
  });

  it('缩放变化进指纹：线宽按 1/scale 反补偿', () => {
    const stroke = vi.spyOn(Graphics.prototype, 'stroke');
    const f = makeFixture();
    f.vpScale$.next(2);
    const widths = stroke.mock.calls
      .map((c) => (c[0] as { width?: number } | undefined)?.width)
      .filter((w): w is number => typeof w === 'number');
    expect(widths).toContain(1 / 2);
    stroke.mockRestore();
    f.overlay.dispose();
  });
});
