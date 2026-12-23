// @vitest-environment jsdom
import { act, createElement, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useFocusTrap } from '../a11y/useFocusTrap';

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
});

function TrapFixture({ active }: { active: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, active);
  return createElement(
    'div',
    { ref },
    createElement('button', { type: 'button' }, 'first'),
    createElement('button', { type: 'button' }, 'last'),
  );
}

function pressTab(target: Element, shiftKey = false): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', {
    key: 'Tab',
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    target.dispatchEvent(ev);
  });
  return ev;
}

describe('useFocusTrap', () => {
  it('Tab 从末项回到首项', () => {
    act(() => root.render(createElement(TrapFixture, { active: true })));
    const buttons = host.querySelectorAll('button');
    const first = buttons[0]!;
    const last = buttons[1]!;
    last.focus();
    const ev = pressTab(last);
    expect(ev.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
  });

  it('Shift+Tab 从首项回到末项', () => {
    act(() => root.render(createElement(TrapFixture, { active: true })));
    const buttons = host.querySelectorAll('button');
    const first = buttons[0]!;
    const last = buttons[1]!;
    first.focus();
    const ev = pressTab(first, true);
    expect(ev.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
  });

  it('active=false 时不拦截 Tab', () => {
    act(() => root.render(createElement(TrapFixture, { active: false })));
    const buttons = host.querySelectorAll('button');
    const last = buttons[1]!;
    last.focus();
    const ev = pressTab(last);
    expect(ev.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(last);
  });
});
