// @vitest-environment jsdom
import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { ResizeSizeBadge } from '../../../platform/rectEditor/resizeSizeBadge';

/**
 * 缩放尺寸胶囊（docs/03-render-and-interaction/selection-and-transform.md）：
 * W × H 文案、底边下方 10/scale、旋转态世界 AABB 底边中点、隐藏 state null；
 * jsdom 无 Canvas 2D 时只画背景，构造与 state 不崩。
 */

describe('ResizeSizeBadge', () => {
  it('rotation=0：文案与底边中点下方 10/scale 的 anchor', () => {
    const badge = new ResizeSizeBadge(new Container());
    expect(badge.state).toBeNull();
    badge.show({ x: 100, y: 200, width: 120, height: 80 }, 1, 0);
    expect(badge.root.visible).toBe(true);
    expect(badge.state).toEqual({ text: '120 × 80', x: 160, y: 290 });

    badge.show({ x: 100, y: 200, width: 120, height: 80 }, 2, 0);
    expect(badge.state).toEqual({ text: '120 × 80', x: 160, y: 285 });
    badge.hide();
    expect(badge.state).toBeNull();
  });

  it('rotation≠0：取世界 AABB 底边中点', () => {
    const badge = new ResizeSizeBadge(new Container());
    badge.show({ x: 0, y: 0, width: 100, height: 50 }, 1, Math.PI / 2);
    expect(badge.state).toEqual({ text: '100 × 50', x: 50, y: 85 });
  });
});
