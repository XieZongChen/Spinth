import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DUPLICATE_OFFSET,
  createDuplicateState,
  noteSelection,
  recordClone,
  recordDragAfterClone,
  resetDuplicateState,
  sameIdSet,
  stepForDuplicate,
} from '../../../platform/clipboard/duplicateStep';

/**
 * 智能等距连拍状态机（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：
 * 默认 24、拖动记忆 lastStep + drag、选区/删除/显式 reset 回默认。
 */

describe('duplicateStep 状态机', () => {
  it('初始与 reset 都是 (24, 24)', () => {
    expect(DEFAULT_DUPLICATE_OFFSET).toEqual({ dx: 24, dy: 24 });
    expect(stepForDuplicate(createDuplicateState())).toEqual({ dx: 24, dy: 24 });
    expect(stepForDuplicate(resetDuplicateState())).toEqual({ dx: 24, dy: 24 });
  });

  it('recordClone 记住副本集合与本次位移', () => {
    const s = recordClone(createDuplicateState(), ['a', 'b'], { dx: 24, dy: 24 });
    expect(s.lastClonedIds).toEqual(['a', 'b']);
    expect(stepForDuplicate(s)).toEqual({ dx: 24, dy: 24 });
  });

  it('拖动副本集：下一步位移 = lastStep + 拖拽位移', () => {
    let s = recordClone(createDuplicateState(), ['a', 'b'], { dx: 24, dy: 24 });
    s = recordDragAfterClone(s, ['a', 'b'], ['a', 'b'], 100, -10);
    expect(stepForDuplicate(s)).toEqual({ dx: 124, dy: 14 });
    expect(s.lastClonedIds).toEqual(['a', 'b']);
  });

  it('拖动集或选区不匹配：回默认偏移', () => {
    const base = recordClone(createDuplicateState(), ['a', 'b'], { dx: 24, dy: 24 });
    expect(stepForDuplicate(recordDragAfterClone(base, ['a'], ['a', 'b'], 10, 10))).toEqual({
      dx: 24,
      dy: 24,
    });
    expect(stepForDuplicate(recordDragAfterClone(base, ['a', 'b'], ['a'], 10, 10))).toEqual({
      dx: 24,
      dy: 24,
    });
  });

  it('选区切换到非副本集立即重置；同一集合保持', () => {
    const base = recordClone(createDuplicateState(), ['a', 'b'], { dx: 30, dy: 30 });
    expect(noteSelection(base, ['a', 'b'])).toBe(base);
    expect(stepForDuplicate(noteSelection(base, ['a']))).toEqual({ dx: 24, dy: 24 });
    expect(stepForDuplicate(noteSelection(base, []))).toEqual({ dx: 24, dy: 24 });
  });

  it('sameIdSet 无序比较', () => {
    expect(sameIdSet(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(sameIdSet(['a'], ['a', 'b'])).toBe(false);
    expect(sameIdSet(['a'], ['b'])).toBe(false);
  });
});
