// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UpdateNotice } from '../notices/UpdateNotice';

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
  vi.useRealTimers();
});

const button = (label: string): HTMLButtonElement =>
  Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
    b.textContent?.includes(label),
  )!;

function render(
  persistState: 'saved' | 'saving' | 'failed',
  onReload = vi.fn(),
  onDismiss = vi.fn(),
): void {
  act(() =>
    root.render(
      <UpdateNotice
        remoteBuildId="new-build"
        persistState={persistState}
        onReload={onReload}
        onDismiss={onDismiss}
      />,
    ),
  );
}

describe('UpdateNotice', () => {
  it('saved 态点立即刷新立即调用 onReload；并具备状态条语义', () => {
    const onReload = vi.fn();
    render('saved', onReload);
    const notice = host.querySelector('[data-spinth-update-notice]')!;
    expect(notice.getAttribute('role')).toBe('status');
    expect(notice.getAttribute('aria-live')).toBe('polite');
    expect(notice.textContent).toContain('发现新版本');
    act(() => button('立即刷新').click());
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('saving 态点立即刷新显示正在保存并禁用；变为 saved 后自动刷新', () => {
    const onReload = vi.fn();
    render('saving', onReload);
    act(() => button('立即刷新').click());
    expect(button('正在保存…').disabled).toBe(true);
    expect(onReload).not.toHaveBeenCalled();
    render('saved', onReload);
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('saving 态超时 2000ms 兜底自动刷新', () => {
    vi.useFakeTimers();
    const onReload = vi.fn();
    render('saving', onReload);
    act(() => button('立即刷新').click());
    act(() => vi.advanceTimersByTime(1999));
    expect(onReload).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('点稍后把 remoteBuildId 交回 onDismiss', () => {
    const onDismiss = vi.fn();
    render('saved', vi.fn(), onDismiss);
    act(() => button('稍后').click());
    expect(onDismiss).toHaveBeenCalledWith('new-build');
  });
});
