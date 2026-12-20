// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Toolbar } from '../components/toolbar/Toolbar';
import { useSpinthStore } from '../store/spinthStore';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  useSpinthStore.setState({ cursorMode: 'cursor', editable: true, defaultToolOptions: {} });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  useSpinthStore.setState({ cursorMode: 'cursor', editable: true, defaultToolOptions: {} });
});

const toggle = (): HTMLButtonElement =>
  host.querySelector<HTMLButtonElement>('[data-spinth-library-toggle]')!;

describe('Toolbar 图表库只读守卫', () => {
  it('editable=false 时 D 不打开图表库', () => {
    useSpinthStore.setState({ editable: false });
    act(() => root.render(<Toolbar />));
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', bubbles: true }));
    });
    expect(toggle().disabled).toBe(true);
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
  });

  it('打开后运行时降级只读自动收起', () => {
    act(() => root.render(<Toolbar />));
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', bubbles: true }));
    });
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    act(() => useSpinthStore.setState({ editable: false }));
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
  });
});
