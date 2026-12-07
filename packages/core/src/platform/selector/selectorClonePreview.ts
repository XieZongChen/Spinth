import { Graphics, type Container } from 'pixi.js';
import type { IRect } from '../../common/geometry';
import { markRender } from '../../common/render';
import { SELECTION_COLOR, SELECTION_RADIUS } from '../../common/selectionStyle';
import { rotatedRectCorners } from '../rectEditor/rotateMath';

export interface ICloneGhost {
  rect: IRect;
  rotation: number;
}

/**
 * Alt+拖拽克隆的轻量虚影（docs/03-render-and-interaction/selection-and-transform.md）：
 * 原件保持原地不动，只在 optionLayer 画「初始矩形 + 当前位移」的半透明轮廓。
 * 不写 Yjs、不改原件 root；松手由克隆内核一次性落库。
 */
export class SelectorClonePreview {
  readonly graphics = new Graphics();

  constructor(
    parent: { addChild(c: Graphics): void },
    private readonly getScale: () => number = () => 1,
  ) {
    this.graphics.eventMode = 'none';
    this.graphics.visible = false;
    parent.addChild(this.graphics);
  }

  get visible(): boolean {
    return this.graphics.visible;
  }

  show(entries: readonly ICloneGhost[], dx: number, dy: number): void {
    const scale = this.getScale() || 1;
    this.graphics.clear();
    this.graphics.visible = entries.length > 0;
    const stroke = { width: 1 / scale, color: SELECTION_COLOR, alpha: 0.35 };
    const fill = { color: SELECTION_COLOR, alpha: 0.06 };
    for (const { rect, rotation } of entries) {
      const moved = { ...rect, x: rect.x + dx, y: rect.y + dy };
      if (rotation === 0) {
        this.graphics
          .roundRect(moved.x, moved.y, moved.width, moved.height, SELECTION_RADIUS / scale)
          .fill(fill)
          .stroke(stroke);
      } else {
        const corners = rotatedRectCorners(moved, rotation);
        this.graphics
          .poly(corners.flatMap((p) => [p.x, p.y]))
          .fill(fill)
          .stroke(stroke);
      }
    }
    markRender();
  }

  hide(): void {
    if (!this.graphics.visible) return;
    this.graphics.visible = false;
    this.graphics.clear();
    markRender();
  }
}
