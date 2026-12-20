// @vitest-environment jsdom
import { act } from 'react';
import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Toolbar } from '../components/toolbar/Toolbar';
import { spinthCommands } from '../store/commands';
import { useSpinthStore } from '../store/spinthStore';

async function settleToolbar(): Promise<void> {
  await act(async () => {
    await import('../components/toolbar/ToolFlyout');
    await Promise.resolve();
  });
}

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;

function render(el: ReactNode): void {
  act(() => root.render(el));
}
function buttons(): HTMLButtonElement[] {
  return [
    ...document.querySelectorAll<HTMLButtonElement>('[data-spinth-toolbar] button[aria-pressed]'),
  ];
}
function click(el: Element): void {
  act(() => el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
}

describe('工具坞「类图 / ER」入口', () => {
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    useSpinthStore.setState({ cursorMode: 'cursor', editable: true, defaultToolOptions: {} });
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    useSpinthStore.setState({ cursorMode: 'cursor', editable: true, defaultToolOptions: {} });
  });

  it('专业模式三组共 14 项，默认 class 点亮', async () => {
    render(<Toolbar />);
    await settleToolbar();
    expect(buttons()).toHaveLength(8);
    act(() =>
      useSpinthStore.setState({
        cursorMode: 'uml',
        defaultToolOptions: { uml: { kind: 'class' } },
      }),
    );
    await settleToolbar();
    const items = [
      ...document.querySelectorAll<HTMLElement>('[data-spinth-tool-flyout] [role="menuitemradio"]'),
    ];
    expect(items).toHaveLength(14);
    expect(items.filter((i) => i.getAttribute('aria-checked') === 'true')).toHaveLength(1);
    expect(items[0]!.getAttribute('aria-label')).toBe('类');
    expect(document.querySelectorAll('[data-spinth-tool-flyout] > [aria-hidden]').length).toBe(2);
  });

  it('只读禁用图表库；三组选项写入工具默认参数', async () => {
    useSpinthStore.setState({ editable: false });
    render(<Toolbar />);
    await settleToolbar();
    expect(
      document.querySelector<HTMLButtonElement>('[data-spinth-library-toggle]')!.disabled,
    ).toBe(true);
    act(() => useSpinthStore.setState({ editable: true, cursorMode: 'uml' }));
    const setOpt = vi.spyOn(spinthCommands, 'setDefaultToolOption');
    const items = [
      ...document.querySelectorAll<HTMLElement>('[data-spinth-tool-flyout] [role="menuitemradio"]'),
    ];
    click(items.find((i) => i.getAttribute('aria-label') === '继承')!);
    expect(setOpt).toHaveBeenCalledWith('uml', 'kind', 'inherit');
    click(items.find((i) => i.getAttribute('aria-label') === '1:N')!);
    expect(setOpt).toHaveBeenCalledWith('uml', 'kind', 'er-1-n');
  });
});
