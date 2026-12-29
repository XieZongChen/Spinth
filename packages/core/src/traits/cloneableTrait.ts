import { getWidgetStaticTraits } from '../types';

const DEFAULT_CLONE_RANK = 2;

/** 克隆/粘贴建序（小者先建）：容器先于子件、生命线先于激活条，其余保持原相对序 */
export function cloneRankOf(type: string): number {
  return getWidgetStaticTraits(type)?.cloneRank ?? DEFAULT_CLONE_RANK;
}

/** 按注册表 refFields 声明重映射副本引用字段：批内目标映射为新 id；批外按 onMissing 置 null 或删除自有键 */
export function remapWidgetRefs(
  moved: Record<string, unknown>,
  src: Record<string, unknown>,
  type: string,
  idMap: ReadonlyMap<string, string>,
): void {
  const refFields = getWidgetStaticTraits(type)?.refFields;
  if (!refFields || refFields.length === 0) return;
  for (const { field, onMissing } of refFields) {
    const raw = src[field];
    if (typeof raw === 'string' && idMap.has(raw)) {
      moved[field] = idMap.get(raw)!;
    } else if (onMissing === 'null') {
      moved[field] = null;
    } else {
      delete moved[field];
    }
  }
}
