import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BoardPublicApi } from '@spinth/core';
import { connectBoard } from '../store/bridge';
import { useSpinthStore } from '../store/spinthStore';

interface MiniStream<T> {
  value: T;
  subscribe: (fn: (v: T) => void) => { unsubscribe: () => void };
  next: (v: T) => void;
}

function createStream<T>(initial: T): MiniStream<T> {
  const listeners = new Set<(v: T) => void>();
  const stream: MiniStream<T> = {
    value: initial,
    subscribe(fn) {
      listeners.add(fn);
      return { unsubscribe: () => listeners.delete(fn) };
    },
    next(v) {
      stream.value = v;
      for (const fn of listeners) fn(v);
    },
  };
  return stream;
}

function createMockSdk() {
  const dragMove$ = createStream<void>(undefined);
  const vpBounds$ = createStream({ x: 0, y: 0, width: 1000, height: 800 });
  const vpScale$ = createStream(1);
  const noop$ = createStream<unknown>(null);

  const sdk = {
    modelCount: 1,
    docState$: noop$,
    mindGhostSuppressed$: noop$,
    wsState$: noop$,
    editBlocked$: noop$,
    persistState$: noop$,
    storageStatus$: noop$,
    cursorMode$: noop$,
    defaultToolOptions$: noop$,
    editable$: noop$,
    selected$: noop$,
    canUndo$: noop$,
    canRedo$: noop$,
    contextMenuOptions$: noop$,
    vpScale$,
    vpBounds$,
    gridSnap$: noop$,
    richFormatState$: noop$,
    hasStyleBrush$: noop$,
    widgetsChanged$: noop$,
    mindFocusChanged$: noop$,
    dragMove$,
    getActionBarSchema: vi.fn(() => null),
    getSelectionBounds: vi.fn(() => null),
    getTreeAddButtons: vi.fn(() => null),
    toScreenPoint: vi.fn((p: { x: number; y: number }) => p),
  } as unknown as BoardPublicApi;

  return { sdk, dragMove$, vpBounds$, vpScale$ };
}

afterEach(() => {
  useSpinthStore.setState({
    actionBar: { schema: null, bounds: null },
    treeAddButtons: null,
  });
});

describe('connectBoard 空值短路', () => {
  it('连续触发 dragMove$ 仅在首帧清空浮层状态，后续帧短路不广播', () => {
    const { sdk, dragMove$ } = createMockSdk();
    useSpinthStore.setState({
      actionBar: {
        schema: { type: 'single', items: [] } as unknown as NonNullable<
          ReturnType<typeof useSpinthStore.getState>['actionBar']['schema']
        >,
        bounds: { x: 10, y: 20, width: 100, height: 60 },
      },
      treeAddButtons: null,
    });

    const disconnect = connectBoard(sdk);
    const spy = vi.fn();
    const unsub = useSpinthStore.subscribe(spy);

    dragMove$.next();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(useSpinthStore.getState().actionBar).toEqual({ schema: null, bounds: null });

    const refAfterFirst = useSpinthStore.getState().actionBar;
    dragMove$.next();
    dragMove$.next();
    dragMove$.next();

    expect(spy).toHaveBeenCalledTimes(1);
    expect(useSpinthStore.getState().actionBar).toBe(refAfterFirst);

    unsub();
    disconnect();
  });

  it('无选区平移视口时 actionBar 保持原空引用不额外分配', () => {
    const { sdk, vpBounds$ } = createMockSdk();
    const disconnect = connectBoard(sdk);
    const initialActionBar = useSpinthStore.getState().actionBar;

    vpBounds$.next({ x: 100, y: 200, width: 1000, height: 800 });
    vpBounds$.next({ x: 200, y: 300, width: 1000, height: 800 });

    expect(useSpinthStore.getState().actionBar).toBe(initialActionBar);
    disconnect();
  });
});
