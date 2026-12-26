// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type ChangeHandler = (e: MediaQueryListEvent) => void;

describe('theme 系统主题监听幂等与手动偏好保护', () => {
  let listeners: ChangeHandler[];

  beforeEach(() => {
    vi.resetModules();
    listeners = [];
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: false,
        media: '(prefers-color-scheme: dark)',
        addEventListener: (_type: string, fn: ChangeHandler) => {
          listeners.push(fn);
        },
        removeEventListener: vi.fn(),
      })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('StrictMode 多次调用 initTheme 只绑定一次 matchMedia 监听', async () => {
    const { initTheme } = await import('../theme');
    initTheme();
    initTheme();
    initTheme();
    expect(listeners).toHaveLength(1);
  });

  it('无保存偏好时跟随系统变化；用户手动切换后系统变化不再覆盖', async () => {
    const { THEME_CHANGE_EVENT, initTheme, toggleTheme } = await import('../theme');
    const events: string[] = [];
    const onTheme = (e: Event) => events.push((e as CustomEvent<string>).detail);
    window.addEventListener(THEME_CHANGE_EVENT, onTheme);

    expect(initTheme()).toBe('light');
    listeners[0]!({ matches: true } as MediaQueryListEvent);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(events).toEqual(['dark']);

    // 用户显式手动切换为浅色（写入 localStorage）
    expect(toggleTheme('dark')).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');

    // 系统再次切换为深色时，必须尊重用户手动偏好，不得覆盖
    listeners[0]!({ matches: true } as MediaQueryListEvent);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(events).toEqual(['dark']);

    window.removeEventListener(THEME_CHANGE_EVENT, onTheme);
  });
});
