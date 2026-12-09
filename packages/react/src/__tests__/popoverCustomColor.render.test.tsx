// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PopoverControl } from '../components/PopoverControl';
import type { IActionBarItem } from '@spinth/core';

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
  vi.restoreAllMocks();
});

function item(value = '#e8f0fb'): IActionBarItem {
  return {
    id: 'color',
    kind: 'popover',
    label: '填充色',
    value,
    allowCustomColor: true,
    options: [{ id: '#2563eb', label: '钴蓝', swatch: '#2563eb' }],
  };
}

function setInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function renderOpen(it: IActionBarItem, onPick = vi.fn()): Promise<HTMLInputElement> {
  act(() => {
    root.render(<PopoverControl item={it} onPick={onPick} open onOpenChange={() => {}} />);
  });
  let input: HTMLInputElement | null = null;
  await vi.waitFor(() => {
    input = host.querySelector<HTMLInputElement>('input[aria-label="输入十六进制色值"]');
    expect(input).not.toBeNull();
  });
  return input!;
}

describe('PopoverControl 自定义取色', () => {
  it('合法 hex 提交 onPick 并收起；非法值不写', async () => {
    const onPick = vi.fn();
    const input = await renderOpen(item(), onPick);

    setInputValue(input, '#zzz');
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="确认颜色"]')!.click());
    expect(onPick).not.toHaveBeenCalled();

    setInputValue(input, '#12ab34');
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="确认颜色"]')!.click());
    expect(onPick).toHaveBeenCalledWith('color', '#12ab34');
  });

  it('输入框内方向键不触发面板 roving 抢焦', async () => {
    const input = await renderOpen(item());
    input.focus();
    expect(document.activeElement).toBe(input);
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }),
      );
    });
    expect(document.activeElement).toBe(input);
  });

  it('非预设自定义色在触发钮显示色点', () => {
    act(() => {
      root.render(
        <PopoverControl
          item={item('#1a2b3c')}
          onPick={() => {}}
          open={false}
          onOpenChange={() => {}}
        />,
      );
    });
    const dot = host.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"] span');
    expect(dot).not.toBeNull();
    expect(dot!.style.backgroundColor).toMatch(/1a2b3c|rgb\(26, 43, 60\)/);
  });
});
