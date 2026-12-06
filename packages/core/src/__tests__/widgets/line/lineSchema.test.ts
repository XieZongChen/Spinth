import { describe, expect, it } from 'vitest';
import { LineSchema } from '../../../types';

describe('LineSchema pinned 默认值', () => {
  it('缺省解析为 false', () => {
    const line = LineSchema.parse({
      id: 'l1',
      type: 'LINE',
      zOrder: 'a',
      points: [
        [0, 0],
        [10, 0],
      ],
    });
    expect(line.pinned).toBe(false);
  });
});

describe('LineSchema 箭头默认值（旧文档零迁移）', () => {
  it('缺省 start=none、end=arrow', () => {
    const line = LineSchema.parse({
      id: 'l1',
      type: 'LINE',
      zOrder: 'a',
      points: [
        [0, 0],
        [10, 0],
      ],
    });
    expect(line.startArrow).toBe('none');
    expect(line.endArrow).toBe('arrow');
  });
});

describe('LineSchema 两端标签（docs/04-widgets-and-diagrams/uml-class-and-er.md）', () => {
  const base = {
    id: 'l1',
    type: 'LINE' as const,
    zOrder: 'a',
    points: [
      [0, 0],
      [10, 0],
    ] as Array<[number, number]>,
  };

  it('合法值：1 / 0..* / 角色名，两端独立', () => {
    const line = LineSchema.parse({ ...base, startLabel: '1', endLabel: '0..*' });
    expect(line.startLabel).toBe('1');
    expect(line.endLabel).toBe('0..*');
    const one = LineSchema.parse({ ...base, startLabel: 'owner' });
    expect(one.startLabel).toBe('owner');
    expect(one.endLabel).toBeUndefined();
  });

  it('64 字符合法、65 字符拒绝', () => {
    expect(LineSchema.parse({ ...base, startLabel: 'x'.repeat(64) }).startLabel).toHaveLength(64);
    expect(() => LineSchema.parse({ ...base, endLabel: 'x'.repeat(65) })).toThrow();
  });

  it('旧文档缺省 undefined（无 default、无幻影字段）', () => {
    const line = LineSchema.parse(base);
    expect(line.startLabel).toBeUndefined();
    expect(line.endLabel).toBeUndefined();
    expect('startLabel' in line).toBe(false);
    expect('endLabel' in line).toBe(false);
  });
});

describe('LineSchema 空心圆箭头（docs/04-widgets-and-diagrams/bpmn.md）', () => {
  const base = {
    id: 'l1',
    type: 'LINE' as const,
    zOrder: 'a',
    points: [
      [0, 0],
      [10, 0],
    ] as Array<[number, number]>,
  };

  it('hollow-circle 首尾独立放行', () => {
    const line = LineSchema.parse({
      ...base,
      startArrow: 'hollow-circle',
      endArrow: 'hollow-circle',
    });
    expect(line.startArrow).toBe('hollow-circle');
    expect(line.endArrow).toBe('hollow-circle');
  });

  it('未知箭头值仍拒', () => {
    expect(() => LineSchema.parse({ ...base, startArrow: 'circle' })).toThrow();
  });
});
