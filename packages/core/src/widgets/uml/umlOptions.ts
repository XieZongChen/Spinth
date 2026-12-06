import type { IActionBarOption, FrameData } from '../../types';
import type { ILineDrawPolicy } from '../line/anchor/lineAxisAnchor';

/** UML / ER 工具的种类与选项（docs/04-widgets-and-diagrams/uml-class-and-er.md）：工具坞三组菜单、kind 记忆与
 *  拉线策略单源。UmlService 只按本表转发，不硬编码关系样式。 */

export const UML_ELEMENT_KINDS = ['class', 'interface', 'entity', 'package'] as const;
export type UmlElementKind = (typeof UML_ELEMENT_KINDS)[number];

export const UML_RELATION_KINDS = [
  'inherit',
  'implement',
  'associate',
  'aggregate',
  'compose',
  'depend',
] as const;
export type UmlRelationKind = (typeof UML_RELATION_KINDS)[number];

export const ER_RELATION_KINDS = ['er-1-1', 'er-1-n', 'er-01-n', 'er-n-m'] as const;
export type ErRelationKind = (typeof ER_RELATION_KINDS)[number];

export const UML_KINDS = [
  ...UML_ELEMENT_KINDS,
  ...UML_RELATION_KINDS,
  ...ER_RELATION_KINDS,
] as const;
export type UmlKind = (typeof UML_KINDS)[number];
export const UML_DEFAULT_KIND: UmlKind = 'class';

export const UML_ELEMENT_OPTIONS: IActionBarOption[] = [
  { id: 'class', label: '类', icon: 'shape-rect' },
  { id: 'interface', label: '接口', icon: 'text' },
  { id: 'entity', label: '实体表', icon: 'shape-eng-database' },
  { id: 'package', label: '包', icon: 'frame' },
];

export const UML_RELATION_OPTIONS: IActionBarOption[] = [
  { id: 'inherit', label: '继承', icon: 'arrow-hollow-triangle' },
  { id: 'implement', label: '实现', icon: 'arrow-dashed-hollow-triangle' },
  { id: 'associate', label: '关联', icon: 'arrow-open' },
  { id: 'aggregate', label: '聚合', icon: 'arrow-hollow-diamond' },
  { id: 'compose', label: '组合', icon: 'arrow-diamond' },
  { id: 'depend', label: '依赖', icon: 'arrow-dashed-open' },
];

export const ER_RELATION_OPTIONS: IActionBarOption[] = [
  { id: 'er-1-1', label: '1:1', text: '1:1' },
  { id: 'er-1-n', label: '1:N', text: '1:N' },
  { id: 'er-01-n', label: '0..1:N', text: '0:N' },
  { id: 'er-n-m', label: 'N:M', text: 'N:M' },
];

/** 包 = 容器预设（docs/04-widgets-and-diagrams/uml-class-and-er.md）：离开 uml / 切走 package 时必须清空 */
export const UML_PACKAGE_PRESET = (): Partial<FrameData> => ({
  title: 'package',
  fill: 'none',
  borderColor: '#64748b',
});

const normalPolicy = {
  lineType: 'ELBOWED' as const,
  presetOnly: true,
  horizontal: false,
  requireAxisTargets: false,
  freeEnds: false,
  selfMessage: false,
};

export const UML_DRAW_POLICIES: Readonly<
  Record<UmlRelationKind | ErRelationKind, ILineDrawPolicy>
> = {
  inherit: {
    ...normalPolicy,
    style: { lineType: 'ELBOWED', startArrow: 'none', endArrow: 'hollow-triangle', dashed: false },
  },
  implement: {
    ...normalPolicy,
    style: { lineType: 'ELBOWED', startArrow: 'none', endArrow: 'hollow-triangle', dashed: true },
  },
  associate: {
    ...normalPolicy,
    style: { lineType: 'ELBOWED', startArrow: 'none', endArrow: 'arrow', dashed: false },
  },
  aggregate: {
    ...normalPolicy,
    style: {
      lineType: 'ELBOWED',
      startArrow: 'hollow-diamond',
      endArrow: 'none',
      dashed: false,
    },
  },
  compose: {
    ...normalPolicy,
    style: { lineType: 'ELBOWED', startArrow: 'diamond', endArrow: 'none', dashed: false },
  },
  depend: {
    ...normalPolicy,
    style: { lineType: 'ELBOWED', startArrow: 'none', endArrow: 'arrow', dashed: true },
  },
  'er-1-1': {
    ...normalPolicy,
    style: { lineType: 'ELBOWED', startArrow: 'er-one', endArrow: 'er-one', dashed: false },
  },
  'er-1-n': {
    ...normalPolicy,
    style: { lineType: 'ELBOWED', startArrow: 'er-one', endArrow: 'er-many', dashed: false },
  },
  'er-01-n': {
    ...normalPolicy,
    style: {
      lineType: 'ELBOWED',
      startArrow: 'er-zero-one',
      endArrow: 'er-zero-many',
      dashed: false,
    },
  },
  'er-n-m': {
    ...normalPolicy,
    style: { lineType: 'ELBOWED', startArrow: 'er-many', endArrow: 'er-many', dashed: false },
  },
};

export function isUmlKind(id: string): id is UmlKind {
  return (UML_KINDS as readonly string[]).includes(id);
}

export function isUmlElementKind(id: string): id is UmlElementKind {
  return (UML_ELEMENT_KINDS as readonly string[]).includes(id);
}

export function isUmlRelationKind(id: string): id is UmlRelationKind | ErRelationKind {
  return (
    (UML_RELATION_KINDS as readonly string[]).includes(id) ||
    (ER_RELATION_KINDS as readonly string[]).includes(id)
  );
}
