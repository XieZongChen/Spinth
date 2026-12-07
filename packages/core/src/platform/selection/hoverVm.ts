import { Graphics, type Container } from 'pixi.js';
import type { IPoint, IRect } from '../../common/geometry';
import { markRender } from '../../common/render';
import { SELECTION_COLOR, SELECTION_RADIUS } from '../../common/selectionStyle';
import { rotatedRectCorners } from '../rectEditor/rotateMath';

/** 悬停轮廓几何（docs/03-render-and-interaction/selection-and-transform.md）：
 *  rect = 未旋转局部矩形 + 当前旋转角；poly = 选中轮廓探针给出的世界多边形 */
export type HoverGeometry =
  { kind: 'rect'; rect: IRect; rotation: number } | { kind: 'poly'; points: readonly IPoint[] };

/** 悬停轮廓视觉：1px 屏幕恒定、65% 透明强调蓝、零内部填充（不污染调色） */
const HOVER_LINE_ALPHA = 0.65;

/**
 * 未选中图元的悬停轮廓（docs/03-render-and-interaction/selection-and-transform.md）：
 * 挂 optionLayer 最低层（SelectionVm 之下），eventMode none 不参与命中。
 * 绘制键 = 几何 + vpScale——同 id 同几何的重复 move 不重绘、不触发 markRender。
 */
export class HoverVm {
  readonly graphics = new Graphics();
  private key: string | null = null;

  constructor(
    parent: Container,
    private readonly getScale: () => number = () => 1,
  ) {
    this.graphics.eventMode = 'none';
    this.graphics.visible = false;
    parent.addChildAt(this.graphics, 0);
  }

  get visible(): boolean {
    return this.graphics.visible;
  }

  show(geometry: HoverGeometry): void {
    const scale = this.getScale() || 1;
    const key = `${geometryKey(geometry)}|${scale}`;
    if (this.key === key) return;
    this.key = key;
    this.graphics.visible = true;
    this.draw(geometry, scale);
  }

  hide(): void {
    if (!this.graphics.visible) return;
    this.graphics.visible = false;
    this.key = null;
    markRender();
  }

  destroy(): void {
    this.graphics.parent?.removeChild(this.graphics);
    this.graphics.destroy();
  }

  private draw(geometry: HoverGeometry, scale: number): void {
    this.graphics.clear();
    const stroke = { width: 1 / scale, color: SELECTION_COLOR, alpha: HOVER_LINE_ALPHA };
    if (geometry.kind === 'poly') {
      this.graphics.poly(flatPoints(geometry.points)).stroke(stroke);
    } else if (geometry.rotation === 0) {
      const r = geometry.rect;
      this.graphics.roundRect(r.x, r.y, r.width, r.height, SELECTION_RADIUS / scale).stroke(stroke);
    } else {
      const corners = rotatedRectCorners(geometry.rect, geometry.rotation);
      this.graphics.poly(corners.flatMap((p) => [p.x, p.y])).stroke(stroke);
    }
    markRender();
  }
}

function geometryKey(geometry: HoverGeometry): string {
  if (geometry.kind === 'poly') return `poly:${JSON.stringify(geometry.points)}`;
  const { x, y, width, height } = geometry.rect;
  return `rect:${x},${y},${width},${height},${geometry.rotation}`;
}

function flatPoints(points: readonly IPoint[]): number[] {
  const out: number[] = [];
  for (const p of points) out.push(p.x, p.y);
  return out;
}
