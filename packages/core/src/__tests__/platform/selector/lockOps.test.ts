import { describe, expect, it } from 'vitest';
import { createEngineForTest } from '../../helpers/createEngineForTest';
import {
  allLockedInSelection,
  filterUnlockedIds,
  hasLockedInSelection,
  isWidgetLocked,
  toggleLockSelection,
} from '../../../platform/selector/lockOps';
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
});
