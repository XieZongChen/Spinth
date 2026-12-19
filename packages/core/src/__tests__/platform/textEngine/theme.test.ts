import { describe, expect, it } from 'vitest';
import {
  setTextTheme,
  defaultTextColor,
  defaultLineTextColor,
  defaultCanvasBgColor,
  textThemeVersion,
} from '../../../platform/textEngine/theme';

/** 主题模块纯逻辑（docs/03-render-and-interaction/text-and-editing.md C2）：版本递增守卫 + 双态取色 */

describe('textEngine/theme（docs/03-render-and-interaction/text-and-editing.md C2）', () => {
  it('版本递增：切换主题 +1、同值切换不增（快速路径守卫的防抖语义）', () => {
    const v0 = textThemeVersion();
    setTextTheme('dark');
    expect(textThemeVersion()).toBe(v0 + 1);
    setTextTheme('dark'); // 同值 no-op
    expect(textThemeVersion()).toBe(v0 + 1);
    setTextTheme('light');
    expect(textThemeVersion()).toBe(v0 + 2);
  });

  it('双态取色：dark 用高对比浅灰与暗画布底，light 用柔和深灰与浅画布底；复位保证测试隔离', () => {
    setTextTheme('dark');
    expect(defaultTextColor()).toBe('#ededf2');
    expect(defaultLineTextColor()).toBe('#cbd5e1');
    expect(defaultCanvasBgColor()).toBe('#1b1b22');
    setTextTheme('light');
    expect(defaultTextColor()).toBe('#333333');
    expect(defaultLineTextColor()).toBe('#334155');
    expect(defaultCanvasBgColor()).toBe('#f8f9fa');
  });
});
