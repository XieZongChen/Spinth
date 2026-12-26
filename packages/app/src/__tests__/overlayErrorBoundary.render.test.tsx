// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { subscribeAnnouncements } from '../a11y/announcement';
import { OverlayErrorBoundary } from '../components/feedback/OverlayErrorBoundary';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;

function BrokenOverlay(): ReactNode {
  throw new Error('ChunkLoadError: failed to fetch module');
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

describe('OverlayErrorBoundary 局部浮层异常隔离', () => {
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
});
