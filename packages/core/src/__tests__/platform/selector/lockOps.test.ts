import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, Subject } from 'rxjs';
import { Point } from 'pixi.js';
import { createEngineForTest } from '../../helpers/createEngineForTest';
import {
  allLockedInSelection,
  filterUnlockedIds,
  hasLockedInSelection,
  isWidgetLocked,
  LOCKED_HINT_CODE,
  lockedSkippedCode,
  toggleLockSelection,
} from '../../../platform/selector/lockOps';
import { SelectorService } from '../../../platform/selector/selectorService';
import { GroupService } from '../../../platform/selector/groupService';
import { insertSnapshots } from '../../../platform/clipboard/cloneWidgets';
import type { IWidgetData } from '../../../types';

function shape(id: string, x = 0): IWidgetData {
  return {
    id,
    type: 'SHAPE',
    zOrder: 'a0',
    shapeType: 'rect',
    x,
    y: 0,
    width: 40,
    height: 30,
    text: '',
  } as unknown as IWidgetData;
}

async function env() {
  const e = await createEngineForTest('lock-' + Math.random().toString(36).slice(2, 8));
  e.engine.add(shape('a', 0));
  e.engine.add(shape('b', 80));
  return e;
}

describe('元素锁定 lockOps', () => {
  it('全锁/解锁一步撤销，filter/all/has 同源', async () => {
    const e = await env();
    try {
      expect(allLockedInSelection(e.engine, ['a', 'b'])).toBe(false);
      toggleLockSelection(e.engine, e.history, ['a', 'b']);
      expect(isWidgetLocked(e.engine, 'a')).toBe(true);
      expect(allLockedInSelection(e.engine, ['a', 'b'])).toBe(true);
      expect(hasLockedInSelection(e.engine, ['a'])).toBe(true);
      expect(filterUnlockedIds(e.engine, ['a', 'b'])).toEqual([]);
      e.history.undo();
      expect(isWidgetLocked(e.engine, 'a')).toBe(false);
    } finally {
      e.dispose();
    }
  });

  it('混合选区只锁未锁件；复制快照产出副本剔除 locked', async () => {
    const e = await env();
    try {
      toggleLockSelection(e.engine, e.history, ['a']);
      toggleLockSelection(e.engine, e.history, ['a', 'b']);
      expect(isWidgetLocked(e.engine, 'a')).toBe(true);
      expect(isWidgetLocked(e.engine, 'b')).toBe(true);
      toggleLockSelection(e.engine, e.history, ['a', 'b']); // 全锁 → 全解
      expect(isWidgetLocked(e.engine, 'b')).toBe(false);

      const source = e.engine.getModelById('a')!.toJSON();
      (source as { locked?: boolean }).locked = true;
      const newIds = insertSnapshots(
        {
          engine: e.engine,
          history: e.history,
          getFrames: () => null,
          vmEngine: { getVmById: () => undefined },
        } as never,
        [{ data: source, bounds: { x: 0, y: 0, width: 40, height: 30 } }],
        10,
        10,
      );
      expect(newIds).toHaveLength(1);
      expect(e.engine.getModelById(newIds[0]!)!.toJSON().locked).toBeUndefined();
    } finally {
      e.dispose();
    }
  });

  it('尝试拖拽或删除已锁定元素：触发轻提示并在拖拽手势期间切 not-allowed 光标', async () => {
    const e = await env();
    try {
      toggleLockSelection(e.engine, e.history, ['a']);
      const vmA = {
        id: 'a',
        type: 'SHAPE',
        root: { zOrder: 'a0' },
        getBounds: () => ({ x: 0, y: 0, width: 40, height: 30 }),
        getLocalRect: () => ({ x: 0, y: 0, width: 40, height: 30 }),
        onStateChanged$: new Subject(),
        onSelected$: new BehaviorSubject(false),
      };
      const vmB = {
        id: 'b',
        type: 'SHAPE',
        root: { zOrder: 'a1' },
        getBounds: () => ({ x: 80, y: 0, width: 40, height: 30 }),
        getLocalRect: () => ({ x: 80, y: 0, width: 40, height: 30 }),
        onStateChanged$: new Subject(),
        onSelected$: new BehaviorSubject(false),
      };
      let handlers: {
        onPointerDown?: (ev: unknown) => void;
        onPointerMove?: (ev: unknown) => void;
        onPointerUp?: (ev: unknown) => void;
      } = {};
      const setHoverCursor = vi.fn();
      const selector = new SelectorService(
        {
          viewport: {
            optionLayer: { addChild: () => {} },
            vpScale$: { value: 1 },
            setHoverCursor,
            registerGlobalEventListener: (_m: string, h: typeof handlers) => {
              handlers = h;
            },
          } as never,
          vmEngine: {
            getAllVms: () => [vmA, vmB],
            getVmById: (id: string) => (id === 'a' ? vmA : id === 'b' ? vmB : undefined),
            getVmByPoint: () => [vmA],
            getVmByRect: () => [],
          } as never,
          engine: e.engine,
          history: e.history,
        },
        { refLine: { hideMatches: vi.fn() } as never },
      );
      selector.initialize();
      const onHint = vi.fn();
      selector.hint$.subscribe(onHint);

      const evt = (x: number, y: number) => ({
        world: new Point(x, y),
        screen: new Point(x, y),
        shiftKey: false,
        altKey: false,
      });
      handlers.onPointerDown?.(evt(10, 10));
      handlers.onPointerMove?.(evt(40, 10));
      expect(onHint).toHaveBeenCalledWith(LOCKED_HINT_CODE);
      expect(setHoverCursor).toHaveBeenCalledWith('not-allowed');
      handlers.onPointerUp?.(evt(40, 10));
      expect(setHoverCursor).toHaveBeenLastCalledWith(null);

      onHint.mockClear();
      selector.setSelected(['a']);
      selector.removeSelected();
      expect(onHint).toHaveBeenCalledWith(LOCKED_HINT_CODE);

      onHint.mockClear();
      selector.setSelected(['a', 'b']);
      selector.removeSelected();
      expect(onHint).toHaveBeenCalledWith(lockedSkippedCode(1));
      selector.dispose();
    } finally {
      e.dispose();
    }
  });

  it('GroupService：含锁定元素禁止建组，已锁定组禁止解组', async () => {
    const e = await env();
    try {
      const selected$ = new BehaviorSubject<string[]>(['a', 'b']);
      const vms = [
        {
          id: 'a',
          root: { zOrder: 'a0' },
          getBounds: () => ({ x: 0, y: 0, width: 40, height: 30 }),
        },
        {
          id: 'b',
          root: { zOrder: 'a1' },
          getBounds: () => ({ x: 80, y: 0, width: 40, height: 30 }),
        },
      ];
      const group = new GroupService(
        e.engine,
        { getAllVms: () => vms } as never,
        { selected$ } as never,
        e.history,
      );
      expect(group.canGroupSelection()).toBe(true);
      toggleLockSelection(e.engine, e.history, ['a']);
      expect(group.canGroupSelection()).toBe(false);
      expect(group.getGroupActionState()).toEqual({ id: 'group', disabled: true });
      group.groupSelection();
      expect(group.groupOf('a')).toBeUndefined();

      toggleLockSelection(e.engine, e.history, ['a']);
      group.groupSelection();
      expect(group.groupOf('a')).toBeTruthy();
      expect(group.canUngroupSelection()).toBe(true);

      toggleLockSelection(e.engine, e.history, ['a', 'b']);
      expect(group.canUngroupSelection()).toBe(false);
      expect(group.getGroupActionState().disabled).toBe(true);
      group.ungroupSelection();
      expect(group.groupOf('a')).toBeTruthy();
      group.dispose();
    } finally {
      e.dispose();
    }
  });
});
