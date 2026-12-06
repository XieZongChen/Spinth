import { describe, expect, it } from 'vitest';
import {
  ER_RELATION_OPTIONS,
  UML_DRAW_POLICIES,
  UML_ELEMENT_OPTIONS,
  UML_KINDS,
  UML_PACKAGE_PRESET,
  UML_RELATION_OPTIONS,
  isUmlElementKind,
  isUmlKind,
  isUmlRelationKind,
} from '../../../widgets/uml/umlOptions';

describe('UML / ER 选项与关系策略（docs/04-widgets-and-diagrams/uml-class-and-er.md）', () => {
  it('三组菜单顺序与 id 单源', () => {
    expect(UML_ELEMENT_OPTIONS.map((o) => o.id)).toEqual([
      'class',
      'interface',
      'entity',
      'package',
    ]);
    expect(UML_RELATION_OPTIONS.map((o) => o.id)).toEqual([
      'inherit',
      'implement',
      'associate',
      'aggregate',
      'compose',
      'depend',
    ]);
    expect(ER_RELATION_OPTIONS.map((o) => o.id)).toEqual(['er-1-1', 'er-1-n', 'er-01-n', 'er-n-m']);
    expect(UML_KINDS).toHaveLength(14);
  });

  it('UML 关系图标两两互异；ER 关系用纯文本短标识', () => {
    const icons = UML_RELATION_OPTIONS.map((o) => o.icon);
    expect(new Set(icons).size).toBe(UML_RELATION_OPTIONS.length);
    expect(icons).toContain('arrow-dashed-hollow-triangle');
    expect(icons).toContain('arrow-dashed-open');
    expect(ER_RELATION_OPTIONS.map((o) => [o.id, o.label, o.text])).toEqual([
      ['er-1-1', '1:1', '1:1'],
      ['er-1-n', '1:N', '1:N'],
      ['er-01-n', '0..1:N', '0:N'],
      ['er-n-m', 'N:M', 'N:M'],
    ]);
    expect(ER_RELATION_OPTIONS.every((o) => o.icon === undefined)).toBe(true);
  });

  it('10 种关系都是 presetOnly ELBOWED 普通折线，箭头映射正确', () => {
    expect(Object.keys(UML_DRAW_POLICIES)).toHaveLength(10);
    for (const policy of Object.values(UML_DRAW_POLICIES)) {
      expect(policy.presetOnly).toBe(true);
      expect(policy.style.lineType).toBe('ELBOWED');
      expect(policy.requireAxisTargets).toBe(false);
      expect(policy.freeEnds).toBe(false);
      expect(policy.selfMessage).toBe(false);
    }
    expect(UML_DRAW_POLICIES.inherit.style).toMatchObject({
      endArrow: 'hollow-triangle',
      dashed: false,
    });
    expect(UML_DRAW_POLICIES.implement.style).toMatchObject({
      endArrow: 'hollow-triangle',
      dashed: true,
    });
    expect(UML_DRAW_POLICIES.aggregate.style).toMatchObject({
      startArrow: 'hollow-diamond',
      endArrow: 'none',
    });
    expect(UML_DRAW_POLICIES.compose.style).toMatchObject({
      startArrow: 'diamond',
      endArrow: 'none',
    });
    expect(UML_DRAW_POLICIES['er-1-n'].style).toMatchObject({
      startArrow: 'er-one',
      endArrow: 'er-many',
    });
  });

  it('package 预设与类型守卫', () => {
    expect(UML_PACKAGE_PRESET()).toEqual({
      title: 'package',
      fill: 'none',
      borderColor: '#64748b',
    });
    expect(isUmlKind('class')).toBe(true);
    expect(isUmlKind('message')).toBe(false);
    expect(isUmlElementKind('package')).toBe(true);
    expect(isUmlElementKind('inherit')).toBe(false);
    expect(isUmlRelationKind('er-n-m')).toBe(true);
    expect(isUmlRelationKind('entity')).toBe(false);
  });
});
