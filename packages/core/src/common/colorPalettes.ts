import { contrastTextOn } from './contrast';
import { resolveThemeFill } from './darkSurface';
import { defaultTextColor } from './theme';

/** 全仓库画布色板的中文语义名（UI tooltip/aria 单源；无映射的自定义色回落 hex 本身） */
export const COLOR_LABELS: Record<string, string> = {
  '#fff3b0': '奶油黄',
  '#ffe4c4': '蜜桃橙',
  '#f9d3e0': '樱花粉',
  '#e9d5ff': '薰衣草紫',
  '#c9e3f7': '晴空蓝',
  '#c8ecd0': '薄荷绿',
  '#ccfbf1': '浅青绿',
  '#f1f5f9': '暖云灰',
  '#e8f0fb': '云蓝',
  '#d1fae5': '薄荷绿',
  '#fde8e8': '樱花粉',
  '#fef3c7': '奶油黄',
  '#ede9fe': '薰衣草紫',
  '#ffedd5': '柔杏橙',
  '#cffafe': '晴青蓝',
  '#ffffff': '纯白',
  '#000000': '纯黑',
  '#f9fafb': '雾白',
  '#4b5563': '石板灰',
  '#64748b': '云岩灰',
  '#1f2937': '炭黑',
  '#2563eb': '钴蓝',
  '#dc2626': '朱红',
  '#059669': '翠绿',
  '#d97706': '琥珀橙',
  '#f59e0b': '琥珀橙',
  '#1e293b': '墨蓝',
  '#10b981': '翡翠绿',
  '#f43f5e': '玫瑰红',
  '#3b82f6': '天青蓝',
  '#8b5cf6': '紫罗兰',
  '#06b6d4': '青碧',
};

export function colorLabel(hex: string): string {
  return COLOR_LABELS[hex.toLowerCase()] ?? hex;
}

/** 画笔/连线共用六色（docs/04-widgets-and-diagrams/widget-system.md 工具默认参数节） */
export const PEN_COLOR_PALETTE = [
  '#4b5563',
  '#1f2937',
  '#2563eb',
  '#dc2626',
  '#059669',
  '#d97706',
] as const;

/** 便签默认色与底色色板（工具坞二级菜单与 ActionBar 便签色 popover 共用） */
export const STICKY_DEFAULT_COLOR = '#fff3b0';
export const STICKY_COLOR_PALETTE = [
  '#fff3b0',
  '#ffe4c4',
  '#f9d3e0',
  '#e9d5ff',
  '#c9e3f7',
  '#c8ecd0',
  '#ccfbf1',
  '#f1f5f9',
] as const;
export const STICKY_COLOR_OPTIONS = STICKY_COLOR_PALETTE.map((hex) => ({
  id: hex,
  label: colorLabel(hex),
  swatch: hex,
}));

/** 图形内文字默认色 / 深填充上的浅色（docs/04-widgets-and-diagrams/flowchart.md） */
export const SHAPE_TEXT_COLOR = '#333333';
export const SHAPE_TEXT_LIGHT_COLOR = '#ffffff';

/** 默认字色自适应（docs/04-widgets-and-diagrams/flowchart.md）：实色填充深到 #333333 不达 AA（4.5:1）
 *  时切浅色；无填充（文字直对画布底）走主题默认 defaultTextColor()。per-实例 textColor 恒优先。 */
export function defaultTextColorForFill(
  fill: 'solid' | 'none' | undefined,
  color: string | undefined,
): string {
  if (fill === 'none' || !color) return defaultTextColor();
  return contrastTextOn(resolveThemeFill(color), SHAPE_TEXT_COLOR, SHAPE_TEXT_LIGHT_COLOR);
}
