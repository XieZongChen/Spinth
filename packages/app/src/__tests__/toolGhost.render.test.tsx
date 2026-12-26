// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolGhost } from '../components/toolbar/ToolGhost';
import { useSpinthStore } from '../store/spinthStore';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
let canvas: HTMLCanvasElement;
let header: HTMLElement;
let toolbar: HTMLElement;
let flyout: HTMLElement;

beforeEach(() => {
  document.body.innerHTML = '';
  const stage = document.createElement('div');
  stage.id = 'stage-container';
  canvas = document.createElement('canvas');
  stage.appendChild(canvas);
  document.body.appendChild(stage);
  header = document.createElement('header');
  toolbar = document.createElement('div');
  toolbar.setAttribute('data-spinth-toolbar', '');
  flyout = document.createElement('div');
  flyout.setAttribute('data-spinth-tool-flyout', '');
  document.body.append(header, toolbar, flyout);
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 1000,
    bottom: 800,
    width: 1000,
    height: 800,
    toJSON: () => ({}),
  });
  host = document.createElement('div');
  document.body.appendChild(host);
  useSpinthStore.setState({ cursorMode: 'shape', defaultToolOptions: { shape: { type: 'rect' } } });
  root = createRoot(host);
  act(() => {
    root.render(<ToolGhost />);
  });
});

afterEach(() => {
  act(() => root.unmount());
  useSpinthStore.setState({ cursorMode: 'cursor' });
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

function ghost(): HTMLElement {
  return host.querySelector<HTMLElement>('[data-spinth-tool-ghost="shape"]')!;
}

function move(target: EventTarget): void {
  act(() => {
    target.dispatchEvent(
      new PointerEvent('pointermove', { bubbles: true, clientX: 100, clientY: 100 }),
    );
  });
}

describe('ToolGhost 铬件悬停避让', () => {
  it('画布内可见，header / toolbar / flyout 内隐藏，移回画布恢复', () => {
    expect(ghost().style.opacity).toBe('0');
    move(canvas);
    expect(ghost().style.opacity).toBe('0.6');

    move(header);
    expect(ghost().style.opacity).toBe('0');
    move(canvas);
    expect(ghost().style.opacity).toBe('0.6');

    move(toolbar);
    expect(ghost().style.opacity).toBe('0');
    move(canvas);
    expect(ghost().style.opacity).toBe('0.6');

    move(flyout);
    expect(ghost().style.opacity).toBe('0');
    move(canvas);
    expect(ghost().style.opacity).toBe('0.6');
  });

  it('铬件子节点同样隐藏（closest 匹配）', () => {
    const child = document.createElement('span');
    header.appendChild(child);
    move(canvas);
    expect(ghost().style.opacity).toBe('0.6');
    move(child);
    expect(ghost().style.opacity).toBe('0');
  });

  it('同 cursorMode 切换子类型并卸载轮盘后，无需晃动鼠标即原地恢复幽灵', () => {
    const radial = document.createElement('div');
    radial.setAttribute('data-spinth-radial-menu', '');
    document.body.appendChild(radial);

    move(radial);
    expect(ghost().style.opacity).toBe('0');

    // 模拟轮盘点击切换为菱形并卸载，elementFromPoint 落回画布
    radial.remove();
    const elemFromPoint = vi.fn(() => canvas);
    Object.defineProperty(document, 'elementFromPoint', {
      value: elemFromPoint,
      configurable: true,
    });
    act(() => {
      useSpinthStore.setState({ defaultToolOptions: { shape: { type: 'diamond' } } });
    });

    expect(ghost().style.opacity).toBe('0.6');
  });

  it('不改工具参数直接卸载轮盘浮层时原地恢复幽灵，且 uml / bpmn 渲染 32×32 徽标幽灵', async () => {
    const radial = document.createElement('div');
    radial.setAttribute('data-spinth-radial-menu', '');
    document.body.appendChild(radial);

    move(radial);
    expect(ghost().style.opacity).toBe('0');

    const elemFromPoint = vi.fn(() => canvas);
    Object.defineProperty(document, 'elementFromPoint', {
      value: elemFromPoint,
      configurable: true,
    });
    // 取消关闭轮盘（不修改 cursorMode 与 defaultToolOptions），MutationObserver 触发原地恢复
    radial.remove();
    await act(async () => {
      await Promise.resolve();
    });
    expect(ghost().style.opacity).toBe('0.6');

    for (const mode of ['uml', 'bpmn'] as const) {
      act(() => {
        useSpinthStore.setState({ cursorMode: mode });
      });
      const el = host.querySelector<HTMLElement>(`[data-spinth-tool-ghost="${mode}"]`);
      expect(el).not.toBeNull();
      expect(el?.getAttribute('data-spinth-ghost-kind')).toBe('badge');
    }
  });
});
