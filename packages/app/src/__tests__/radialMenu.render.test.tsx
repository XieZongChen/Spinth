// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RadialMenuHost } from '../components/radialMenu/RadialMenuHost';
import { HOVER_INTENT_MS } from '../components/radialMenu/RadialMenu';
import { spinthCommands } from '../store/commands';
import { useSpinthStore } from '../store/spinthStore';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
let stage: HTMLDivElement;
let canvas: HTMLCanvasElement;

async function flushLazy(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function pressW(init: KeyboardEventInit = {}): void {
  act(() => {
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        code: 'KeyW',
        key: 'w',
        bubbles: true,
        cancelable: true,
        ...init,
      }),
    );
  });
}

function pointer(
  target: EventTarget,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  x: number,
  y: number,
  init: PointerEventInit = {},
): PointerEvent {
  const ev = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    buttons: type === 'pointerdown' ? 1 : 0,
    clientX: x,
    clientY: y,
    pointerId: 1,
    ...init,
  });
  act(() => {
    target.dispatchEvent(ev);
  });
  return ev;
}

function radialDialog(): HTMLElement | null {
  return document.body.querySelector<HTMLElement>('[data-spinth-radial-menu]');
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '';
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });

  stage = document.createElement('div');
  stage.id = 'stage-container';
  canvas = document.createElement('canvas');
  stage.appendChild(canvas);
  document.body.appendChild(stage);

  host = document.createElement('div');
  document.body.appendChild(host);

  useSpinthStore.setState({
    editable: true,
    editBlocked: false,
    cursorMode: 'cursor',
    treeKind: 'mind',
    richFormatState: null,
    defaultToolOptions: {},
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

  root = createRoot(host);
  act(() => {
    root.render(<RadialMenuHost />);
  });
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('同心圆组件轮盘单键 W 交互与闸门', () => {
  it('单按 W 在当前指针处唤起轮盘，再按 W 收起，点击扇区激活工具并关闭', async () => {
    const setMode = vi.spyOn(spinthCommands, 'setCursorMode').mockImplementation(() => {});
    const setOpt = vi.spyOn(spinthCommands, 'setDefaultToolOption').mockImplementation(() => {});

    pointer(window, 'pointermove', 600, 450);
    pressW();
    await flushLazy();
    expect(radialDialog()).not.toBeNull();

    // 默认展开常用白板（9 项仅第 2 圈，无第 3 圈）
    expect(document.body.querySelectorAll('[data-radial-ring="ring2"]')).toHaveLength(9);
    expect(document.body.querySelectorAll('[data-radial-ring="ring3"]')).toHaveLength(0);

    // 再次按 W 直接收起
    pressW();
    expect(radialDialog()).toBeNull();

    // 重新按 W 唤起并点击折线连线激活
    pressW();
    await flushLazy();
    const elbowBtn = document.body.querySelector<HTMLButtonElement>(
      '[data-radial-btn="line:type:ELBOWED"]',
    )!;
    expect(elbowBtn).not.toBeNull();
    act(() => elbowBtn.click());

    expect(setOpt).toHaveBeenCalledWith('line', 'type', 'ELBOWED');
    expect(setMode).toHaveBeenCalledWith('line');
    expect(radialDialog()).toBeNull();
  });

  it('悬停内圈切换至基础形状展开第 3 圈，且掠过内圈 < 90ms 不误切大类', async () => {
    pointer(window, 'pointermove', 600, 450);
    pressW();
    await flushLazy();

    // 从中心死区首次跨入第 1 圈 45°（基础形状）：0ms 立即展开 10 + 10 双外圈
    pointer(window, 'pointermove', 600 + 35, 450 - 35);
    expect(document.body.querySelectorAll('[data-radial-ring="ring2"]')).toHaveLength(10);
    expect(document.body.querySelectorAll('[data-radial-ring="ring3"]')).toHaveLength(10);

    // 斜向快速掠过第 1 圈 90°（容器与泳道）并在 40ms 后移出至第 2 圈：不应误切
    pointer(window, 'pointermove', 600 + 50, 450);
    act(() => {
      vi.advanceTimersByTime(40);
    });
    pointer(window, 'pointermove', 600 + 95, 450);
    act(() => {
      vi.advanceTimersByTime(HOVER_INTENT_MS);
    });
    expect(document.body.querySelectorAll('[data-radial-ring="ring3"]')).toHaveLength(10);

    // 停留在第 1 圈 90°（容器与泳道）满 90ms 后稳定切至 3 项无第 3 圈
    pointer(window, 'pointermove', 600 + 50, 450);
    act(() => {
      vi.advanceTimersByTime(HOVER_INTENT_MS + 5);
    });
    expect(document.body.querySelectorAll('[data-radial-ring="ring2"]')).toHaveLength(3);
    expect(document.body.querySelectorAll('[data-radial-ring="ring3"]')).toHaveLength(0);
  });

  it('在途鼠标按压拖拽期按 W 不抢断手势；无指针记录时按 W 回退视口中心展开', async () => {
    // 1. 尚无 pointermove 记录时单按 W 仍可在视口中心打开
    pressW();
    await flushLazy();
    expect(radialDialog()).not.toBeNull();
    pressW();
    expect(radialDialog()).toBeNull();

    // 2. 画布左键按下拖拽中，按 W 不弹出轮盘；松开后恢复可用
    pointer(canvas, 'pointerdown', 500, 400, { buttons: 1 });
    pressW();
    await flushLazy();
    expect(radialDialog()).toBeNull();

    pointer(window, 'pointerup', 520, 420, { buttons: 0 });
    pressW();
    await flushLazy();
    expect(radialDialog()).not.toBeNull();
  });

  it('Esc 取消关闭；输入框、Cmd+W、Shift+W 与只读态均不误触发', async () => {
    // 1. Esc 关闭
    pointer(window, 'pointermove', 600, 450);
    pressW();
    await flushLazy();
    expect(radialDialog()).not.toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(radialDialog()).toBeNull();

    // 2. 输入框聚焦不触发
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    pressW();
    await flushLazy();
    expect(radialDialog()).toBeNull();
    input.remove();

    // 3. Cmd+W / Shift+W 不触发
    pressW({ metaKey: true });
    pressW({ shiftKey: true });
    await flushLazy();
    expect(radialDialog()).toBeNull();

    // 4. 只读态不触发
    act(() => {
      useSpinthStore.setState({ editable: false });
    });
    pressW();
    await flushLazy();
    expect(radialDialog()).toBeNull();
  });

  it('SVG 根节点透传空白点击、扇区使用实底语义色且关闭后归还画布焦点', async () => {
    stage.tabIndex = 0;
    pointer(window, 'pointermove', 600, 450);
    pressW();
    await flushLazy();

    const dialog = radialDialog()!;
    expect(document.activeElement).toBe(dialog);

    // SVG 自身不吞点击，仅扇区接收事件
    const svg = dialog.querySelector('svg')!;
    expect(svg.classList.contains('pointer-events-none')).toBe(true);

    // 激活的第 1 圈大类用 accent-soft，未激活的用 surface（不用 0.06 alpha 的 surface-glass-hover）
    const activePath = dialog.querySelector<SVGPathElement>(
      '[data-radial-category="general"] path',
    )!;
    const idlePath = dialog.querySelector<SVGPathElement>('[data-radial-category="shape"] path')!;
    expect(activePath.getAttribute('fill')).toBe('var(--spinth-accent-soft)');
    expect(idlePath.getAttribute('fill')).toBe('var(--spinth-surface)');

    // 点击遮罩空白关闭并归还焦点至 #stage-container
    pointer(dialog, 'pointerdown', 100, 100);
    expect(radialDialog()).toBeNull();
    expect(document.activeElement).toBe(stage);
  });

  it('点击 4px 环间缝隙按极坐标命中激活扇区，且慢速向外斜穿第 1 圈不误切大类', async () => {
    const setMode = vi.spyOn(spinthCommands, 'setCursorMode').mockImplementation(() => {});
    const setOpt = vi.spyOn(spinthCommands, 'setDefaultToolOption').mockImplementation(() => {});

    pointer(window, 'pointermove', 600, 450);
    pressW();
    await flushLazy();

    // 先从中心跨入第 1 圈 45°（基础形状），展开 10 + 10 双外圈
    pointer(window, 'pointermove', 600 + 35, 450 - 35);
    expect(document.body.querySelectorAll('[data-radial-ring="ring3"]')).toHaveLength(10);

    // 模拟触控板慢速斜穿第 1 圈 90°（容器与泳道）：每隔 50ms 向外推进 8px，总耗时 150ms > 90ms 仍不误切
    pointer(window, 'pointermove', 600 + 36, 450);
    act(() => {
      vi.advanceTimersByTime(50);
    });
    pointer(window, 'pointermove', 600 + 46, 450);
    // 悬停未激活的第 1 圈大类图标应为 text-ink（非激活态紫色 text-accent-ink）
    const containerBtn = document.body.querySelector<HTMLButtonElement>(
      '[data-radial-cat-btn="container"]',
    )!;
    expect(containerBtn.className).toContain('text-ink');
    expect(containerBtn.className).not.toContain('text-accent-ink');
    act(() => {
      vi.advanceTimersByTime(50);
    });
    pointer(window, 'pointermove', 600 + 58, 450);
    act(() => {
      vi.advanceTimersByTime(50);
    });
    pointer(window, 'pointermove', 600 + 68, 450);
    expect(document.body.querySelectorAll('[data-radial-ring="ring3"]')).toHaveLength(10);

    // 点击 4px 环间缝隙（r = 73px，落在 ring2 45° 第 0 项圆角矩形上），穿透到 dialog 时仍准确激活而非误关
    const dialog = radialDialog()!;
    const gapOffset = Math.round(73 * Math.SQRT1_2);
    pointer(dialog, 'pointerdown', 600 + gapOffset, 450 - gapOffset);

    expect(setOpt).toHaveBeenCalledWith('shape', 'type', 'round-rect');
    expect(setMode).toHaveBeenCalledWith('shape');
    expect(radialDialog()).toBeNull();
  });

  it('轮盘打开期按鼠标右键阻止系统菜单并干净取消，不误激活环缝扇区', async () => {
    const setMode = vi.spyOn(spinthCommands, 'setCursorMode').mockImplementation(() => {});
    const setOpt = vi.spyOn(spinthCommands, 'setDefaultToolOption').mockImplementation(() => {});

    pointer(window, 'pointermove', 600, 450);
    pressW();
    await flushLazy();

    // 1. 右键 pointerdown（即使落在 4px 环缝上）直接关闭且不激活任何扇区
    const dialog = radialDialog()!;
    pointer(dialog, 'pointerdown', 600, 450 - 72, { button: 2, buttons: 2 });
    pointer(window, 'pointerup', 600, 450 - 72, { button: 2, buttons: 0 });
    expect(radialDialog()).toBeNull();
    expect(setMode).not.toHaveBeenCalled();
    expect(setOpt).not.toHaveBeenCalled();

    // 2. contextmenu 事件被 preventDefault 并关闭轮盘
    pressW();
    await flushLazy();
    const dialog2 = radialDialog()!;
    const ctxEv = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    act(() => {
      dialog2.dispatchEvent(ctxEv);
    });
    expect(ctxEv.defaultPrevented).toBe(true);
    expect(radialDialog()).toBeNull();
  });
});
