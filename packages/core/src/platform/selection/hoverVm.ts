import { Graphics, type Container } from 'pixi.js';
import type { IPoint, IRect } from '../../common/geometry';
import { markRender } from '../../common/render';
import { SELECTION_COLOR, SELECTION_RADIUS } from '../../common/selectionStyle';
import { rotatePointAround, rotatedRectCorners } from '../rectEditor/rotateMath';

/** 悬停轮廓几何（docs/03-render-and-interaction/selection-and-transform.md）：
 *  rect = 未旋转局部矩形 + 当前旋转角；poly = 闭合多边形；ellipse = 图元自身圆；
 *  path = 连线/画笔的开放路径。radius 为世界 px。 */
export type HoverGeometry =
  | { kind: 'rect'; rect: IRect; rotation: number; radius?: number }
  | { kind: 'poly'; points: readonly IPoint[] }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number; rotation?: number }
  | { kind: 'path'; points: readonly IPoint[] };

/** 悬停轮廓视觉：1.5px 屏幕恒定、78% 透明强调蓝、零内部填充（不污染调色） */
const HOVER_LINE_ALPHA = 0.78;
const HOVER_LINE_WIDTH = 1.5;
const HOVER_PATH_WIDTH = 2.5;
const HOVER_PATH_ALPHA = 0.45;
const ELLIPSE_SAMPLES = 32;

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
    const stroke = {
      width: HOVER_LINE_WIDTH / scale,
      color: SELECTION_COLOR,
      alpha: HOVER_LINE_ALPHA,
    };
    if (geometry.kind === 'poly') {
      this.graphics.poly(flatPoints(geometry.points)).stroke(stroke);
    } else if (geometry.kind === 'ellipse') {
      const rotation = geometry.rotation ?? 0;
      if (rotation === 0) {
        this.graphics.ellipse(geometry.cx, geometry.cy, geometry.rx, geometry.ry).stroke(stroke);
      } else {
        const center = { x: geometry.cx, y: geometry.cy };
        const points: IPoint[] = [];
        for (let i = 0; i < ELLIPSE_SAMPLES; i++) {
          const a = (i / ELLIPSE_SAMPLES) * Math.PI * 2;
          points.push(
            rotatePointAround(
              { x: center.x + Math.cos(a) * geometry.rx, y: center.y + Math.sin(a) * geometry.ry },
              center,
              rotation,
            ),
          );
        }
        this.graphics.poly(flatPoints(points)).stroke(stroke);
      }
    } else if (geometry.kind === 'path') {
      const pts = geometry.points;
      if (pts.length >= 2) {
        this.graphics.moveTo(pts[0]!.x, pts[0]!.y);
        for (let i = 1; i < pts.length; i++) this.graphics.lineTo(pts[i]!.x, pts[i]!.y);
        this.graphics.stroke({
          width: HOVER_PATH_WIDTH / scale,
          color: SELECTION_COLOR,
          alpha: HOVER_PATH_ALPHA,
          cap: 'round',
          join: 'round',
        });
      }
    } else if (geometry.rotation === 0) {
      const r = geometry.rect;
      const radius = Math.min(
        geometry.radius ?? SELECTION_RADIUS / scale,
        r.width / 2,
        r.height / 2,
      );
      this.graphics.roundRect(r.x, r.y, r.width, r.height, radius).stroke(stroke);
    } else {
      const corners = rotatedRectCorners(geometry.rect, geometry.rotation);
      this.graphics.poly(corners.flatMap((p) => [p.x, p.y])).stroke(stroke);
    }
    markRender();
  }
}

function geometryKey(geometry: HoverGeometry): string {
  if (geometry.kind === 'poly' || geometry.kind === 'path') {
    return `${geometry.kind}:${JSON.stringify(geometry.points)}`;
  }
  if (geometry.kind === 'ellipse') {
    return `ellipse:${geometry.cx},${geometry.cy},${geometry.rx},${geometry.ry},${geometry.rotation ?? 0}`;
  }
  const { x, y, width, height } = geometry.rect;
  return `rect:${x},${y},${width},${height},${geometry.rotation},${geometry.radius ?? 'default'}`;
}

function flatPoints(points: readonly IPoint[]): number[] {
  const out: number[] = [];
  for (const p of points) out.push(p.x, p.y);
  return out;
}
