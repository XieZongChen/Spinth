import { WIDGET_REGISTRY, type IWidgetStaticTraits } from '../types';

function traitsOf(type: string): IWidgetStaticTraits | null {
  if (!Object.prototype.hasOwnProperty.call(WIDGET_REGISTRY, type)) return null;
  return WIDGET_REGISTRY[type as keyof typeof WIDGET_REGISTRY].traits;
}

/** 返回该控件类型持有资产引用的字段名列表（非资产持有者返回空数组） */
export function assetFieldsOf(type: string): readonly string[] {
  return traitsOf(type)?.assetFields ?? [];
}

/** 遍历单个 Y.Map 记录上的全部字符串资产字段（GC / 迁移 / 离线扫描 / 项目导出共用单源） */
export function forEachAssetFieldInMap(
  map: { get(key: string): unknown },
  visitor: (field: string, value: string) => void,
): void {
  const type = map.get('type');
  if (typeof type !== 'string') return;
  const fields = assetFieldsOf(type);
  if (fields.length === 0) return;
  for (const field of fields) {
    const value = map.get(field);
    if (typeof value === 'string' && value.length > 0) visitor(field, value);
  }
}
