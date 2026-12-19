import { describe, expect, it } from 'vitest';
import { darkenHex } from '../../../common/color';
import {
  resolveShapeStyle,
  SHAPE_DEFAULT_STROKE_WIDTH,
  SHAPE_DERIVED_BORDER_DARKEN,
  SHAPE_WHITE_BORDER_COLOR,
} from '../../../widgets/shape/shapeStyle';

/** 形状样式解析单源（docs/04-widgets-and-diagrams/flowchart.md） */

describe('resolveShapeStyle 缺省（老文档零迁移）', () => {
  it('无新字段：内置浅语义色边框走柔和同色系（#e8f0fb → #93c5fd），自定义色仍压暗 18%', () => {
    const s = resolveShapeStyle({ color: '#e8f0fb', borderStyle: 'solid' });
    expect(s).toEqual({
      fill: true,
      fillColor: 0xe8f0fb,
      strokeColor: 0x93c5fd,
      strokeWidth: SHAPE_DEFAULT_STROKE_WIDTH,
      dashed: false,
    });
    const custom = resolveShapeStyle({ color: '#d8e4c8', borderStyle: 'solid' });
    expect(custom.strokeColor).toBe(darkenHex('#d8e4c8', SHAPE_DERIVED_BORDER_DARKEN));
  });

  it('纯白填充无显式 borderColor：特判柔和灰 slate-300 避免脏灰', () => {
    const s = resolveShapeStyle({ color: '#ffffff', borderStyle: 'solid' });
    expect(s.strokeColor).toBe(SHAPE_WHITE_BORDER_COLOR);
  });

  it('borderStyle dashed → dashed（宽/色仍独立可配）', () => {
    const s = resolveShapeStyle({
      color: '#e8f0fb',
      borderStyle: 'dashed',
      borderWidth: 4,
      borderColor: '#dc2626',
    });
    expect(s.dashed).toBe(true);
    expect(s.strokeWidth).toBe(4);
    expect(s.strokeColor).toBe(0xdc2626);
  });
});

describe('resolveShapeStyle 白底黑框组合（G-01/G-02）', () => {
  it('fill none → 只描边；borderColor 固定不随填充色变化', () => {
    const s = resolveShapeStyle({
      color: '#ffffff',
      borderStyle: 'solid',
      borderColor: '#000000',
      borderWidth: 2,
      fill: 'none',
    });
    expect(s.fill).toBe(false);
    expect(s.fillColor).toBe(0xffffff);
    expect(s.strokeColor).toBe(0x000000);
    expect(s.strokeWidth).toBe(2);
  });
});
