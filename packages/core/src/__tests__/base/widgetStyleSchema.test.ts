import { describe, expect, it } from 'vitest';
import { LineSchema } from '../../types';
import { ShapeSchema } from '../../types/widget';

/**
 * 流程图样式批 schema 增量（docs/04-widgets-and-diagrams/flowchart.md）：SHAPE 的
 * borderColor/borderWidth/fill 与 LINE 的 startPort/endPort 均为稀疏可选字段——
 * 缺省态不落盘以保持 Y.Map 紧凑，消费侧按默认值解析；缺省单源在
 * shapeStyle.resolveShapeStyle / lineAnchorFollow 端口分配。
 */

describe('ShapeSchema 流程图样式字段（G-01/G-02）', () => {
  it('缺省字段 parse 等价：三字段均 undefined，不改写数据', () => {
    const parsed = ShapeSchema.parse({
      id: 's1',
      type: 'SHAPE',
      zOrder: 'a',
      shapeType: 'rect',
      color: '#e8f0fb',
      borderStyle: 'solid',
      text: '',
    });
    expect(parsed.borderColor).toBeUndefined();
    expect(parsed.borderWidth).toBeUndefined();
    expect(parsed.fill).toBeUndefined();
  });

  it('新字段显式写入可解析（白底黑框组合）', () => {
    const shape = ShapeSchema.parse({
      id: 's1',
      type: 'SHAPE',
      zOrder: 'a',
      color: '#ffffff',
      borderColor: '#000000',
      borderWidth: 2,
      fill: 'none',
    });
    expect(shape.borderColor).toBe('#000000');
    expect(shape.borderWidth).toBe(2);
    expect(shape.fill).toBe('none');
  });

  it('fill 只收 solid | none（越权值拒绝）', () => {
    expect(() =>
      ShapeSchema.parse({
        id: 's1',
        type: 'SHAPE',
        zOrder: 'a',
        fill: 'transparent',
      }),
    ).toThrow();
  });
});

describe('LineSchema 锚点沿边参数（G-03/G-05）', () => {
  it('缺省 port parse 等价：两端口均 undefined', () => {
    const line = LineSchema.parse({
      id: 'l1',
      type: 'LINE',
      zOrder: 'a',
      points: [
        [0, 0],
        [10, 0],
      ],
    });
    expect(line.startPort).toBeUndefined();
    expect(line.endPort).toBeUndefined();
  });

  it('port 区间 [0,1]，越界拒绝（数据面防越权）', () => {
    const base = {
      id: 'l1',
      type: 'LINE' as const,
      zOrder: 'a',
      points: [
        [0, 0],
        [10, 0],
      ],
    };
    expect(LineSchema.parse({ ...base, startPort: 0, endPort: 1 })).toMatchObject({
      startPort: 0,
      endPort: 1,
    });
    expect(() => LineSchema.parse({ ...base, startPort: -0.1 })).toThrow();
    expect(() => LineSchema.parse({ ...base, endPort: 1.1 })).toThrow();
  });
});
