import { LUCIDE_ICONS, type LucideIconCmp } from './icons/lucideIcons';
import { SVG_ICONS, svgIcon, type SvgIconCmp } from './icons/svgIcons';
import { BPMN_ICONS } from './icons/bpmnIcons';
import type { IconName } from './icons/iconNames';

export type { IconName } from './icons/iconNames';

/**
 * 图标统一封装（docs/05-ui-and-platform/ui-layer.md）：项目内不允许直接 import lucide-react 组件——
 * - 语义名注册表收敛图标选型（换图标集只改 icons/ 下的两张表）
 * - 尺寸/线宽/无障碍语义一处约定（工具图标一律装饰性，aria-hidden）
 * - lucide 无贴切对应的（线型/箭头/边框类）用内联 SVG 自绘（icons/svgIcons.tsx），
 *   造型与 core lineMath 绘制语义一致
 * 注册表拆成 lucide 直映（icons/lucideIcons.tsx）、自绘（icons/svgIcons.tsx）与 BPMN
 * （icons/bpmnIcons.tsx）三张表；iconNames.ts 从三表推导 IconName 并断言键集两两
 * 不重叠，这里合并——Record<IconName, …> 的完备性因此由类型检查保证；本文件不碰图标库。
 */

const ICONS: Record<IconName, LucideIconCmp | SvgIconCmp> = {
  ...LUCIDE_ICONS,
  ...SVG_ICONS,
  ...BPMN_ICONS,
};

export interface IconProps {
  name: IconName;
  /** 逻辑像素尺寸（默认 18，随字号缩放的 UI 用 16/20） */
  size?: number;
  /** 描边宽度（默认 2；小图标建议 1.75 保持通透） */
  strokeWidth?: number;
  className?: string;
}

/** 语义名缺失时的占位（schema icon 配错不破布局——label 仍在 tooltip 兜底） */
const FALLBACK_ICON: SvgIconCmp = svgIcon(<circle cx="12" cy="12" r="3" />);

export function Icon({ name, size = 18, strokeWidth = 2, className }: IconProps) {
  const Cmp = ICONS[name] ?? FALLBACK_ICON;
  return (
    <Cmp
      size={size}
      strokeWidth={strokeWidth}
      className={className}
      aria-hidden
      focusable={false}
    />
  );
}
