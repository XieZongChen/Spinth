// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DiagramLibraryPanel } from '../components/library/DiagramLibraryPanel';
import { UI_MODAL_ATTR } from '../a11y/uiModal';
import { useSpinthStore } from '../store/spinthStore';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  useSpinthStore.setState({ selectedCount: 0, richFormatState: null, cursorMode: 'cursor' });
  useSpinthStore.setState({ defaultToolOptions: {} });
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

  it('焦点在搜索框内：即使有选区也按 Esc 关闭图表库', () => {
    const onClose = vi.fn();
    useSpinthStore.setState({ selectedCount: 1 });
    act(() => root.render(<DiagramLibraryPanel open onClose={onClose} />));
    expect(document.activeElement).toBe(host.querySelector('input[aria-label="搜索图元"]'));
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('焦点在画布：空闲才关闭，有选区 / 富文本态 / 非 cursor 工具时让给画布', () => {
    const onClose = vi.fn();
    act(() => root.render(<DiagramLibraryPanel open onClose={onClose} />));
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    const esc = (): void =>
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });

    act(() => useSpinthStore.setState({ selectedCount: 1 }));
    esc();
    expect(onClose).not.toHaveBeenCalled();
    act(() =>
      useSpinthStore.setState({
        selectedCount: 0,
        richFormatState: {
          widgetId: 'w1',
          bold: false,
          italic: false,
          underline: false,
          strike: false,
          bulletList: false,
        },
      }),
    );
    esc();
    expect(onClose).not.toHaveBeenCalled();
    act(() => useSpinthStore.setState({ richFormatState: null, cursorMode: 'shape' }));
    esc();
    expect(onClose).not.toHaveBeenCalled();
    act(() => useSpinthStore.setState({ cursorMode: 'cursor' }));
    esc();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('存在右键菜单时 Escape 让给菜单', () => {
    const onClose = vi.fn();
    act(() => root.render(<DiagramLibraryPanel open onClose={onClose} />));
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    const menu = document.createElement('div');
    menu.setAttribute('data-spinth-context-menu', '');
    document.body.appendChild(menu);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).not.toHaveBeenCalled();
    menu.remove();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('受限工具激活时底栏显示用法指引，受限卡片带 title', () => {
    useSpinthStore.setState({
      cursorMode: 'sequence',
      defaultToolOptions: { sequence: { kind: 'activation' } },
    });
    act(() => root.render(<DiagramLibraryPanel open onClose={() => {}} />));
    expect(host.textContent).toContain('激活条：在生命线虚线轴上点击或下拉放置激活条');
    const search = host.querySelector<HTMLInputElement>('input[aria-label="搜索图元"]')!;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(search, '激活');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const card = host.querySelector<HTMLButtonElement>('button[aria-label="激活条"]');
    expect(card?.getAttribute('title')).toBe('在生命线虚线轴上点击或下拉放置激活条');
  });
});
