/**
 * COMPARTMENT ActionBar schema 项（specs/uml-er §4.4）：变体 / 构造型 /
 * 分栏数 / 背景色 / 边框色。变体/构造型/分栏走 styleCommands 分流到
 * CompartmentService；颜色走通用 updateSelectedStyle。
 */
import type { IActionBarItem } from '../../types';
import { SHAPE_BORDER_PALETTE, SHAPE_PALETTE, swatches } from '../../actionBarOptions';

const SECTION_COUNT_OPTIONS = [1, 2, 3].map((n) => ({
  id: String(n),
  label: n === 1 ? '一栏' : n === 2 ? '两栏' : '三栏',
  icon: 'text' as const,
}));

export function compartmentActionBarItems(data: Record<string, unknown>): IActionBarItem[] {
  const variant = data.variant === 'entity' ? 'entity' : 'class';
  const sectionCount = Math.max(
    1,
    Math.min(3, Array.isArray(data.sections) ? data.sections.length : 1),
  );
  return [
    {
      id: 'variant',
      kind: 'popover',
      label: '变体',
      value: variant,
      options: [
        { id: 'class', label: '类', icon: 'shape-rect' },
        { id: 'entity', label: '实体', icon: 'shape-eng-database' },
      ],
    },
    ...(variant === 'class'
      ? [
          {
            id: 'stereotype',
            kind: 'popover' as const,
            label: '构造型',
            value: typeof data.stereotype === 'string' ? data.stereotype : 'none',
            options: [
              { id: 'none', label: '无', icon: 'text' },
              { id: 'interface', label: 'interface', icon: 'text' },
              { id: 'abstract', label: 'abstract', icon: 'text' },
              { id: 'enum', label: 'enum', icon: 'text' },
            ],
          },
          {
            id: 'sectionCount',
            kind: 'popover' as const,
            label: '分栏',
            value: String(sectionCount),
            options: SECTION_COUNT_OPTIONS,
          },
        ]
      : []),
    {
      id: 'color',
      kind: 'popover',
      label: '背景色',
      value: String(data.color ?? ''),
      options: swatches(SHAPE_PALETTE),
    },
    {
      id: 'borderColor',
      kind: 'popover',
      label: '边框色',
      value: String(data.borderColor ?? ''),
      options: swatches(SHAPE_BORDER_PALETTE),
    },
  ];
}
