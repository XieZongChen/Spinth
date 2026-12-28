import { STYLE_KEYS, type IWidgetData, type StyleKey } from '../../types';
import { styleBrushKeysOf } from '../../traits/styleableTrait';

export type { StyleKey };
export type IStyleBrush = Partial<Record<StyleKey, unknown>>;

/** 从单选数据提取存在的样式键；无任何可提取样式返回 null。 */
export function extractStyleBrush(data: IWidgetData | null | undefined): IStyleBrush | null {
  if (!data) return null;
  const rec = data as unknown as Record<string, unknown>;
  const out: IStyleBrush = {};
  for (const key of STYLE_KEYS) {
    if (rec[key] !== undefined) out[key] = rec[key];
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** 按目标控件类型静态白名单过滤；跨类型格式刷不会写入不存在的 schema 字段。 */
export function filterStylePatchForType(
  brush: IStyleBrush,
  targetType: IWidgetData['type'],
): Record<string, unknown> {
  const allowed = styleBrushKeysOf(targetType);
  if (allowed.length === 0) return {};
  const out: Record<string, unknown> = {};
  for (const key of allowed) {
    if (brush[key] !== undefined) out[key] = brush[key];
  }
  return out;
}
