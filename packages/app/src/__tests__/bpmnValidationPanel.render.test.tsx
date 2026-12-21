// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BpmnValidationPanel } from '../components/library/BpmnValidationPanel';
import { spinthCommands } from '../store/commands';
import { useSpinthStore } from '../store/spinthStore';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
const base = useSpinthStore.getState();

function setValidation(value: string): void {
  act(() => useSpinthStore.setState({ defaultToolOptions: { bpmn: { validation: value } } }));
}

function render(): void {
  act(() => root.render(<BpmnValidationPanel />));
}

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  act(() => useSpinthStore.setState(base));
  vi.restoreAllMocks();
});

describe('BpmnValidationPanel（docs/04-widgets-and-diagrams/bpmn.md）', () => {
  it('0 条：role=status 通过条 + 关闭发 clear-validation', () => {
    const cmd = vi.spyOn(spinthCommands, 'setDefaultToolOption');
    setValidation(JSON.stringify({ issues: [], checkedAt: Date.now() }));
    render();
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'BPMN 校验通过（0 条提示）',
    );
    act(() => {
      (host.querySelector('button[aria-label="关闭校验提示"]') as HTMLButtonElement).click();
    });
    expect(cmd).toHaveBeenCalledWith('bpmn', 'action', 'clear-validation');
  });

  it('多条：列表逐条渲染，点击发 focus 索引', () => {
    const cmd = vi.spyOn(spinthCommands, 'setDefaultToolOption');
    setValidation(
      JSON.stringify({
        issues: [
          {
            rule: 'sequence-flow-cross-pool',
            message: '跨池连线应使用消息流（虚线）',
            widgetIds: ['l1'],
          },
          {
            rule: 'gateway-branch-count',
            message: '网关应有至少两条分支或汇聚连线',
            widgetIds: ['g1'],
          },
          {
            rule: 'missing-start-or-end',
            message: '流程缺少开始或结束事件',
            widgetIds: [],
          },
        ],
        checkedAt: 1,
      }),
    );
    render();
    expect(host.querySelector('[role="dialog"]')?.textContent).toContain('BPMN 校验（3 条提示）');
    const items = host.querySelectorAll('[data-spinth-bpmn-validation-issue]');
    expect(items).toHaveLength(2);
    const staticItem = host.querySelector('[data-spinth-bpmn-validation-static]');
    expect(staticItem?.textContent).toBe('流程缺少开始或结束事件');
    expect(staticItem?.tagName).toBe('SPAN');
    act(() => (staticItem as HTMLElement).click());
    expect(cmd).not.toHaveBeenCalledWith('bpmn', 'focus', '2');
    act(() => (items[0] as HTMLButtonElement).click());
    expect(cmd).toHaveBeenCalledWith('bpmn', 'focus', '0');
    act(() => (items[1] as HTMLButtonElement).click());
    expect(cmd).toHaveBeenCalledWith('bpmn', 'focus', '1');
  });

  it('Esc 清空；坏 JSON / 空串不渲染', () => {
    const cmd = vi.spyOn(spinthCommands, 'setDefaultToolOption');
    setValidation(JSON.stringify({ issues: [], checkedAt: 1 }));
    render();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(cmd).toHaveBeenCalledWith('bpmn', 'action', 'clear-validation');
    setValidation('{bad json');
    render();
    expect(host.querySelector('[data-spinth-bpmn-validation]')).toBeNull();
    setValidation('');
    render();
    expect(host.querySelector('[data-spinth-bpmn-validation]')).toBeNull();
  });
});
