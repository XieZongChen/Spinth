import { afterEach, describe, expect, it } from 'vitest';
import { contrastRatio } from '../../common/contrast';
import { darkSurfaceOf, resolveThemeBorder, resolveThemeFill } from '../../common/darkSurface';
import { setTextTheme } from '../../platform/textEngine/theme';
import { defaultTextColorForFill, resolveShapeStyle } from '../../widgets/shape/shapeStyle';

const BUILTIN_LIGHT_FILLS = [
  '#e8f0fb',
  '#eff6ff',
  '#eef2ff',
  '#d1fae5',
  '#ecfdf5',
  '#fde8e8',
  '#fef2f2',
  '#fef3c7',
  '#fffbeb',
  '#ede9fe',
  '#f5f3ff',
  '#ffedd5',
  '#cffafe',
  '#ffffff',
  '#f1f5f9',
  '#f8fafc',
];

describe('darkSurface 暗色主题材质投影单源', () => {
  afterEach(() => {
    setTextTheme('light');
  });

  it('浅色主题：所有填充与边框原样返回，不做映射', () => {
    setTextTheme('light');
    for (const hex of BUILTIN_LIGHT_FILLS) {
      expect(darkSurfaceOf(hex)).toBeNull();
      expect(resolveThemeFill(hex)).toBe(hex);
    }
    expect(resolveThemeBorder('#93c5fd')).toBe('#93c5fd');
  });

  it('深色主题：内置浅色映射为高对比暗面（浅字对比度 ≥ 7:1），自定义色原样保留', () => {
    setTextTheme('dark');
    for (const hex of BUILTIN_LIGHT_FILLS) {
      const pair = darkSurfaceOf(hex);
      expect(pair, hex).not.toBeNull();
      expect(contrastRatio('#ffffff', pair!.fill), hex).toBeGreaterThanOrEqual(7);
      expect(defaultTextColorForFill('solid', hex), hex).toBe('#ffffff');
    }
    // 用户自定义色不受影响
    expect(darkSurfaceOf('#123456')).toBeNull();
    expect(resolveThemeFill('#123456')).toBe('#123456');
    expect(resolveThemeBorder('#123456')).toBe('#123456');
  });

  it('resolveShapeStyle 深色主题：默认云蓝与模板柔和边框自动协同投影', () => {
    setTextTheme('dark');
    const def = resolveShapeStyle({ color: '#e8f0fb', borderStyle: 'solid' });
    expect(def.fillColor).toBe(0x1e2a3d);
    expect(def.strokeColor).toBe(0x3b82f6);

    const tpl = resolveShapeStyle({
      color: '#ecfdf5',
      borderColor: '#6ee7b7',
      borderStyle: 'solid',
    });
    expect(tpl.fillColor).toBe(0x163028);
    expect(tpl.strokeColor).toBe(0x34d399);
  });
});
