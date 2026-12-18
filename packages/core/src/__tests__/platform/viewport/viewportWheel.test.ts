// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleViewportWheel } from '../../../platform/viewport/viewportService';

/** 视口滚轮分发（docs/03-render-and-interaction/render-engine.md）：修饰键缩放、裸滚轮平移、浮层内放行。 */

function makeHarness(pageHeight = 600) {
  const container = document.createElement('div');
  const ui = document.createElement('div');
  ui.dataset.spinthUi = '';
  container.appendChild(ui);
  document.body.appendChild(container);
  const wheelPlugin = { options: { wheelZoom: false } };
  const panBy = vi.fn();
  const onWheel = (e: WheelEvent): void => handleViewportWheel(e, wheelPlugin, panBy, pageHeight);
  container.addEventListener('wheel', onWheel, { capture: true, passive: false });
  return {
    container,
    ui,
    wheelPlugin,
    panBy,
    dispatch(target: EventTarget, init: WheelEventInit): WheelEvent {
      const ev = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
      target.dispatchEvent(ev);
      return ev;
    },
    dispose(): void {
      container.removeEventListener('wheel', onWheel, { capture: true });
      container.remove();
    },
  };
}

describe('handleViewportWheel', () => {
  let h: ReturnType<typeof makeHarness>;
  afterEach(() => h?.dispose());

  it('Cmd+wheel 与 Ctrl+wheel 开启 wheelZoom、preventDefault 且不手动平移', () => {
    h = makeHarness();
    for (const mod of [{ metaKey: true }, { ctrlKey: true }]) {
      h.wheelPlugin.options.wheelZoom = false;
      const ev = h.dispatch(h.container, { ...mod, deltaY: -120 });
      expect(ev.defaultPrevented).toBe(true);
      expect(h.wheelPlugin.options.wheelZoom).toBe(true);
      expect(h.panBy).not.toHaveBeenCalled();
    }
  });

  it('裸滚轮关闭 wheelZoom、preventDefault 并按 deltaMode 归一后平移', () => {
    h = makeHarness();
    h.wheelPlugin.options.wheelZoom = true;
    const ev0 = h.dispatch(h.container, { deltaX: 10, deltaY: 20, deltaMode: 0 });
    expect(ev0.defaultPrevented).toBe(true);
    expect(h.wheelPlugin.options.wheelZoom).toBe(false);
    expect(h.panBy).toHaveBeenLastCalledWith(-10, -20);

    h.dispatch(h.container, { deltaX: 10, deltaY: 20, deltaMode: 1 });
    expect(h.panBy).toHaveBeenLastCalledWith(-200, -400);

    h.dispatch(h.container, { deltaX: 10, deltaY: 20, deltaMode: 2 });
    expect(h.panBy).toHaveBeenLastCalledWith(-6000, -12000);
  });

  it('deltaMode=2 无容器高度时用 600 兜底', () => {
    h = makeHarness(0);
    h.dispatch(h.container, { deltaX: 1, deltaY: 2, deltaMode: 2 });
    expect(h.panBy).toHaveBeenLastCalledWith(-600, -1200);
  });

  it('事件源位于 [data-spinth-ui] 子树内完全放行', () => {
    h = makeHarness();
    h.wheelPlugin.options.wheelZoom = true;
    const zoomEv = h.dispatch(h.ui, { ctrlKey: true, deltaY: -120 });
    const panEv = h.dispatch(h.ui, { deltaX: 10, deltaY: 20 });
    expect(zoomEv.defaultPrevented).toBe(false);
    expect(panEv.defaultPrevented).toBe(false);
    expect(h.panBy).not.toHaveBeenCalled();
    expect(h.wheelPlugin.options.wheelZoom).toBe(true);
  });
});
