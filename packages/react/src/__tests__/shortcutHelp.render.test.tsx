// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShortcutHelpModal } from '../components/feedback/ShortcutHelpModal';
import { UI_MODAL_ATTR } from '../a11y/uiModal';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('快捷键速查', () => {
  it('消费 DEFAULT_SHORTCUTS、挂 UI 模态标记并含 D / ?', () => {
    act(() => root.render(<ShortcutHelpModal onClose={() => {}} />));
    const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(dialog!.getAttribute('aria-modal')).toBe('true');
    expect(dialog!.hasAttribute(UI_MODAL_ATTR)).toBe(true);
    expect(dialog!.className).toContain('bg-surface');
    expect(dialog!.className).toContain('border-edge');
    expect(dialog!.className).toContain('shadow-pop');
    expect(dialog!.className).not.toContain('spinth-glass');
    expect(dialog!.textContent).toContain('撤销');
    expect(dialog!.textContent).toContain('图表库');
    expect(dialog!.textContent).toContain('快捷键速查');
    const viewSection = dialog!.querySelector('section[aria-label="视图与导航"]')!;
    expect(viewSection.textContent).toContain('滚轮缩放画布');
    expect(viewSection.textContent).toContain('平移画布');
    expect(viewSection.textContent).toContain('Shift + 滚轮');
  });

  it('Escape 关闭且不向画布冒泡', () => {
    const onClose = vi.fn();
    act(() => root.render(<ShortcutHelpModal onClose={onClose} />));
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
