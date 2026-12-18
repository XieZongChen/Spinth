// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleViewportWheel } from '../../../platform/viewport/viewportService';

/** 视口滚轮分发（docs/03-render-and-interaction/render-engine.md）：
 *  裸滚轮与 Ctrl/Meta 缩放、Shift+滚轮平移、浮层内放行。 */

function makeHarness(pageHeight = 600) {
  const container = document.createElement('div');
  const ui = document.createElement('div');
  ui.dataset.spinthUi = '';
  const modal = document.createElement('div');
  modal.dataset.spinthUiModal = '';
  container.append(ui, modal);
  document.body.appendChild(container);
  const wheelPlugin = { options: { wheelZoom: true } };
  const panBy = vi.fn();
  const onWheel = (e: WheelEvent): void => handleViewportWheel(e, wheelPlugin, panBy, pageHeight);
  container.addEventListener('wheel', onWheel, { capture: true, passive: false });
  return {
    container,
    ui,
    modal,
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

  it('裸滚轮、Cmd、Ctrl 及与 Shift 的修饰组合统一走缩放', () => {
    h = makeHarness();
    for (const mod of [
      {},
      { metaKey: true },
      { ctrlKey: true },
      { shiftKey: true, metaKey: true },
      { shiftKey: true, ctrlKey: true },
    ]) {
      h.wheelPlugin.options.wheelZoom = false;
      const ev = h.dispatch(h.container, { ...mod, deltaY: -120 });
      expect(ev.defaultPrevented).toBe(true);
      expect(h.wheelPlugin.options.wheelZoom).toBe(true);
      expect(h.panBy).not.toHaveBeenCalled();
    }
  });

  it('Shift+滚轮：纵向单轴映射横向平移，按 deltaMode 归一', () => {
    h = makeHarness();
    h.wheelPlugin.options.wheelZoom = true;
    const ev0 = h.dispatch(h.container, { shiftKey: true, deltaY: -120 });
    expect(ev0.defaultPrevented).toBe(true);
    expect(h.wheelPlugin.options.wheelZoom).toBe(false);
    expect(h.panBy).toHaveBeenLastCalledWith(120, 0);

    h.dispatch(h.container, { shiftKey: true, deltaY: 10, deltaMode: 1 });
    expect(h.panBy).toHaveBeenLastCalledWith(-200, 0);

    h.dispatch(h.container, { shiftKey: true, deltaY: 2, deltaMode: 2 });
    expect(h.panBy).toHaveBeenLastCalledWith(-1200, 0);
  });

  it('Shift+滚轮：有横轴 delta 时按双轴平移', () => {
    h = makeHarness();
    h.dispatch(h.container, { shiftKey: true, deltaX: 10, deltaY: 20 });
    expect(h.panBy).toHaveBeenLastCalledWith(-10, -20);
    h.dispatch(h.container, { shiftKey: true, deltaX: 3, deltaY: 0 });
    const last = h.panBy.mock.calls.at(-1)!;
    expect(last[0]).toBe(-3);
    expect(last[1]).toBeCloseTo(0);
  });

  it('Shift+滚轮 deltaMode=2 无容器高度时用 600 兜底', () => {
    h = makeHarness(0);
    h.dispatch(h.container, { shiftKey: true, deltaY: 2, deltaMode: 2 });
    expect(h.panBy).toHaveBeenLastCalledWith(-1200, 0);
  });

  it('事件源位于 [data-spinth-ui] / [data-spinth-ui-modal] 子树内完全放行', () => {
    h = makeHarness();
    h.wheelPlugin.options.wheelZoom = true;
    const uiChild = document.createElement('span');
    h.ui.appendChild(uiChild);
    for (const target of [uiChild, h.modal]) {
      const zoomEv = h.dispatch(target, { ctrlKey: true, deltaY: -120 });
      const panEv = h.dispatch(target, { shiftKey: true, deltaX: 10, deltaY: 20 });
      expect(zoomEv.defaultPrevented).toBe(false);
      expect(panEv.defaultPrevented).toBe(false);
      expect(h.panBy).not.toHaveBeenCalled();
      expect(h.wheelPlugin.options.wheelZoom).toBe(true);
    }
  });
});
