/**
 * 语义图标名清单（docs/05-ui-and-platform/ui-layer.md）：按用途命名、不按 lucide 原名（解耦图标库）。
 * 名字由 lucide 直映 + 自绘（含 BPMN）两张表单向推导；
 * __tests__/iconRegistry.render.test.tsx 冻结对外清单。
 */
import type { LUCIDE_ICONS } from './lucideIcons';
import type { SVG_ICONS } from './svgIcons';

export type LucideIconName = keyof typeof LUCIDE_ICONS;
export type SvgIconName = keyof typeof SVG_ICONS;
export type IconName = LucideIconName | SvgIconName;

/** 两张表必须无重叠：Extract 非 never 时下面这行赋值即报错（值级断言） */
type _Overlap = Extract<LucideIconName, SvgIconName>;
const _tablesAreDisjoint: _Overlap extends never ? true : never = true;
void _tablesAreDisjoint;
