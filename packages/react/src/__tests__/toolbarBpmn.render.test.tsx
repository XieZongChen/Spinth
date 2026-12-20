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
function items(): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>('[data-spinth-tool-flyout] [role="menuitemradio"]'),
  ];
}

describe('工具坞「BPMN」入口', () => {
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

  it('专业模式仍走图标库 Flyout：四组共 16 项、开始事件点亮', async () => {
    render(<Toolbar />);
    await settleToolbar();
    expect(buttons()).toHaveLength(8);
    act(() =>
      useSpinthStore.setState({
        cursorMode: 'bpmn',
        defaultToolOptions: { bpmn: { kind: 'start-event' } },
      }),
    );
    await settleToolbar();
    expect(document.querySelector('[data-spinth-library-toggle]')).not.toBeNull();
    const all = items();
    expect(all).toHaveLength(16);
    expect(all.filter((i) => i.getAttribute('aria-checked') === 'true')).toHaveLength(1);
    expect(all[0]!.getAttribute('aria-label')).toBe('开始事件');
    expect(document.querySelectorAll('[data-spinth-tool-flyout] > [aria-hidden]').length).toBe(3);
  });

  it('只读禁用图表库；任务种类与校验动作写入工具默认参数', async () => {
    useSpinthStore.setState({ editable: false });
    render(<Toolbar />);
    await settleToolbar();
    const library = document.querySelector<HTMLButtonElement>('[data-spinth-library-toggle]');
    expect(library!.disabled).toBe(true);

    act(() => useSpinthStore.setState({ editable: true, cursorMode: 'bpmn' }));
    const setOpt = vi.spyOn(spinthCommands, 'setDefaultToolOption');
    const all = items();
    click(all.find((i) => i.getAttribute('aria-label') === '人工任务')!);
    expect(setOpt).toHaveBeenCalledWith('bpmn', 'kind', 'user-task');
    click(all.find((i) => i.getAttribute('aria-label') === '校验流程')!);
    expect(setOpt).toHaveBeenCalledWith('bpmn', 'action', 'validate');
  });
});
