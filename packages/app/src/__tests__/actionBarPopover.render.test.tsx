// @vitest-environment jsdom
/**
 * ActionBar popover 互斥（多个触发钮可同时开面板）：
 * 开合单源上提 ActionBar（openPopoverId）——连点两个触发钮同屏至多一面板；
 * bar 内 pointerdown（被容器 stopPropagation 遮蔽、到不了 window
 * outside-click）由容器统一收起。手法同 readonlyGate.render：createRoot +
 * act + store 直写，零新依赖。
 */
import { act } from 'react';
import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionBar } from '../components/actionBar/ActionBar';
import { subscribeAnnouncements } from '../a11y/announcement';
import { bindBoard, unbindBoard } from '../store/commands';
import { useSpinthStore, type SpinthUiState } from '../store/spinthStore';
import type { IActionBarSchema } from '@spinth/core';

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
  unbindBoard();
  host.remove();
  vi.restoreAllMocks();
});

function render(el: ReactNode): void {
  act(() => root.render(el));
}

function setState(patch: Partial<SpinthUiState>): void {
  act(() => useSpinthStore.setState(patch));
}

/** 派发原生事件（React 合成事件在根容器代理，bubbles 即达） */
function fire(el: Element, type: 'pointerdown' | 'click'): void {
  act(() => {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
  });
}

function trigger(label: string): HTMLButtonElement {
  const btn = host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (!btn) throw new Error(`trigger[${label}] not found`);
  return btn;
}

describe('ActionBar popover 互斥（开合单源 openPopoverId）', () => {
  const schema: IActionBarSchema = {
    type: 'SHAPE',
    items: [
      {
        id: 'color',
        kind: 'popover',
        label: '填充',
        value: 'none',
        options: [
          { id: 'none', label: '无' },
          { id: 'blue', label: '蓝' },
        ],
      },
      {
        id: 'fontSize',
        kind: 'popover',
        label: '字号',
        value: 'md',
        options: [{ id: 'md', label: '中' }],
      },
    ],
  };
  const bounds = { x: 40, y: 40, width: 120, height: 80 };

  function mount(): void {
    setState({ editable: true, actionBar: { schema, bounds } });
    render(<ActionBar />);
  }

  function restore(): void {
    const base = useSpinthStore.getState();
    setState({ editable: base.editable, actionBar: base.actionBar });
  }

  it('点触发钮 A 开面板；再点触发钮 B → A 收 B 开（同屏至多一面板）', () => {
    mount();
    fire(trigger('填充'), 'pointerdown');
    fire(trigger('填充'), 'click');
    expect(host.querySelectorAll('[data-spinth-popover-panel]')).toHaveLength(1);
    expect(trigger('填充').getAttribute('aria-expanded')).toBe('true');

    fire(trigger('字号'), 'pointerdown');
    fire(trigger('字号'), 'click');
    expect(host.querySelectorAll('[data-spinth-popover-panel]')).toHaveLength(1);
    expect(trigger('填充').getAttribute('aria-expanded')).toBe('false');
    expect(trigger('字号').getAttribute('aria-expanded')).toBe('true');
    restore();
  });

  it('面板开着时点 bar 内非面板区域（栏空白）→ 收起并回焦触发钮（焦点不落地）', () => {
    mount();
    fire(trigger('填充'), 'pointerdown');
    fire(trigger('填充'), 'click');
    expect(host.querySelectorAll('[data-spinth-popover-panel]')).toHaveLength(1);

    const bar = host.querySelector('[data-spinth-action-bar]');
    if (!bar) throw new Error('action bar not found');
    fire(bar, 'pointerdown'); // target = 栏自身（面板/触发钮之外）
    expect(host.querySelectorAll('[data-spinth-popover-panel]')).toHaveLength(0);
    expect(trigger('填充').getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger('填充')); // 面板卸载焦点回触发钮
    restore();
  });

  it('只读往返（editable 翻 false 再回 true，schema 引用不变）→ 面板不自动重开', () => {
    mount();
    fire(trigger('填充'), 'pointerdown');
    fire(trigger('填充'), 'click');
    expect(host.querySelectorAll('[data-spinth-popover-panel]')).toHaveLength(1);

    setState({ editable: false }); // bar 消失（schema 未变，[schema] effect 不触发）
    setState({ editable: true });
    expect(host.querySelectorAll('[data-spinth-popover-panel]')).toHaveLength(0);
    expect(trigger('填充').getAttribute('aria-expanded')).toBe('false');
    restore();
  });

  it('Esc 收起且回焦触发钮', () => {
    mount();
    fire(trigger('填充'), 'pointerdown');
    fire(trigger('填充'), 'click');
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(host.querySelectorAll('[data-spinth-popover-panel]')).toHaveLength(0);
    expect(document.activeElement).toBe(trigger('填充'));
    restore();
  });

  it('schema 结构签名变化（换选区）→ 面板收起', () => {
    mount();
    fire(trigger('填充'), 'pointerdown');
    fire(trigger('填充'), 'click');
    expect(host.querySelectorAll('[data-spinth-popover-panel]')).toHaveLength(1);

    setState({ actionBar: { schema: { ...schema, type: 'SYMBOL' }, bounds } }); // 类型变化 = 换选区
    expect(host.querySelectorAll('[data-spinth-popover-panel]')).toHaveLength(0);
    restore();
  });

  it('action 选项（打开编辑会话）：收起面板但不回焦触发钮', () => {
    const actionSchema: IActionBarSchema = {
      type: 'LINE',
      items: [
        {
          id: 'textSide',
          kind: 'popover',
          label: '文字与标签',
          value: 'on',
          options: [
            { id: 'on', label: '线上' },
            { id: 'start-label', label: '起点标签', action: true },
          ],
        },
      ],
    };
    setState({ editable: true, actionBar: { schema: actionSchema, bounds } });
    render(<ActionBar />);
    fire(trigger('文字与标签'), 'pointerdown');
    fire(trigger('文字与标签'), 'click');
    const option = host.querySelector<HTMLButtonElement>('button[aria-label="起点标签"]');
    if (!option) throw new Error('action option not found');
    fire(option, 'click');
    expect(host.querySelectorAll('[data-spinth-popover-panel]')).toHaveLength(0);
    // 普通选项回焦触发钮；action 选项不能——会把 plain 编辑器的 focus 抢走
    expect(document.activeElement).not.toBe(trigger('文字与标签'));
    restore();
  });

  it('分组分隔线、色块选中环、选项级禁用与 Mixed 图标兜底', () => {
    const grouped: IActionBarSchema = {
      type: 'SHAPE',
      items: [
        {
          id: 'shapeType',
          kind: 'popover',
          label: '图形',
          group: 'form',
          value: 'rect',
          options: [],
        },
        {
          id: 'color',
          kind: 'popover',
          label: '填充',
          group: 'style',
          icon: 'shape',
          value: '#f00',
          options: [
            { id: '#f00', label: '红', swatch: '#f00' },
            { id: '#0f0', label: '绿', swatch: '#0f0', disabled: true },
          ],
        },
        {
          id: 'fontSize',
          kind: 'popover',
          label: '字号',
          group: 'text',
          icon: 'text',
          value: '',
          options: [],
        },
      ],
    };
    setState({ editable: true, actionBar: { schema: grouped, bounds } });
    render(<ActionBar />);
    const bar = host.querySelector('[data-spinth-action-bar]')!;
    expect(bar.querySelectorAll(':scope > span[aria-hidden]')).toHaveLength(3);
    fire(trigger('填充'), 'pointerdown');
    fire(trigger('填充'), 'click');
    const activeSwatch = host.querySelector(
      '[data-spinth-popover-panel] button[aria-checked="true"] span',
    )!;
    expect(activeSwatch.className).toContain('ring-2');
    const disabled = host.querySelector<HTMLButtonElement>(
      '[data-spinth-popover-panel] button[aria-label="绿"]',
    )!;
    expect(disabled.disabled).toBe(true);
    expect(disabled.getAttribute('aria-disabled')).toBe('true');
    // Mixed（value=''）触发钮用 item.icon，而不是 FALLBACK 占位
    expect(trigger('字号').querySelector('svg')).not.toBeNull();
    restore();
  });

  it('richFormatState 非空时渲染 5 个格式按钮并按态 aria-pressed', async () => {
    setState({
      editable: true,
      actionBar: { schema, bounds },
      richFormatState: {
        widgetId: 'w1',
        bold: true,
        italic: false,
        underline: true,
        strike: false,
        bulletList: false,
      },
    });
    render(<ActionBar />);
    await vi.waitFor(() =>
      expect(host.querySelectorAll('[data-spinth-rich-controls] button')).toHaveLength(5),
    );
    expect(host.querySelector('button[aria-label="加粗"]')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(host.querySelector('button[aria-label="斜体"]')?.getAttribute('aria-pressed')).toBe(
      'false',
    );
    setState({ richFormatState: null });
  });

  it('点击无序列表按钮切换 richFormatState 与 aria-pressed', async () => {
    const toggleRichMark = vi.fn((mark: string) => {
      const cur = useSpinthStore.getState().richFormatState!;
      if (mark === 'bulletList') {
        useSpinthStore.setState({ richFormatState: { ...cur, bulletList: !cur.bulletList } });
      }
    });
    bindBoard({ toggleRichMark } as unknown as Parameters<typeof bindBoard>[0]);
    setState({
      editable: true,
      actionBar: { schema, bounds },
      richFormatState: {
        widgetId: 'w1',
        bold: false,
        italic: false,
        underline: false,
        strike: false,
        bulletList: false,
      },
    });
    render(<ActionBar />);
    await vi.waitFor(() =>
      expect(host.querySelectorAll('[data-spinth-rich-controls] button')).toHaveLength(5),
    );
    const bullet = host.querySelector<HTMLButtonElement>('button[aria-label="无序列表"]')!;
    expect(bullet.getAttribute('aria-pressed')).toBe('false');
    fire(bullet, 'pointerdown');
    fire(bullet, 'click');
    expect(toggleRichMark).toHaveBeenCalledWith('bulletList');
    expect(bullet.getAttribute('aria-pressed')).toBe('true');
    fire(bullet, 'pointerdown');
    fire(bullet, 'click');
    expect(bullet.getAttribute('aria-pressed')).toBe('false');
    setState({ richFormatState: null });
  });

  it('role=toolbar：一级按钮单 Tab 停靠、左右方向键移动且不进入 Popover 菜单项', () => {
    mount();
    const bar = host.querySelector<HTMLElement>('[data-spinth-action-bar]')!;
    expect(bar.getAttribute('role')).toBe('toolbar');
    expect(bar.getAttribute('aria-label')).toBe('元素操作栏');
    const items = Array.from(bar.querySelectorAll<HTMLButtonElement>('[data-actionbar-item]'));
    expect(items.length).toBeGreaterThanOrEqual(2);
    expect(items.filter((b) => b.tabIndex === 0)).toHaveLength(1);
    expect(items[0]!.tabIndex).toBe(0);

    fire(trigger('填充'), 'pointerdown');
    fire(trigger('填充'), 'click');
    expect(host.querySelectorAll('[data-spinth-popover-panel]')).toHaveLength(1);
    items[0]!.focus();
    act(() => {
      items[0]!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
      );
    });
    expect(document.activeElement).toBe(items[1]);
    expect(document.activeElement?.getAttribute('role')).not.toBe('menuitemradio');
    act(() => {
      items[1]!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }),
      );
    });
    expect(document.activeElement).toBe(items[0]);
    restore();
  });

  it('>8 项且无自定义取色时使用 5 列网格；allowCustomColor 仍保持 flex-wrap', () => {
    const options = Array.from({ length: 9 }, (_, i) => ({ id: `o${i}`, label: `选项${i}` }));
    const gridSchema: IActionBarSchema = {
      type: 'SHAPE',
      items: [
        {
          id: 'shapeType',
          kind: 'popover',
          label: '图形',
          value: 'o0',
          options,
        },
      ],
    };
    setState({ editable: true, actionBar: { schema: gridSchema, bounds } });
    render(<ActionBar />);
    fire(trigger('图形'), 'pointerdown');
    fire(trigger('图形'), 'click');
    const gridPanel = host.querySelector('[data-spinth-popover-panel]')!;
    expect(gridPanel.className).toContain('grid-cols-5');
    expect(gridPanel.className).not.toContain('flex-wrap');

    const colorSchema: IActionBarSchema = {
      type: 'SHAPE',
      items: [
        {
          id: 'shapeType',
          kind: 'popover',
          label: '图形',
          value: 'o0',
          options,
          allowCustomColor: true,
        },
      ],
    };
    setState({ actionBar: { schema: colorSchema, bounds } });
    // 同结构签名下仅切换 allowCustomColor：面板保持打开并即时切为纵向堆叠 + 6 列色块网格
    const flexPanel = host.querySelector('[data-spinth-popover-panel]')!;
    expect(flexPanel.className).toContain('flex-col');
    expect(flexPanel.className).not.toContain('grid-cols-5');
    expect(flexPanel.querySelector('.grid-cols-6')).not.toBeNull();
  });

  it('触发器靠底边时翻到上方，窗口 resize 后按新几何重算', () => {
    mount();
    const root = host.querySelector<HTMLElement>('[data-spinth-popover="color"]')!;
    let rect = {
      left: 300,
      top: 760,
      right: 360,
      bottom: 792,
      width: 60,
      height: 32,
    } as DOMRect;
    vi.spyOn(root, 'getBoundingClientRect').mockImplementation(() => rect);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
    fire(trigger('填充'), 'pointerdown');
    fire(trigger('填充'), 'click');
    const panel = host.querySelector('[data-spinth-popover-panel]')!;
    expect(panel.className).toContain('bottom-full');
    expect(panel.className).toContain('mb-[13px]');

    rect = { left: 300, top: 200, right: 360, bottom: 232, width: 60, height: 32 } as DOMRect;
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(panel.className).toContain('top-full');
    expect(panel.className).toContain('mt-[13px]');
    restore();
  });

  it('按 ActionBar 方位远离图元：上方优先向上、下方优先向下，空间不足才翻转', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.hasAttribute('data-spinth-popover-panel') ? 100 : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.hasAttribute('data-spinth-popover-panel') ? 200 : 0;
    });
    const rect = (top: number): DOMRect =>
      ({ left: 300, top, right: 360, bottom: top + 32, width: 60, height: 32 }) as DOMRect;

    let variant = 0;
    const openAt = (barY: number, triggerTop: number): string => {
      variant += 1;
      const items = schema.items.map((item) =>
        item.id === 'color' ? { ...item, id: `color${variant}` } : item,
      );
      setState({
        editable: true,
        actionBar: { schema: { ...schema, items }, bounds: { ...bounds, y: barY } },
      });
      render(<ActionBar />);
      const pop = host.querySelector<HTMLElement>('[data-spinth-popover]')!;
      vi.spyOn(pop, 'getBoundingClientRect').mockReturnValue(rect(triggerTop));
      fire(trigger('填充'), 'pointerdown');
      fire(trigger('填充'), 'click');
      return host.querySelector('[data-spinth-popover-panel]')!.className;
    };
    // 上下都够：bar above 时优先 top（bottom-full），bar below 时优先 bottom（top-full）
    expect(openAt(400, 500)).toContain('bottom-full');
    expect(openAt(40, 500)).toContain('top-full');
    // 空间不足：above 且顶部不够 → 向下翻；below 且底部不够 → 向上翻
    expect(openAt(400, 100)).toContain('top-full');
    expect(openAt(40, 740)).toContain('bottom-full');
    restore();
  });

  it('宿主重渲染（bounds 变、schema 引用不变）不重挂 Esc/外点监听', () => {
    mount();
    fire(trigger('填充'), 'pointerdown');
    fire(trigger('填充'), 'click');
    expect(host.querySelectorAll('[data-spinth-popover-panel]')).toHaveLength(1);

    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');

    // ActionBar 每次渲染都重建内联 onOpenChange；latest-ref 下两路 effect 只随
    // open 挂卸，宿主重渲染不应再碰 window 监听（旧实现会 remove+add 各一次）
    setState({ actionBar: { schema, bounds: { ...bounds, x: bounds.x + 8 } } });
    expect(host.querySelectorAll('[data-spinth-popover-panel]')).toHaveLength(1);

    const relevantCount = (calls: ReadonlyArray<readonly unknown[]>): number =>
      calls.filter(([type]) => type === 'keydown' || type === 'pointerdown').length;
    expect(relevantCount(addSpy.mock.calls)).toBe(0);
    expect(relevantCount(removeSpy.mock.calls)).toBe(0);
    restore();
  });

  it('自定义取色失焦同构 schema 重建不关闭，确认后提交并关闭', async () => {
    const updateSelectedStyle = vi.fn();
    bindBoard({ updateSelectedStyle } as unknown as Parameters<typeof bindBoard>[0]);
    const colorSchema: IActionBarSchema = {
      type: 'SHAPE',
      items: [
        {
          id: 'color',
          kind: 'popover',
          label: '填充',
          value: 'none',
          allowCustomColor: true,
          options: [
            { id: 'none', label: '无' },
            { id: 'blue', label: '蓝', swatch: '#3b82f6' },
          ],
        },
      ],
    };
    setState({ editable: true, actionBar: { schema: colorSchema, bounds } });
    render(<ActionBar />);
    fire(trigger('填充'), 'pointerdown');
    fire(trigger('填充'), 'click');
    await vi.waitFor(() => {
      expect(host.querySelector('input[aria-label="输入十六进制色值"]')).not.toBeNull();
    });
    const hex = host.querySelector<HTMLInputElement>('input[aria-label="输入十六进制色值"]')!;
    act(() => {
      hex.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(hex, '#ff5500');
      hex.dispatchEvent(new Event('input', { bubbles: true }));
      hex.blur();
    });
    // 父级收到 onPreview 后下发新引用、但结构签名相同的 schema（只更新色值）——面板保持
    const nextSchema: IActionBarSchema = {
      ...colorSchema,
      items: [{ ...colorSchema.items[0]!, value: '#ff5500' }],
    };
    setState({ actionBar: { schema: nextSchema, bounds } });
    expect(host.querySelectorAll('[data-spinth-popover-panel]')).toHaveLength(1);
    expect(updateSelectedStyle).toHaveBeenCalledWith({ color: '#ff5500' });

    const confirm = host.querySelector<HTMLButtonElement>('button[aria-label="确认颜色"]')!;
    expect(confirm.className).toContain('border border-edge');
    expect(confirm.className).toContain('bg-surface-hover');
    fire(confirm, 'click');
    expect(host.querySelectorAll('[data-spinth-popover-panel]')).toHaveLength(0);
    expect(updateSelectedStyle).toHaveBeenLastCalledWith({ color: '#ff5500' });
  });

  it('复制样式轻反馈：图标/高亮/播报 900ms 自动复位，选区变化提前清理', async () => {
    const copyStyleFromSelected = vi.fn(() => true);
    bindBoard({ copyStyleFromSelected } as unknown as Parameters<typeof bindBoard>[0]);
    const heard: string[] = [];
    const off = subscribeAnnouncements((text) => heard.push(text));
    const copySchema: IActionBarSchema = {
      type: 'SHAPE',
      items: [
        {
          id: 'copyStyle',
          kind: 'action',
          label: '复制样式',
          icon: 'paint-roller',
          group: 'action',
        },
      ],
    };
    setState({
      editable: true,
      actionBar: { schema: copySchema, bounds },
      richFormatState: null,
      selectedIds: ['w1'],
    });
    render(<ActionBar />);
    const copyButton = (): HTMLButtonElement =>
      host.querySelector<HTMLButtonElement>('button[aria-label="复制样式"]')!;
    const beforeIcon = copyButton().innerHTML;
    fire(copyButton(), 'click');
    expect(copyStyleFromSelected).toHaveBeenCalledTimes(1);
    expect(heard).toContain('已复制样式');
    expect(copyButton().className).toContain('bg-accent-soft');
    expect(copyButton().className).toContain('text-accent-ink');
    expect(copyButton().innerHTML).not.toBe(beforeIcon);

    // 复制成功新增 pasteStyle 项会令 schemaKey 变，但选区未变——反馈不能被它清掉
    setState({
      actionBar: {
        schema: {
          ...copySchema,
          items: [
            ...copySchema.items,
            { id: 'pasteStyle', kind: 'action', label: '粘贴样式', icon: 'paintbrush' },
          ],
        },
        bounds,
      },
    });
    expect(copyButton().className).toContain('bg-accent-soft');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 950));
    });
    expect(copyButton().className).not.toContain('bg-accent-soft');
    expect(copyButton().innerHTML).toBe(beforeIcon);

    fire(copyButton(), 'click');
    expect(copyButton().className).toContain('bg-accent-soft');
    act(() => useSpinthStore.setState({ selectedIds: ['w2'] }));
    expect(copyButton().className).not.toContain('bg-accent-soft');
    off();
    setState({ selectedIds: [] });
  });

  it('上方存在重叠顶栏悬浮岛且净空不足时，二级面板向下展开避让', () => {
    const island = document.createElement('div');
    island.setAttribute('data-spinth-island', 'top-left');
    vi.spyOn(island, 'getBoundingClientRect').mockReturnValue({
      left: 12,
      top: 12,
      right: 320,
      bottom: 64,
      width: 308,
      height: 52,
      x: 12,
      y: 12,
      toJSON: () => ({}),
    });
    document.body.appendChild(island);

    const prevHeight = window.innerHeight;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    try {
      setState({
        editable: true,
        actionBar: { schema, bounds: { x: 80, y: 180, width: 120, height: 80 } },
      });
      render(<ActionBar />);

      const popWrap = host.querySelector<HTMLElement>('[data-spinth-popover="color"]');
      if (!popWrap) throw new Error('popover wrapper not found');
      vi.spyOn(popWrap, 'getBoundingClientRect').mockReturnValue({
        left: 100,
        top: 130,
        right: 140,
        bottom: 158,
        width: 40,
        height: 28,
        x: 100,
        y: 130,
        toJSON: () => ({}),
      });

      fire(trigger('填充'), 'pointerdown');
      fire(trigger('填充'), 'click');

      const panel = host.querySelector<HTMLElement>('[data-spinth-popover-panel]');
      if (!panel) throw new Error('popover panel not found');
      Object.defineProperty(panel, 'offsetWidth', { configurable: true, value: 200 });
      Object.defineProperty(panel, 'offsetHeight', { configurable: true, value: 120 });

      act(() => {
        window.dispatchEvent(new Event('resize'));
      });

      // 无顶栏时 spaceAbove=122；扣除顶栏 bottom+8=72 后仅剩 58 < ph(120)+13=133，应向下展开
      expect(panel.className).toContain('top-full');
      expect(panel.className).not.toContain('bottom-full');
    } finally {
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: prevHeight });
      island.remove();
    }
  });

  it('上方剩余空间落在 [ph+8, ph+13) 临界带时仍向下翻转，不侵入 8px 安全净空', () => {
    const prevHeight = window.innerHeight;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });
    try {
      setState({
        editable: true,
        actionBar: { schema, bounds: { x: 100, y: 200, width: 120, height: 80 } },
      });
      render(<ActionBar />);

      const popWrap = host.querySelector<HTMLElement>('[data-spinth-popover="color"]');
      if (!popWrap) throw new Error('popover wrapper not found');
      // topLimit=8、top=138 → spaceAbove=130：满足旧 ph+8=128，但小于实际 ph+13=133，应翻到下方
      vi.spyOn(popWrap, 'getBoundingClientRect').mockReturnValue({
        left: 100,
        top: 138,
        right: 140,
        bottom: 166,
        width: 40,
        height: 28,
        x: 100,
        y: 138,
        toJSON: () => ({}),
      });

      fire(trigger('填充'), 'pointerdown');
      fire(trigger('填充'), 'click');

      const panel = host.querySelector<HTMLElement>('[data-spinth-popover-panel]');
      if (!panel) throw new Error('popover panel not found');
      Object.defineProperty(panel, 'offsetWidth', { configurable: true, value: 200 });
      Object.defineProperty(panel, 'offsetHeight', { configurable: true, value: 120 });

      act(() => {
        window.dispatchEvent(new Event('resize'));
      });

      expect(panel.className).toContain('top-full');
      expect(panel.className).toContain('mt-[13px]');
    } finally {
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: prevHeight });
    }
  });
});
