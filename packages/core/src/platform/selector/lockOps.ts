import type { IDataEngineService, IHistoryService } from '../../types';

/** 锁定拦截轻提示码（文案由懒加载 ToolUsageHint 映射，避免首屏核心包体积膨胀） */
export const LOCKED_HINT_CODE = '@locked';

/** 混合选区跳过锁定件的轻提示码 */
export const lockedSkippedCode = (n: number): string => `@locked-skip:${n}`;

/** 元素锁定纯判定/批处理（docs/03-render-and-interaction/selection-and-transform.md）：
 *  所有交互守卫共用一个读取口径；缺省/非法值都按未锁定处理。 */
export function isWidgetLocked(
  engine: Pick<IDataEngineService, 'getModelById'> | null,
  id: string,
): boolean {
  if (!engine || typeof engine.getModelById !== 'function') return false;
  const model = engine.getModelById(id);
  const data =
    typeof model?.toJSON === 'function' ? (model.toJSON() as { locked?: unknown }) : undefined;
  return data?.locked === true;
}

export function filterUnlockedIds(
  engine: Pick<IDataEngineService, 'getModelById'> | null,
  ids: readonly string[],
): string[] {
  return ids.filter((id) => !isWidgetLocked(engine, id));
}

export function hasLockedInSelection(
  engine: Pick<IDataEngineService, 'getModelById'> | null,
  ids: readonly string[],
): boolean {
  return ids.some((id) => isWidgetLocked(engine, id));
}

export function allLockedInSelection(
  engine: Pick<IDataEngineService, 'getModelById'> | null,
  ids: readonly string[],
): boolean {
  return ids.length > 0 && ids.every((id) => isWidgetLocked(engine, id));
}

/** 锁/解锁一批选中：任一未锁 → 锁全部未锁；全锁 → 显式写 false。
 *  单事务 + stopCapturing = 一步撤销。DataProcessor 无删键 API，解锁用 false
 *  延续 optional 字段的「缺省即未锁」语义。 */
export function toggleLockSelection(
  engine: Pick<IDataEngineService, 'getModelById' | 'transact'> | null,
  history: Pick<IHistoryService, 'stopCapturing'> | null,
  ids: readonly string[],
): void {
  if (!engine || ids.length === 0) return;
  const unlocking = allLockedInSelection(engine, ids);
  const targets = unlocking ? [...ids] : filterUnlockedIds(engine, ids);
  if (targets.length === 0) return;
  engine.transact(() => {
    for (const id of targets) engine.getModelById(id)?.update({ locked: !unlocking } as never);
  });
  history?.stopCapturing();
}
