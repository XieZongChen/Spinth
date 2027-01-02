// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasTitle } from '../boards/CanvasTitle';
import { BOARDS_KEY, readBoardTitle } from '../boards/boardRegistry';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  localStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
});

function input(): HTMLInputElement {
  return host.querySelector<HTMLInputElement>('input[aria-label="画布标题"]')!;
}

describe('CanvasTitle 行内编辑', () => {
  it('保存到 localStorage，空串回落 docId', async () => {
    act(() => root.render(<CanvasTitle docId="doc-1" editable />));
    act(() => host.querySelector<HTMLButtonElement>('button')!.click());
    const el = input();
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(el, '我的画布');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(readBoardTitle('doc-1')).toBe('我的画布');
    expect(JSON.parse(localStorage.getItem(BOARDS_KEY)!)[0].title).toBe('我的画布');
    expect(host.textContent).toContain('我的画布');
    expect(host.querySelector('input')).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(host.querySelector('button')));

    act(() => host.querySelector<HTMLButtonElement>('button')!.click());
    const el2 = input();
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(el2, '');
      el2.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => {
      el2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(readBoardTitle('doc-1')).toBe('doc-1');
    expect(JSON.parse(localStorage.getItem(BOARDS_KEY)!)[0].title).toBe('doc-1');
    expect(host.textContent).toContain('doc-1');
  });

  it('Escape 取消草稿并回焦按钮；只读不可编辑', async () => {
    act(() => root.render(<CanvasTitle docId="doc-2" editable />));
    act(() => host.querySelector<HTMLButtonElement>('button')!.click());
    const el = input();
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(el, '草稿');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(host.querySelector('input')).toBeNull();
    expect(host.textContent).toContain('doc-2');
    await vi.waitFor(() => expect(document.activeElement).toBe(host.querySelector('button')));

    act(() => root.render(<CanvasTitle docId="doc-2" editable={false} />));
    expect(host.querySelector('button')).toBeNull();
    expect(host.querySelector('[data-spinth-doc-id]')?.textContent).toBe('doc-2');
  });

  it('input 失焦保存草稿并回到展示态', () => {
    act(() => root.render(<CanvasTitle docId="doc-3" editable />));
    act(() => host.querySelector<HTMLButtonElement>('button')!.click());
    const el = input();
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(el, '失焦保存');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => el.blur());
    expect(readBoardTitle('doc-3')).toBe('失焦保存');
    expect(JSON.parse(localStorage.getItem(BOARDS_KEY)!)[0].title).toBe('失焦保存');
    expect(host.querySelector('input')).toBeNull();
    expect(host.querySelector('button')?.textContent).toContain('失焦保存');
  });

  it('默认 docId 进入编辑不清空，且最小编辑宽度为 6rem', async () => {
    act(() => root.render(<CanvasTitle docId="doc-4" editable />));
    act(() => host.querySelector<HTMLButtonElement>('button')!.click());
    const el = input();
    expect(el.value).toBe('doc-4');
    expect(el.style.width).toBe('96px');
    act(() => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(host.querySelector('input')).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(host.querySelector('button')));
  });
});
