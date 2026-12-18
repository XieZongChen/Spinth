// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolUsageHint } from '../components/ToolUsageHint';
import { subscribeAnnouncements } from '../a11y/announcement';
import { useSpinthStore } from '../store/spinthStore';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  useSpinthStore.setState({ cursorMode: 'cursor', editable: true, defaultToolOptions: {} });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  useSpinthStore.setState({ cursorMode: 'cursor', editable: true, defaultToolOptions: {} });
  vi.useRealTimers();
});

const hintEl = (): HTMLElement | null => host.querySelector<HTMLElement>('[data-spinth-tool-hint]');

describe('ToolUsageHint 胶囊', () => {
  it('闲置 cursor 不渲染；受限工具激活显示常态指引，普通生命线不显示', () => {
    act(() => root.render(<ToolUsageHint />));
    expect(hintEl()).toBeNull();
    act(() =>
      useSpinthStore.setState({
        cursorMode: 'sequence',
        defaultToolOptions: { sequence: { kind: 'activation' } },
      }),
    );
    expect(hintEl()?.textContent).toBe('激活条：在生命线虚线轴上点击或下拉放置激活条');
    expect(hintEl()!.className).toContain('bg-surface');
    expect(hintEl()!.className).toContain('text-ink-2');
    expect(hintEl()!.className).not.toContain('bg-warning-soft');
    act(() =>
      useSpinthStore.setState({
        cursorMode: 'sequence',
        defaultToolOptions: { sequence: { kind: 'lifeline' } },
      }),
    );
    expect(hintEl()).toBeNull();
  });

  it('_hint.payload 触发警示态/announce，2600ms 后恢复；切回 cursor 清除', () => {
    vi.useFakeTimers();
    const heard: string[] = [];
    const off = subscribeAnnouncements((text) => heard.push(text));
    act(() => root.render(<ToolUsageHint />));
    act(() =>
      useSpinthStore.setState({
        cursorMode: 'sequence',
        defaultToolOptions: { sequence: { kind: 'activation' } },
      }),
    );
    const payload = (text: string, at: number): string => JSON.stringify({ text, at });
    act(() =>
      useSpinthStore.setState({
        defaultToolOptions: {
          sequence: { kind: 'activation' },
          _hint: { payload: payload('请先放置生命线，并在生命线虚线轴上点击或下拉添加激活条', 1) },
        },
      }),
    );
    expect(hintEl()!.textContent).toBe('请先放置生命线，并在生命线虚线轴上点击或下拉添加激活条');
    expect(hintEl()!.className).toContain('border-warning/40');
    expect(hintEl()!.className).toContain('bg-warning-soft');
    expect(hintEl()!.className).toContain('text-warning');
    expect(heard).toContain('请先放置生命线，并在生命线虚线轴上点击或下拉添加激活条');

    act(() => vi.advanceTimersByTime(2600));
    expect(hintEl()!.textContent).toBe('激活条：在生命线虚线轴上点击或下拉放置激活条');
    expect(hintEl()!.className).not.toContain('bg-warning-soft');

    act(() =>
      useSpinthStore.setState({
        defaultToolOptions: {
          sequence: { kind: 'activation' },
          _hint: {
            payload: payload('请拖至目标生命线的虚线轴后松手（自调用需纵向拉出一定间距）', 2),
          },
        },
      }),
    );
    expect(hintEl()!.textContent).toContain('请拖至目标生命线');
    act(() => useSpinthStore.setState({ cursorMode: 'cursor' }));
    expect(hintEl()).toBeNull();
    act(() => vi.advanceTimersByTime(3000));
    expect(hintEl()).toBeNull();
    off();
  });

  it('挂载前已有历史 _hint.payload：首次挂载不重播警示、不 announce', () => {
    const heard: string[] = [];
    const off = subscribeAnnouncements((text) => heard.push(text));
    useSpinthStore.setState({
      cursorMode: 'uml',
      defaultToolOptions: {
        uml: { kind: 'class' },
        _hint: { payload: JSON.stringify({ text: '请先放置生命线', at: 1 }) },
      },
    });
    act(() => root.render(<ToolUsageHint />));
    expect(hintEl()).toBeNull();
    expect(heard).toEqual([]);
    // 切到受限工具也不会把那条历史 payload 当成新提示重播，只显示常态指引
    act(() =>
      useSpinthStore.setState({
        cursorMode: 'sequence',
        defaultToolOptions: {
          sequence: { kind: 'activation' },
          _hint: { payload: JSON.stringify({ text: '请先放置生命线', at: 1 }) },
        },
      }),
    );
    expect(hintEl()?.textContent).toBe('激活条：在生命线虚线轴上点击或下拉放置激活条');
    expect(heard).toEqual([]);
    off();
  });

  it('警示态中切换专业子工具：立即清空警示条并清 timer', () => {
    vi.useFakeTimers();
    act(() => root.render(<ToolUsageHint />));
    act(() =>
      useSpinthStore.setState({
        cursorMode: 'sequence',
        defaultToolOptions: { sequence: { kind: 'activation' } },
      }),
    );
    act(() =>
      useSpinthStore.setState({
        defaultToolOptions: {
          sequence: { kind: 'activation' },
          _hint: { payload: JSON.stringify({ text: '请先放置生命线', at: 1 }) },
        },
      }),
    );
    expect(hintEl()!.textContent).toBe('请先放置生命线');
    act(() =>
      useSpinthStore.setState({
        defaultToolOptions: {
          sequence: { kind: 'lifeline' },
          _hint: { payload: JSON.stringify({ text: '请先放置生命线', at: 1 }) },
        },
      }),
    );
    expect(hintEl()).toBeNull();
    act(() => vi.advanceTimersByTime(2600));
    expect(hintEl()).toBeNull();
  });
});
