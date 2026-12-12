// @vitest-environment jsdom
import { stubPixiCanvasDocument } from '../../helpers/pixiNodeEnv';
stubPixiCanvasDocument();
import { describe, expect, it, vi } from 'vitest';
import { ViewportZoom } from '../../../platform/viewport/viewportZoom';

/**
 * 缩放收尾语义（docs/03-render-and-interaction/performance.md、CI 实测）：
 * pixi-viewport 的 Animate 是收敛式插值，慢环境下停在离目标 1.6%~3% 的残差
 * （CI 实测 1.3934 vs 1.44）。缩放次数、HUD 与 LOD 都按精确倍数解读，
 * 因此动画收尾必须把 scale 对齐到目标值；immediate 路径本就精确。
 */
function makeHost() {
  const animate = vi.fn();
  const scaleSet = vi.fn();
  const onMoved = vi.fn();
  const remove = vi.fn();
  const viewport = {
    scale: { x: 1, y: 1, set: scaleSet },
    center: { x: 100, y: 50 },
    animate,
    moveCenter: vi.fn(),
    plugins: { remove },
  };
  const host = {
    viewport,
    widgetLayer: { children: [] as unknown[] },
    getRendererSize: () => ({ width: 800, height: 600 }),
    onMoved,
  };
  return { host, animate, scaleSet, onMoved, remove };
}

type Host = ConstructorParameters<typeof ViewportZoom>[0];

describe('ViewportZoom 收尾对齐', () => {
  it('animate 收尾把 scale 对齐到精确目标并同步视口', () => {
    const { host, animate, scaleSet, onMoved } = makeHost();
    const zoom = new ViewportZoom(host as unknown as Host);

    zoom.setPageScale(1.44);

    const options = animate.mock.calls[0]?.[0] as { scale: number; callbackOnComplete: () => void };
    expect(options.scale).toBe(1.44);
    expect(typeof options.callbackOnComplete).toBe('function');

    options.callbackOnComplete();
    expect(scaleSet).toHaveBeenCalledWith(1.44);
    expect(onMoved).toHaveBeenCalled();
  });

  it('immediate 路径精确归位且先取消在飞动画', () => {
    const { host, animate, scaleSet, onMoved, remove } = makeHost();
    const zoom = new ViewportZoom(host as unknown as Host);

    zoom.setPageScale(1, undefined, true);

    expect(animate).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledWith('animate');
    expect(scaleSet).toHaveBeenCalledWith(1);
    expect(onMoved).toHaveBeenCalled();
  });
});

describe('ViewportZoom.zoomToFit 与 setView', () => {
  function makeBoundsHost(bounds: { x: number; y: number; width: number; height: number }) {
    const base = makeHost();
    (
      base.host.widgetLayer as unknown as {
        children: unknown[];
        getLocalBounds: () => typeof bounds;
      }
    ).children = [{}];
    (base.host.widgetLayer as unknown as { getLocalBounds: () => typeof bounds }).getLocalBounds =
      () => bounds;
    return base;
  }

  it('宽高按 Math.min 取缩放并钳制到 [MIN_SCALE, 1]，避免宽图被裁切', () => {
    const { host, animate, scaleSet, onMoved } = makeBoundsHost({
      x: 80,
      y: 140,
      width: 1200,
      height: 200,
    });
    const zoom = new ViewportZoom(host as unknown as Host);
    zoom.zoomToFit(100);

    // 可用区 600×400，fitX = 600/1200 = 0.5，fitY = 400/200 = 2 → 取 min = 0.5
    const opts = animate.mock.calls[0]?.[0] as {
      scale: number;
      position: { x: number; y: number };
      callbackOnComplete: () => void;
    };
    expect(opts.scale).toBeCloseTo(0.5, 4);
    expect(opts.position.x).toBe(680);
    expect(opts.position.y).toBe(240);
    opts.callbackOnComplete();
    expect(scaleSet).toHaveBeenCalledWith(0.5);
    expect(onMoved).toHaveBeenCalled();
  });

  it('immediate=true 跳过动画并同步刷新状态流（启动首帧居中用）', () => {
    const { host, animate, scaleSet, onMoved, remove } = makeBoundsHost({
      x: 80,
      y: 140,
      width: 300,
      height: 200,
    });
    const zoom = new ViewportZoom(host as unknown as Host);
    zoom.zoomToFit(100, true);

    expect(animate).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledWith('animate');
    expect(scaleSet).toHaveBeenCalledWith(1);
    expect(host.viewport.moveCenter).toHaveBeenCalledWith(
      expect.objectContaining({ x: 230, y: 240 }),
    );
    expect(onMoved).toHaveBeenCalledWith(true);
  });

  it('setView 钳制 scale 并立即 moveCenter + 同步 onMoved(true)', () => {
    const { host, scaleSet, onMoved, remove } = makeHost();
    const zoom = new ViewportZoom(host as unknown as Host);
    zoom.setView(420, 310, 99);

    expect(remove).toHaveBeenCalledWith('animate');
    expect(scaleSet).toHaveBeenCalledWith(4);
    expect(host.viewport.moveCenter).toHaveBeenCalledWith(
      expect.objectContaining({ x: 420, y: 310 }),
    );
    expect(onMoved).toHaveBeenCalledWith(true);
  });
});
