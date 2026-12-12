/**
 * 语义图标名清单（docs/05-ui-and-platform/ui-layer.md）：按用途命名、不按 lucide 原名（解耦图标库）。
 * 名字由三张表单向推导；__tests__/iconRegistry.render.test.tsx 冻结对外清单。
 */
import type { LUCIDE_ICONS } from './lucideIcons';
import type { SVG_ICONS } from './svgIcons';
import type { BPMN_ICONS } from './bpmnIcons';

export type LucideIconName = keyof typeof LUCIDE_ICONS;
export type SvgIconName = keyof typeof SVG_ICONS;
export type BpmnIconName = keyof typeof BPMN_ICONS;
export type IconName = LucideIconName | SvgIconName | BpmnIconName;

/** 三张表必须两两无重叠：任一 Extract 非 never，下面这行赋值即报错。
 *  （必须是值级断言：只声明 Exclude<…> 类型不会报错——非空元组也是合法类型） */
type _OverlapLucideSvg = Extract<LucideIconName, SvgIconName>;
type _OverlapLucideBpmn = Extract<LucideIconName, BpmnIconName>;
type _OverlapSvgBpmn = Extract<SvgIconName, BpmnIconName>;
const _tablesAreDisjoint: [_OverlapLucideSvg, _OverlapLucideBpmn, _OverlapSvgBpmn] extends [
  never,
  never,
  never,
]
  ? true
  : never = true;
void _tablesAreDisjoint;
