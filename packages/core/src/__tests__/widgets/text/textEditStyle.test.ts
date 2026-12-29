import { describe, expect, it } from 'vitest';
import { setTextTheme } from '../../../common/theme';
import { textEditStyleOf } from '../../../widgets/text/textEditSession';
import { stickyEditStyleOf } from '../../../widgets/sticky/stickyEditSession';
import { shapeEditStyleOf } from '../../../widgets/shape/shapeEditSession';
import { symbolEditStyleOf } from '../../../widgets/symbol/symbolEditSession';
import { STICKY_TEXT_COLOR } from '../../../widgets/sticky/stickyVm';
import { CANVAS_FONT_HAND, CANVAS_FONT_MONO, CANVAS_FONT_SANS } from '../../../common/font';

/**
 * 编辑样式字色单源（docs/04-widgets-and-diagrams/flowchart.md）：SHAPE 编辑器
 * 字色与渲染 resolveShapeTextStyle 同走 defaultTextColorForFill——黑填充
 * 自适应白字、无填充随主题；TEXT 随主题、STICKY 恒浅黄底深字、SYMBOL 固定 sans。
 */

describe('各控件编辑样式单源（与渲染排版对齐）', () => {
  it('SHAPE 黑填充：编辑器字色 = #ffffff，默认居中', () => {
    const st = shapeEditStyleOf({ fill: 'solid', color: '#000000' });
    expect(st.color).toBe('#ffffff');
    expect(st.textAlign).toBe('center');
  });

  it('SHAPE 浅填充：维持 #333333', () => {
    expect(shapeEditStyleOf({ fill: 'solid', color: '#e8f0fb' }).color).toBe('#333333');
    expect(shapeEditStyleOf({}).color).toBe('#333333');
  });

  it('SHAPE 无填充随主题：dark = #ededf2，内置浅语义色暗色翻白', () => {
    setTextTheme('dark');
    try {
      expect(shapeEditStyleOf({ fill: 'none', color: '#000000' }).color).toBe('#ededf2');
      expect(shapeEditStyleOf({}).color).toBe('#ededf2');
      expect(shapeEditStyleOf({ fill: 'solid', color: '#e8f0fb' }).color).toBe('#ffffff');
      expect(shapeEditStyleOf({ fill: 'solid', color: '#f5e6d3' }).color).toBe('#333333');
    } finally {
      setTextTheme('light');
    }
    expect(shapeEditStyleOf({ fill: 'none' }).color).toBe('#333333');
  });

  it('SHAPE per-实例 textColor 恒优先', () => {
    expect(shapeEditStyleOf({ textColor: '#dc2626', fill: 'solid', color: '#000000' }).color).toBe(
      '#dc2626',
    );
  });

  it('四型字族同源：缺省 sans / 显式 mono / hand；SYMBOL 固定 sans', () => {
    expect(textEditStyleOf({}).fontFamily).toBe(CANVAS_FONT_SANS);
    expect(stickyEditStyleOf({ fontFamily: 'mono' }).fontFamily).toBe(CANVAS_FONT_MONO);
    expect(shapeEditStyleOf({ fontFamily: 'hand' }).fontFamily).toBe(CANVAS_FONT_HAND);
    expect(symbolEditStyleOf({}).fontFamily).toBe(CANVAS_FONT_SANS);
  });

  it('TEXT 随主题、STICKY 两主题均保持深字', () => {
    expect(textEditStyleOf({}).color).toBe('#333333');
    setTextTheme('dark');
    try {
      expect(textEditStyleOf({}).color).toBe('#ededf2');
    } finally {
      setTextTheme('light');
    }
    expect(stickyEditStyleOf({}).color).toBe(STICKY_TEXT_COLOR);
    setTextTheme('dark');
    try {
      expect(stickyEditStyleOf({}).color).toBe(STICKY_TEXT_COLOR);
    } finally {
      setTextTheme('light');
    }
  });
});
