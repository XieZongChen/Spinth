// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DiagramLibraryPanel } from '../components/DiagramLibraryPanel';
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
  document.body.innerHTML = '';
});

describe('DiagramLibraryPanel 焦点与 Esc 分层', () => {
  it('父组件换新 onClose 重渲染不把焦点抢回搜索框', () => {
    act(() => root.render(<DiagramLibraryPanel open onClose={() => {}} />));
    const search = host.querySelector<HTMLInputElement>('input[aria-label="搜索图元"]')!;
    expect(document.activeElement).toBe(search);

    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    act(() => root.render(<DiagramLibraryPanel open onClose={() => {}} />));
    expect(document.activeElement).toBe(outside);
  });

  it('存在 UI 模态时 Escape 不关闭图表库；移除后再按才关闭', () => {
    const onClose = vi.fn();
    act(() => root.render(<DiagramLibraryPanel open onClose={onClose} />));
    const modal = document.createElement('div');
    modal.setAttribute(UI_MODAL_ATTR, '');
    document.body.appendChild(modal);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).not.toHaveBeenCalled();
    modal.remove();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
