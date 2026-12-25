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

function keyW(type: 'keydown' | 'keyup', init: KeyboardEventInit = {}): void {
  act(() => {
    window.dispatchEvent(
      new KeyboardEvent(type, { code: 'KeyW', key: 'w', bubbles: true, cancelable: true, ...init }),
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
    buttons: type === 'pointerup' ? 0 : 1,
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

describe('同心圆组件轮盘交互与闸门', () => {
  it('按住 W + 画布左键唤起轮盘并阻断事件落入画布，点击扇区激活工具并关闭', async () => {
    const canvasDown = vi.fn();
    canvas.addEventListener('pointerdown', canvasDown);
    const setMode = vi.spyOn(spinthCommands, 'setCursorMode').mockImplementation(() => {});
    const setOpt = vi.spyOn(spinthCommands, 'setDefaultToolOption').mockImplementation(() => {});

    keyW('keydown');
    pointer(canvas, 'pointerdown', 600, 450);
    await flushLazy();

    expect(canvasDown).not.toHaveBeenCalled();
    expect(radialDialog()).not.toBeNull();
    // 原地松开左键并松开 W，轮盘保持展开
    pointer(window, 'pointerup', 600, 450);
    keyW('keyup');
    expect(radialDialog()).not.toBeNull();

    // 默认展开常用白板（9 项仅第 2 圈，无第 3 圈）
    expect(document.body.querySelectorAll('[data-radial-ring="ring2"]')).toHaveLength(9);
    expect(document.body.querySelectorAll('[data-radial-ring="ring3"]')).toHaveLength(0);

    // 点击折线连线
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
    keyW('keydown');
    pointer(canvas, 'pointerdown', 600, 450);
    await flushLazy();
    pointer(window, 'pointerup', 600, 450);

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

  it('按住左键直接划入扇区松手可一步激活并关闭', async () => {
    const setMode = vi.spyOn(spinthCommands, 'setCursorMode').mockImplementation(() => {});
    const setOpt = vi.spyOn(spinthCommands, 'setDefaultToolOption').mockImplementation(() => {});

    useSpinthStore.setState({ cursorMode: 'shape' });
    keyW('keydown');
    pointer(canvas, 'pointerdown', 600, 450);
    await flushLazy();

    // 基础形状位于 45°，第 2 圈正外侧 45°（r=95）为第 0 项圆角矩形
    const offset = Math.round(95 * Math.SQRT1_2);
    pointer(window, 'pointermove', 600 + offset, 450 - offset);
    pointer(window, 'pointerup', 600 + offset, 450 - offset);

    expect(setOpt).toHaveBeenCalledWith('shape', 'type', 'round-rect');
    expect(setMode).toHaveBeenCalledWith('shape');
    expect(radialDialog()).toBeNull();
  });

  it('Esc 取消关闭；只读、输入态、Cmd+W、右键菜单打开与失焦均不误触发', async () => {
    // 1. Esc 关闭
    keyW('keydown');
    pointer(canvas, 'pointerdown', 600, 450);
    await flushLazy();
    expect(radialDialog()).not.toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(radialDialog()).toBeNull();
    keyW('keyup');

    // 2. 输入框聚焦不触发
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    keyW('keydown');
    pointer(canvas, 'pointerdown', 600, 450);
    await flushLazy();
    expect(radialDialog()).toBeNull();
    input.remove();

    // 3. Cmd+W 不触发
    keyW('keydown', { metaKey: true });
    pointer(canvas, 'pointerdown', 600, 450);
    await flushLazy();
    expect(radialDialog()).toBeNull();

    // 4. 窗口失焦清除 W 按住态（防卡键）
    keyW('keydown');
    act(() => {
      window.dispatchEvent(new Event('blur'));
    });
    pointer(canvas, 'pointerdown', 600, 450);
    await flushLazy();
    expect(radialDialog()).toBeNull();

    // 5. 只读态不触发
    act(() => {
      useSpinthStore.setState({ editable: false });
    });
    keyW('keydown');
    pointer(canvas, 'pointerdown', 600, 450);
    await flushLazy();
    expect(radialDialog()).toBeNull();
  });
});
