import type { IDataEngineService, IFrameLookup } from '../../types';
import { filterUnlockedIds } from './lockOps';

/** 删除选中（从 SelectorService 拆出，守 400 行）：锁定过滤 + 容器级联 + 一次事务。 */
export function removeSelectedWithLock(
  engine: IDataEngineService,
  frames: IFrameLookup | null,
  selected: readonly string[],
  setSelected: (ids: string[]) => void,
): void {
  const ids = filterUnlockedIds(engine, selected);
  if (ids.length === 0) return;
  const all = frames ? frames.expandForCascade(ids) : ids;
  engine.removeByIds(all);
  setSelected([]);
}
