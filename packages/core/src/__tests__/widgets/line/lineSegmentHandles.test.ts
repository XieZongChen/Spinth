import { afterEach, describe, expect, it, vi } from 'vitest';
import { Container, Graphics } from 'pixi.js';
import { LineSegmentHandles } from '../../../widgets/line/handles/lineSegmentHandles';
import { SELECTION_COLOR } from '../../../common/selectionStyle';

/** 单选连线整线柔和底层高亮（docs/03-render-and-interaction/selection-and-transform.md）。 */
describe('LineSegmentHandles：整线轻高亮', () => {
  afterEach(() => vi.restoreAllMocks());

  it('清空后先沿完整 pts 画 4/scale、alpha 0.28 的开放路径，再画原有手柄', () => {
    const parent = new Container();
    const handles = new LineSegmentHandles(parent);
    const clear = vi.spyOn(Graphics.prototype, 'clear');
    const moveTo = vi.spyOn(Graphics.prototype, 'moveTo');
    const lineTo = vi.spyOn(Graphics.prototype, 'lineTo');
    const closePath = vi.spyOn(Graphics.prototype, 'closePath');
    const stroke = vi.spyOn(Graphics.prototype, 'stroke');
    const fill = vi.spyOn(Graphics.prototype, 'fill');
    const pts = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 80 },
    ];

    handles.show(pts, 2);

    expect(stroke).toHaveBeenCalledTimes(1);
    expect(stroke).toHaveBeenLastCalledWith({
      width: 2,
      color: SELECTION_COLOR,
      alpha: 0.28,
      cap: 'round',
      join: 'round',
    });
    const strokeOrder = stroke.mock.invocationCallOrder[0]!;
    expect(clear.mock.invocationCallOrder[0]!).toBeLessThan(strokeOrder);
    expect(moveTo.mock.calls[0]).toEqual([0, 0]);
    expect(
      lineTo.mock.calls.filter((_, i) => lineTo.mock.invocationCallOrder[i]! < strokeOrder),
    ).toEqual([
      [100, 0],
      [100, 80],
    ]);
    expect(closePath.mock.invocationCallOrder.some((n) => n < strokeOrder)).toBe(false);
    expect(fill.mock.invocationCallOrder[0]!).toBeGreaterThan(strokeOrder);
    handles.destroy();
    parent.destroy();
  });

  it('不足两点不画整线高亮', () => {
    const parent = new Container();
    const handles = new LineSegmentHandles(parent);
    const stroke = vi.spyOn(Graphics.prototype, 'stroke');
    handles.show([{ x: 0, y: 0 }], 1);
    expect(stroke).not.toHaveBeenCalled();
    handles.destroy();
    parent.destroy();
  });
});
