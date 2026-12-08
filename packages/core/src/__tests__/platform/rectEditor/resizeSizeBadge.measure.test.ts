import { Container, Graphics } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { stubPixiCanvasDocument } from '../../helpers/pixiNodeEnv';
import { ResizeSizeBadge } from '../../../platform/rectEditor/resizeSizeBadge';

stubPixiCanvasDocument();

/**
 * 测量时序（docs/03-render-and-interaction/selection-and-transform.md）：
 * show 当帧必须先同步文案/字号/resolution，再测量并画底框；否则换文案或
 * scale≠1 首帧会沿用上一帧的文本宽度/11px 字号，底框滞后一帧。
 */
describe('ResizeSizeBadge 测量时序', () => {
  it('show 当帧按新文案与新 scale 字号绘制底框', () => {
    const badge = new ResizeSizeBadge(new Container());
    badge.show({ x: 0, y: 0, width: 9, height: 9 }, 1, 0);
    const roundRect = vi.spyOn(Graphics.prototype, 'roundRect');
    badge.show({ x: 0, y: 0, width: 120, height: 80 }, 2, 0);

    const text = (
      badge as unknown as {
        text: {
          text: string;
          width: number;
          height: number;
          resolution: number;
          style: { fontSize: number };
        };
      }
    ).text!;
    expect(text.text).toBe('120 × 80');
    expect(text.style.fontSize).toBe(5.5);
    expect(text.resolution).toBe(2);

    const args = roundRect.mock.calls.at(-1)!;
    // padX = 6/2 = 3，padY = 3/2 = 1.5；宽度/高度都必须来自更新后的 Text
    expect(args[2]).toBeCloseTo(text.width + 6, 3);
    expect(args[3]).toBeCloseTo(text.height + 3, 3);
  });
});
