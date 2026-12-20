// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZoomControl } from '../components/menus/ZoomControl';
import { bindBoard, unbindBoard } from '../store/commands';
import { useSpinthStore } from '../store/spinthStore';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  useSpinthStore.setState({ pageScale: 1, gridSnap: false });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  unbindBoard();
  useSpinthStore.setState({ pageScale: 1, gridSnap: false });
});

const menu = (): HTMLElement | null => host.querySelector('[data-spinth-zoom-menu]');
const gridItem = (): HTMLButtonElement =>
  Array.from(host.querySelectorAll<HTMLButtonElement>('[data-spinth-zoom-menu] button')).find((b) =>
    b.textContent?.includes('网格吸附'),
  )!;

describe('ZoomControl 网格吸附菜单', () => {
  it('点击网格吸附保持菜单展开并同步 aria-checked，可连续切换', async () => {
    const setGridSnap = vi.fn((v: boolean) => useSpinthStore.setState({ gridSnap: v }));
    bindBoard({ setGridSnap } as unknown as Parameters<typeof bindBoard>[0]);
    act(() => root.render(<ZoomControl />));
    act(() => host.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click());
    await vi.waitFor(() => expect(menu()).not.toBeNull(), { timeout: 5000 });
    expect(gridItem().getAttribute('aria-checked')).toBe('false');
    act(() => gridItem().click());
    expect(setGridSnap).toHaveBeenLastCalledWith(true);
    expect(menu()).not.toBeNull();
    expect(gridItem().getAttribute('aria-checked')).toBe('true');
    act(() => gridItem().click());
    expect(setGridSnap).toHaveBeenLastCalledWith(false);
    expect(menu()).not.toBeNull();
    expect(gridItem().getAttribute('aria-checked')).toBe('false');
  });
});
