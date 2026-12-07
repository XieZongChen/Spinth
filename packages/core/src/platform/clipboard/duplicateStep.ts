/**
 * Cmd+D 智能等距连拍状态机（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：
 * 纯函数 + 不可变状态，便于把「默认 24 / 拖动记忆 / 选区或编辑动作重置」
 * 全部锁进单测。位移语义是世界坐标：
 *   step = 本次复写相对当前选区的位移；
 *   用户拖动副本 (dragDx, dragDy) 后，下一次 step = lastStep + drag，
 *   使「原件 → 首副本 → 下一副本」保持同一间距。
 */

export interface IDuplicateStep {
  dx: number;
  dy: number;
}

export interface IDuplicateState {
  readonly lastClonedIds: readonly string[] | null;
  readonly step: IDuplicateStep;
}

export const DEFAULT_DUPLICATE_OFFSET: IDuplicateStep = { dx: 24, dy: 24 };

export function createDuplicateState(): IDuplicateState {
  return { lastClonedIds: null, step: { ...DEFAULT_DUPLICATE_OFFSET } };
}

export function resetDuplicateState(): IDuplicateState {
  return createDuplicateState();
}

export function stepForDuplicate(state: IDuplicateState): IDuplicateStep {
  return { ...state.step };
}

/** 一次克隆完成：记住副本集合与本次位移，后续拖动只对这批副本生效 */
export function recordClone(
  state: IDuplicateState,
  newIds: readonly string[],
  step: IDuplicateStep,
): IDuplicateState {
  return { lastClonedIds: [...newIds], step: { ...step } };
}

/**
 * 拖拽落库：仅当拖动集与当前选区都恰好是 lastClonedIds 时记忆下一步间距；
 * 其余拖拽（拖原件/拖部分成员）视为中断语义，回到默认偏移。
 */
export function recordDragAfterClone(
  state: IDuplicateState,
  draggedIds: readonly string[],
  selectedIds: readonly string[],
  dx: number,
  dy: number,
): IDuplicateState {
  if (
    !state.lastClonedIds ||
    !sameIdSet(draggedIds, state.lastClonedIds) ||
    !sameIdSet(selectedIds, state.lastClonedIds)
  ) {
    return resetDuplicateState();
  }
  return {
    lastClonedIds: [...state.lastClonedIds],
    step: { dx: state.step.dx + dx, dy: state.step.dy + dy },
  };
}

/** 选区切走即重置（空选区、点其它件、框选新集合） */
export function noteSelection(
  state: IDuplicateState,
  selectedIds: readonly string[],
): IDuplicateState {
  if (!state.lastClonedIds) return state;
  return sameIdSet(selectedIds, state.lastClonedIds) ? state : resetDuplicateState();
}

/** 无序集合相等（选区/级联展开顺序不应影响连拍记忆） */
export function sameIdSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  for (const id of b) if (!set.has(id)) return false;
  return true;
}
