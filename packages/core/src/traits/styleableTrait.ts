import { STICKY_COLOR_OPTIONS } from '../common/colorPalettes';
import {
  WIDGET_REGISTRY,
  type IActionBarOption,
  type IWidgetStaticTraits,
  type StyleKey,
  type WidgetColorKind,
} from '../types';
import { LINE_PALETTE, SHAPE_PALETTE, swatches } from './actionBarTrait';

function traitsOf(type: string): IWidgetStaticTraits | null {
  if (!Object.prototype.hasOwnProperty.call(WIDGET_REGISTRY, type)) return null;
  return WIDGET_REGISTRY[type as keyof typeof WIDGET_REGISTRY].traits;
}

/** 空心无填充判定（小地图色点与格式刷粘贴共源） */
export function isHollowFill(data: { fill?: unknown }): boolean {
  return typeof data.fill === 'string' && data.fill === 'none';
}

export function colorKindOf(type: string): WidgetColorKind {
  return traitsOf(type)?.colorKind ?? 'none';
}

export function defaultColorOf(type: string): string {
  return traitsOf(type)?.defaultColor ?? '#1f2937';
}

export function supportsMultiSelectBorder(type: string): boolean {
  return traitsOf(type)?.multiSelectBorder === true;
}

export function multiSelectFontSizeOf(type: string): number | undefined {
  return traitsOf(type)?.multiSelectFontSize;
}

/** 单选属性栏是否展示格式刷效率动作（多选 '*' 或未知类型默认展示） */
export function supportsActionBarStyleBrush(type: string): boolean {
  return traitsOf(type)?.actionBarStyleBrush ?? true;
}

/** 跨类型格式刷允许写入目标类型的样式白名单 */
export function styleBrushKeysOf(type: string): readonly StyleKey[] {
  return traitsOf(type)?.styleBrushKeys ?? [];
}

/** 读取控件在多选颜色槽位中的有效值：无填充优先于残留 color */
export function effectiveMultiSelectColor(type: string, data: Record<string, unknown>): string {
  if (colorKindOf(type) === 'fill-hollowable' && isHollowFill(data)) return 'none';
  if (typeof data.color === 'string') return data.color;
  return defaultColorOf(type);
}

export interface IMultiSelectColorSlot {
  readonly label: string;
  readonly icon: string;
  readonly options: IActionBarOption[];
}

/** 多选颜色槽位交集判定：根据静态 colorKind 组合返回对应色板与标签，无交集返回 null */
export function resolveMultiSelectColorSlot(
  types: ReadonlySet<string>,
): IMultiSelectColorSlot | null {
  if (types.size === 0) return null;
  const kinds = new Set<WidgetColorKind>();
  for (const t of types) {
    const k = colorKindOf(t);
    if (k === 'none') return null;
    kinds.add(k);
  }
  if (kinds.size === 1) {
    if (kinds.has('sticky-paper')) {
      return { label: '便签色', icon: 'sticky', options: STICKY_COLOR_OPTIONS };
    }
    if (kinds.has('fill-hollowable')) {
      return {
        label: '填充色',
        icon: 'shape',
        options: [...swatches(SHAPE_PALETTE), { id: 'none', label: '无填充', icon: 'border-none' }],
      };
    }
    if (kinds.has('stroke')) {
      return { label: '线条色', icon: 'connector', options: swatches(LINE_PALETTE) };
    }
  }
  if (kinds.size === 2 && kinds.has('fill-hollowable') && kinds.has('sticky-paper')) {
    return { label: '填充色', icon: 'shape', options: swatches(SHAPE_PALETTE) };
  }
  return null;
}
