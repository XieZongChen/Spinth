import type { IWidgetData } from '../../types';

/** 格式刷样式白名单（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：
 *  几何/内容/结构/locked 永不进入。 */
const STYLE_KEYS = [
  'color',
  'fill',
  'borderColor',
  'borderWidth',
  'borderStyle',
  'strokeWidth',
  'dashed',
  'lineType',
  'startArrow',
  'endArrow',
  'fontSize',
  'textColor',
  'align',
  'lineHeight',
  'fontFamily',
  'headerBg',
  'titleColor',
] as const;

export type StyleKey = (typeof STYLE_KEYS)[number];
export type IStyleBrush = Partial<Record<StyleKey, unknown>>;

const TYPE_KEYS: Partial<Record<IWidgetData['type'], ReadonlyArray<StyleKey>>> = {
  SHAPE: [
    'color',
    'fill',
    'borderColor',
    'borderWidth',
    'borderStyle',
    'fontSize',
    'textColor',
    'align',
    'lineHeight',
    'fontFamily',
  ],
  TEXT: ['fontSize', 'textColor', 'align', 'lineHeight', 'fontFamily'],
  STICKY: ['color', 'fontSize', 'textColor', 'align', 'lineHeight', 'fontFamily'],
  LINE: [
    'color',
    'strokeWidth',
    'dashed',
    'lineType',
    'startArrow',
    'endArrow',
    'fontSize',
    'textColor',
  ],
  PEN: ['color', 'strokeWidth'],
  SYMBOL: ['color'],
  FRAME: ['color', 'fill', 'borderColor', 'borderWidth', 'borderStyle', 'titleColor'],
  COMPARTMENT: ['color', 'headerBg', 'borderColor', 'borderWidth'],
};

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

/** 按目标控件类型过滤白名单；跨类型格式刷不会写入不存在的 schema 字段。 */
export function filterStylePatchForType(
  brush: IStyleBrush,
  targetType: IWidgetData['type'],
): Record<string, unknown> {
  const allowed = TYPE_KEYS[targetType];
  if (!allowed) return {};
  const out: Record<string, unknown> = {};
  for (const key of allowed) {
    if (brush[key] !== undefined) out[key] = brush[key];
  }
  return out;
}
