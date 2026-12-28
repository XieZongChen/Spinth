/**
 * COMPARTMENT ActionBar schema 项（docs/04-widgets-and-diagrams/uml-class-and-er.md）：变体 / 构造型 /
 * 分栏数 / 背景色 / 边框色。变体/构造型/分栏走 styleCommands 分流到
 * CompartmentService；颜色走通用 updateSelectedStyle。
 */
import type { IActionBarItem } from '../../types';
import { SHAPE_BORDER_PALETTE, SHAPE_PALETTE, swatches } from '../../traits/actionBarTrait';

const SECTION_COUNT_OPTIONS = [1, 2, 3].map((n) => ({
  id: String(n),
  label: n === 1 ? '一栏' : n === 2 ? '两栏' : '三栏',
  text: String(n),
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
      group: 'form' as const,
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
            group: 'form' as const,
            kind: 'popover' as const,
            label: '构造型',
            value: typeof data.stereotype === 'string' ? data.stereotype : 'none',
            options: [
              { id: 'none', label: '无', text: '无' },
              { id: 'interface', label: 'interface', text: '«I»' },
              { id: 'abstract', label: 'abstract', text: '«A»' },
              { id: 'enum', label: 'enum', text: '«E»' },
            ],
          },
          {
            id: 'sectionCount',
            group: 'form' as const,
            kind: 'popover' as const,
            label: '分栏',
            value: String(sectionCount),
            options: SECTION_COUNT_OPTIONS,
          },
        ]
      : []),
    {
      id: 'color',
      group: 'style' as const,
      kind: 'popover',
      label: '背景色',
      value: String(data.color ?? ''),
      allowCustomColor: true,
      options: swatches(SHAPE_PALETTE),
    },
    {
      id: 'borderColor',
      group: 'style' as const,
      kind: 'popover',
      label: '边框色',
      value: String(data.borderColor ?? ''),
      allowCustomColor: true,
      options: swatches(SHAPE_BORDER_PALETTE),
    },
  ];
}
