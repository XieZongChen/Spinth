// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { Container } from 'pixi.js';
import { BehaviorSubject, Subject } from 'rxjs';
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
  return { overlay, store, state$, setHoverCursor, cursorMode$, editable$, move, host, selector };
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
    expect(f.overlay.handleGestureDown({ x: 242, y: 136 })).toBe(true); // 72 头高 → 中点 136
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
