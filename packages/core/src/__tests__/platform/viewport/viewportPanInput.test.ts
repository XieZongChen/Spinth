// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject } from 'rxjs';
import {
  ViewportPanInput,
  type IViewportPanHost,
} from '../../../platform/viewport/viewportPanInput';
import type { CursorMode } from '../../../types';

/**
 * 视口平移输入（docs/03-render-and-interaction/render-engine.md）：
 * 空格只切换视口内部 spacePanning 与 drag 插件，不写 cursorMode$；
 * 中键按增量 panBy；按压光标 grab/grabbing 由覆盖态单源决定。
 */

interface IHarness {
  input: ViewportPanInput;
  canvas: HTMLCanvasElement;
  cursorMode$: BehaviorSubject<CursorMode>;
  setBlocked: (v: boolean) => void;
  calls: {
    drag: ReturnType<typeof vi.fn>;
    routing: ReturnType<typeof vi.fn>;
    pan: ReturnType<typeof vi.fn>;
    cursor: ReturnType<typeof vi.fn>;
  };
}

function makeHarness(): IHarness {
  const canvas = document.createElement('canvas');
  document.body.appendChild(canvas);
  const cursorMode$ = new BehaviorSubject<CursorMode>('cursor');
  let blocked = false;
  const calls = {
    drag: vi.fn(),
    routing: vi.fn(),
    pan: vi.fn(),
    cursor: vi.fn(),
  };
  const host: IViewportPanHost = {
    canvas,
    cursorMode$,
    isSpacePanBlocked: () => blocked,
    refreshDragPlugin: calls.drag,
    setRoutingPaused: calls.routing,
    panBy: calls.pan,
    refreshCursor: calls.cursor,
  };
  const input = new ViewportPanInput(host);
  input.bind();
  return { input, canvas, cursorMode$, setBlocked: (v) => (blocked = v), calls };
}

function key(type: 'keydown' | 'keyup', code = 'Space', target: EventTarget = window): void {
  target.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
}

function pointer(
  target: EventTarget,
  type: string,
  init: { button?: number; clientX?: number; clientY?: number },
): MouseEvent {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
}

describe('ViewportPanInput', () => {
  let h: IHarness;
  afterEach(() => {
    h?.input.dispose();
    document.body.innerHTML = '';
  });

  it('空格按下/松开只切 routing 与 drag 插件，不写 cursorMode$', () => {
    h = makeHarness();
    key('keydown');
    expect(h.input.spacePanning).toBe(true);
    expect(h.input.cursorOverride).toBe('grab');
    expect(h.calls.routing).toHaveBeenLastCalledWith(true);
    expect(h.calls.drag).toHaveBeenCalled();
    expect(h.cursorMode$.value).toBe('cursor');

    key('keyup');
    expect(h.input.spacePanning).toBe(false);
    expect(h.input.cursorOverride).toBeNull();
    expect(h.calls.routing).toHaveBeenLastCalledWith(false);
    expect(h.cursorMode$.value).toBe('cursor');
  });

  it('阻断态（模态/在途手势）不进入临时抓手，但仍拦页面滚动', () => {
    h = makeHarness();
    h.setBlocked(true);
    const e = new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(h.input.spacePanning).toBe(false);
    expect(h.calls.routing).not.toHaveBeenCalled();
  });

  it('输入态/浏览器控件焦点不接管空格', () => {
    h = makeHarness();
    const input = document.createElement('input');
    document.body.appendChild(input);
    key('keydown', 'Space', input);
    expect(h.input.spacePanning).toBe(false);

    const button = document.createElement('button');
    document.body.appendChild(button);
    key('keydown', 'Space', button);
    expect(h.input.spacePanning).toBe(false);
  });

  it('中键拖拽按增量 panBy，按下抓取光标、松开恢复', () => {
    h = makeHarness();
    const down = pointer(h.canvas, 'pointerdown', {
      button: 1,
      clientX: 100,
      clientY: 100,
    });
    expect(down.defaultPrevented).toBe(true);
    expect(h.input.isPanning).toBe(true);
    expect(h.input.cursorOverride).toBe('grabbing');

    pointer(window, 'pointermove', { clientX: 130, clientY: 140 });
    expect(h.calls.pan).toHaveBeenLastCalledWith(30, 40);
    pointer(window, 'pointermove', { clientX: 150, clientY: 150 });
    expect(h.calls.pan).toHaveBeenLastCalledWith(20, 10);

    pointer(window, 'pointerup', { button: 1, clientX: 150, clientY: 150 });
    expect(h.input.isPanning).toBe(false);
    expect(h.input.cursorOverride).toBeNull();
  });

  it('空格延迟收口：左键仍按下时先松空格保持平移，松左键后再退出', () => {
    h = makeHarness();
    key('keydown');
    pointer(h.canvas, 'pointerdown', { button: 0, clientX: 10, clientY: 10 });
    key('keyup');

    expect(h.input.spacePanning).toBe(true);
    expect(h.input.cursorOverride).toBe('grabbing');
    expect(h.calls.routing).toHaveBeenLastCalledWith(true);

    pointer(window, 'pointerup', { button: 0, clientX: 10, clientY: 10 });
    expect(h.input.spacePanning).toBe(false);
    expect(h.input.cursorOverride).toBeNull();
    expect(h.calls.routing).toHaveBeenLastCalledWith(false);
    expect(h.calls.drag).toHaveBeenCalledTimes(2); // keydown 进入 + pointerup 收口
  });

  it('延迟收口期再次按下空格：取消延迟，松左键后回到 grab', () => {
    h = makeHarness();
    key('keydown');
    pointer(h.canvas, 'pointerdown', { button: 0, clientX: 10, clientY: 10 });
    key('keyup');
    key('keydown'); // 取消 pending，继续本次平移

    expect(h.input.spacePanning).toBe(true);
    pointer(window, 'pointerup', { button: 0, clientX: 10, clientY: 10 });
    expect(h.input.spacePanning).toBe(true);
    expect(h.input.cursorOverride).toBe('grab');
    expect(h.calls.routing).toHaveBeenLastCalledWith(true);

    key('keyup');
    expect(h.input.spacePanning).toBe(false);
    expect(h.input.cursorOverride).toBeNull();
    expect(h.calls.routing).toHaveBeenLastCalledWith(false);
  });

  it('中键按下即暂停工具路由，松开恢复', () => {
    h = makeHarness();
    pointer(h.canvas, 'pointerdown', { button: 1, clientX: 10, clientY: 10 });
    expect(h.calls.routing).toHaveBeenLastCalledWith(true);
    pointer(window, 'pointerup', { button: 1, clientX: 10, clientY: 10 });
    expect(h.calls.routing).toHaveBeenLastCalledWith(false);
  });

  it('hand 模式左键按压 grabbing，松开恢复模式光标', () => {
    h = makeHarness();
    h.cursorMode$.next('hand');
    pointer(h.canvas, 'pointerdown', { button: 0, clientX: 10, clientY: 10 });
    expect(h.input.cursorOverride).toBe('grabbing');
    pointer(window, 'pointerup', { button: 0, clientX: 10, clientY: 10 });
    expect(h.input.cursorOverride).toBeNull();
  });

  it('window blur 复位空格/中键状态', () => {
    h = makeHarness();
    key('keydown');
    pointer(h.canvas, 'pointerdown', { button: 1, clientX: 10, clientY: 10 });
    window.dispatchEvent(new Event('blur'));
    expect(h.input.spacePanning).toBe(false);
    expect(h.input.isPanning).toBe(false);
    expect(h.input.cursorOverride).toBeNull();
    expect(h.calls.routing).toHaveBeenLastCalledWith(false);
  });

  it('dispose 后监听全部摘除', () => {
    h = makeHarness();
    h.input.dispose();
    key('keydown');
    expect(h.input.spacePanning).toBe(false);
    pointer(h.canvas, 'pointerdown', { button: 1, clientX: 10, clientY: 10 });
    expect(h.input.isPanning).toBe(false);
    h = null as never;
  });
});
