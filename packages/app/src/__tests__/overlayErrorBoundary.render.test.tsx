// @vitest-environment jsdom
import { act, Suspense, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { subscribeAnnouncements } from '../a11y/announcement';
import { OverlayErrorBoundary } from '../components/feedback/OverlayErrorBoundary';
import { lazyRetry } from '../components/lazyUi';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;

function BrokenOverlay(): ReactNode {
  throw new Error('ChunkLoadError: failed to fetch module');
}

function HealthyOverlay({ text }: { text: string }): ReactNode {
  return <div data-testid="healthy-overlay">{text}</div>;
}

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

describe('OverlayErrorBoundary 局部浮层异常隔离与自愈', () => {
  it('子浮层抛错时仅收起故障浮层并播报提示，不影响同级画布节点', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const messages: string[] = [];
    const unsub = subscribeAnnouncements((m) => messages.push(m));

    act(() => {
      root.render(
        <div>
          <div data-testid="canvas-alive">画布存活</div>
          <OverlayErrorBoundary name="项目菜单">
            <BrokenOverlay />
          </OverlayErrorBoundary>
        </div>,
      );
    });

    expect(host.querySelector('[data-testid="canvas-alive"]')?.textContent).toBe('画布存活');
    expect(messages).toContain('项目菜单加载失败');
    expect(warn).toHaveBeenCalled();

    unsub();
    err.mockRestore();
  });

  it('resetKey 变化且 lazyRetry 重试成功时，常驻边界可自动恢复渲染', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    let offline = true;
    let attempts = 0;
    const RetryableOverlay = lazyRetry(() => {
      attempts += 1;
      if (offline) {
        return Promise.reject(new Error('ChunkLoadError: offline'));
      }
      return Promise.resolve({ default: HealthyOverlay });
    });

    await act(async () => {
      root.render(
        <div data-testid="parent-island">
          <OverlayErrorBoundary name="项目菜单" resetKey={1}>
            <Suspense fallback={null}>
              <RetryableOverlay text="恢复成功" />
            </Suspense>
          </OverlayErrorBoundary>
        </div>,
      );
    });

    expect(host.querySelector('[data-testid="parent-island"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="healthy-overlay"]')).toBeNull();
    const failedAttempts = attempts;
    expect(failedAttempts).toBeGreaterThanOrEqual(1);

    offline = false;
    await act(async () => {
      root.render(
        <div data-testid="parent-island">
          <OverlayErrorBoundary name="项目菜单" resetKey={2}>
            <Suspense fallback={null}>
              <RetryableOverlay text="恢复成功" />
            </Suspense>
          </OverlayErrorBoundary>
        </div>,
      );
    });

    expect(host.querySelector('[data-testid="healthy-overlay"]')?.textContent).toBe('恢复成功');
    expect(attempts).toBe(failedAttempts + 1);
    expect(warn).toHaveBeenCalled();
    err.mockRestore();
  });

  it('内层子浮层抛错仅被内层边界拦截，不连坐销毁外层父岛边界', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});

    act(() => {
      root.render(
        <OverlayErrorBoundary name="外层父岛">
          <div data-testid="host-island">
            <span data-testid="host-control">工具钮</span>
            <OverlayErrorBoundary name="内层子面板">
              <BrokenOverlay />
            </OverlayErrorBoundary>
          </div>
        </OverlayErrorBoundary>,
      );
    });

    expect(host.querySelector('[data-testid="host-island"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="host-control"]')?.textContent).toBe('工具钮');
    expect(warn).toHaveBeenCalledTimes(1);
    err.mockRestore();
  });

  it('单向打开面板加载失败时经 onError 复位 open，重连后单击即可自愈重开', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    let offline = true;
    const RetryableModal = lazyRetry(() => {
      if (offline) return Promise.reject(new Error('ChunkLoadError: offline'));
      return Promise.resolve({ default: HealthyOverlay });
    });

    function OneWayHost() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button
            type="button"
            data-testid="open-btn"
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            打开
          </button>
          {open && (
            <OverlayErrorBoundary name="单向弹窗" onError={() => setOpen(false)}>
              <Suspense fallback={null}>
                <RetryableModal text="重连打开成功" />
              </Suspense>
            </OverlayErrorBoundary>
          )}
        </div>
      );
    }

    act(() => {
      root.render(<OneWayHost />);
    });

    const btn = host.querySelector<HTMLButtonElement>('[data-testid="open-btn"]');
    expect(btn?.getAttribute('aria-expanded')).toBe('false');

    // 离线首次点击：加载失败后 onError 自动把 open 置回 false
    await act(async () => {
      btn?.click();
    });
    expect(host.querySelector('[data-testid="healthy-overlay"]')).toBeNull();
    expect(btn?.getAttribute('aria-expanded')).toBe('false');

    // 恢复网络后再次单击同一个 setOpen(true) 按钮，一次即可成功打开
    offline = false;
    await act(async () => {
      btn?.click();
    });
    expect(btn?.getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector('[data-testid="healthy-overlay"]')?.textContent).toBe('重连打开成功');
    expect(warn).toHaveBeenCalledTimes(1);
    err.mockRestore();
  });

  it('everOpened 常驻边界在 onError 将 open 置回 false 时不触发二次离线回声，重开可自愈', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const messages: string[] = [];
    const unsub = subscribeAnnouncements((m) => messages.push(m));
    let offline = true;
    let attempts = 0;

    const RetryablePanel = lazyRetry(() => {
      attempts += 1;
      if (offline) return Promise.reject(new Error('ChunkLoadError: offline'));
      return Promise.resolve({ default: HealthyOverlay });
    });

    function PersistentHost() {
      const [open, setOpen] = useState(false);
      const [everOpened, setEverOpened] = useState(false);
      return (
        <div>
          <button
            type="button"
            data-testid="persistent-btn"
            aria-expanded={open}
            onClick={() => {
              setEverOpened(true);
              setOpen(true);
            }}
          >
            菜单
          </button>
          {everOpened && (
            <OverlayErrorBoundary name="项目菜单" resetKey={open} onError={() => setOpen(false)}>
              <Suspense fallback={null}>
                <RetryablePanel text="常驻面板恢复成功" />
              </Suspense>
            </OverlayErrorBoundary>
          )}
        </div>
      );
    }

    act(() => {
      root.render(<PersistentHost />);
    });

    const btn = host.querySelector<HTMLButtonElement>('[data-testid="persistent-btn"]');
    await act(async () => {
      btn?.click();
    });

    expect(btn?.getAttribute('aria-expanded')).toBe('false');
    expect(attempts).toBe(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(messages.filter((m) => m === '项目菜单加载失败')).toHaveLength(1);

    offline = false;
    await act(async () => {
      btn?.click();
    });

    expect(btn?.getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector('[data-testid="healthy-overlay"]')?.textContent).toBe(
      '常驻面板恢复成功',
    );
    expect(attempts).toBe(2);

    unsub();
    err.mockRestore();
  });
});
