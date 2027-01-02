import { describe, expect, it } from 'vitest';
import { LineArrowSchema, LineSchema, type LineArrow } from '../../../types';

const base = {
  id: 'l1',
  type: 'LINE' as const,
  zOrder: 'a0',
  points: [
    [0, 0],
    [100, 0],
  ] as Array<[number, number]>,
};

/** 箭头族（docs/04-widgets-and-diagrams/uml-class-and-er.md、docs/04-widgets-and-diagrams/bpmn.md）：
 *  十一态首尾独立，缺省默认 start=none / end=arrow */
const ALL_ARROWS: LineArrow[] = [
  'none',
  'arrow',
  'solid',
  'diamond',
  'hollow-triangle',
  'hollow-diamond',
  'er-one',
  'er-zero-one',
  'er-many',
  'er-zero-many',
  'hollow-circle',
];

describe('LineSchema 箭头枚举', () => {
  it('十一态首尾独立放行', () => {
    for (const arrow of ALL_ARROWS) {
      const d = LineSchema.parse({ ...base, startArrow: arrow, endArrow: arrow });
      expect(d.startArrow, arrow).toBe(arrow);
      expect(d.endArrow, arrow).toBe(arrow);
    }
  });

  it('LineArrowSchema 选项顺序固定（UI 面板同源）', () => {
    expect(LineArrowSchema.options).toEqual(ALL_ARROWS);
  });

  it('既有默认值与 strip 语义不回归', () => {
    const def = LineSchema.parse(base);
    expect(def.startArrow).toBe('none');
    expect(def.endArrow).toBe('arrow');
    expect(def.lineType).toBe('STRAIGHT');
    expect(def.dashed).toBe(false);
  });

  it('未知枚举值仍被拒', () => {
    expect(() => LineSchema.parse({ ...base, startArrow: 'triangle' })).toThrow();
    expect(() => LineSchema.parse({ ...base, endArrow: 'crow-foot' })).toThrow();
  });
});
