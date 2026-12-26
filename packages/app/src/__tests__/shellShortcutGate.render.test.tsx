// @vitest-environment jsdom
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canTriggerShellShortcut } from '../a11y/shellShortcutGate';
import { UI_MODAL_ATTR } from '../a11y/uiModal';
import { useDismissible } from '../a11y/useDismissible';
import { useSpinthStore } from '../store/spinthStore';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  document.body.innerHTML = '';
  useSpinthStore.setState({
    editable: true,
    editBlocked: false,
    richFormatState: null,
    contextMenu: {
      show: false,
      x: 0,
      y: 0,
      onWidget: false,
      canPaste: false,
      canPrune: false,
      canDetach: false,
      allLocked: false,
      hasStyleBrush: false,
    },
  });
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('壳层快捷键统一闸门（canTriggerShellShortcut）', () => {
  it('右键菜单打开、富文本编辑态、模态浮层或输入框聚焦时一律静默', () => {
    expect(canTriggerShellShortcut(document.body)).toBe(true);

    useSpinthStore.setState((s) => ({ contextMenu: { ...s.contextMenu, show: true } }));
    expect(canTriggerShellShortcut(document.body)).toBe(false);
    useSpinthStore.setState((s) => ({ contextMenu: { ...s.contextMenu, show: false } }));

    useSpinthStore.setState({
      richFormatState: {
        widgetId: 'w1',
        bold: false,
        italic: false,
        underline: false,
        strike: false,
        bulletList: false,
      },
    });
    expect(canTriggerShellShortcut(document.body)).toBe(false);
    useSpinthStore.setState({ richFormatState: null });

    const modal = document.createElement('div');
    modal.setAttribute(UI_MODAL_ATTR, '');
    document.body.appendChild(modal);
    expect(canTriggerShellShortcut(document.body)).toBe(false);
    expect(canTriggerShellShortcut(document.body, { allowWhenModalOpen: true })).toBe(true);
    modal.remove();

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    expect(canTriggerShellShortcut(input)).toBe(false);
    input.remove();
  });

  it('requireEditable 在只读或断网态拦截，视图键（默认）放行', () => {
    useSpinthStore.setState({ editable: false });
    expect(canTriggerShellShortcut(document.body)).toBe(true);
    expect(canTriggerShellShortcut(document.body, { requireEditable: true })).toBe(false);

    useSpinthStore.setState({ editable: true, editBlocked: true });
    expect(canTriggerShellShortcut(document.body, { requireEditable: true })).toBe(false);
  });
});

describe('useDismissible 外点捕获相关闭', () => {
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
  });

  it('点击调用 stopPropagation 的兄弟浮层时仍能触发外点关闭', () => {
    const onOutside = vi.fn();
    function Demo() {
      const boxRef = useRef<HTMLDivElement>(null);
      useDismissible({ open: true, containerRef: boxRef, onOutsideClick: onOutside });
      return (
        <div>
          <div ref={boxRef} data-testid="panel">
            面板
          </div>
          <div data-testid="sibling" onPointerDown={(e) => e.stopPropagation()}>
            兄弟浮层
          </div>
        </div>
      );
    }

    act(() => {
      root.render(<Demo />);
    });

    const sibling = host.querySelector('[data-testid="sibling"]')!;
    act(() => {
      sibling.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });
    expect(onOutside).toHaveBeenCalledTimes(1);
  });
});
