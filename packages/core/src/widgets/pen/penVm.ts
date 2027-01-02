import { Graphics, Point, Rectangle } from 'pixi.js';
import { BaseWidgetVm } from '../../base/baseWidgetVm';
import type { IConnectionPolicyTrait } from '../../traits/connectionPolicyTrait';
import { resolveThemeBorder } from '../../common/darkSurface';
import {
  mapPointsRect,
  rectsIntersect,
  sqDistToSegment,
  translatePoints,
  type IPoint,
  type IRect,
} from '../../common/geometry';
import type { PenData } from '../../types';
import type { PenModel } from './penModel';
import type { HoverGeometry } from '../../platform/hover/hoverVm';

function asPoints(v: unknown): Array<[number, number]> {
  return Array.isArray(v) ? (v as Array<[number, number]>) : [];
}

/**
 * 画笔视图层：中点二次贝塞尔平滑（既有设计同款，docs/04-widgets-and-diagrams/widget-system.md）：
 * ≥3 点时以相邻中点为端点、原采样点为控制点逐段 quadraticCurveTo 并补尾段 lineTo；
 * ≤2 点退化为折线。points 为世界坐标（控件自身不位移，root 恒在原点）。
 */
export class PenVm extends BaseWidgetVm<PenData & IRect> implements IConnectionPolicyTrait {
  isConnectionTarget(): boolean {
    return false;
  }

  canQuickAdd(): boolean {
    return false;
  }

  isRouteObstacle(): boolean {
    return false;
  }
  private readonly g = new Graphics();

  constructor() {
    super({
      id: '',
      type: 'PEN',
      zOrder: '',
      points: [],
      color: '#1f2937',
      strokeWidth: 4,
      // 几何占位（几何交由 rect YKeyValue；笔宽已改名 strokeWidth）
      width: 0,
      x: 0,
      y: 0,
      height: 0,
    } as unknown as PenData & IRect);
    this.root.eventMode = 'none';
    this.root.addChild(this.g);
  }

  override render(_prev: PenData & IRect, next: PenData & IRect): void {
    this.root.position.set(0, 0);
    this.root.scale.set(1);
    this.drawPts(next.points, next.strokeWidth, next.color);
  }

  /** 按给定世界坐标点集重绘（数据渲染与缩放预览共用一条绘制路径） */
  private drawPts(
    pts: Array<[number, number]> | undefined,
    width: number | undefined,
    color: string | undefined,
  ): void {
    const g = this.g;
    g.clear();
    const safe = Array.isArray(pts) ? pts : [];
    if (safe.length === 0) return;
    if (safe.length <= 2) {
      g.moveTo(safe[0]![0], safe[0]![1]);
      for (let i = 1; i < safe.length; i++) g.lineTo(safe[i]![0], safe[i]![1]);
    } else {
      // 中点平滑
      g.moveTo(safe[0]![0], safe[0]![1]);
      for (let i = 1; i < safe.length - 1; i++) {
        const cx = safe[i]![0];
        const cy = safe[i]![1];
        const mx = (safe[i]![0] + safe[i + 1]![0]) / 2;
        const my = (safe[i]![1] + safe[i + 1]![1]) / 2;
        g.quadraticCurveTo(cx, cy, mx, my);
      }
      const last = safe[safe.length - 1]!;
      g.lineTo(last[0], last[1]);
    }
    const strokeHex = resolveThemeBorder(color ?? '#1f2937');
    g.stroke({
      width: width ?? 4,
      color: parseInt(strokeHex.replace('#', ''), 16),
      cap: 'round',
      join: 'round',
    });
  }

  hitTestPoint(p: Point): boolean {
    // 视觉位置 = points + root 偏移（拖拽预览中 root 携带 delta），先把点转回 points 坐标系
    const lx = p.x - this.root.x;
    const ly = p.y - this.root.y;
    const pts = asPoints(this.state.points);
    if (pts.length < 2) return false;
    const tol = (this.state.strokeWidth + 4) / (Math.abs(this.root.worldTransform.a) || 1); // 1.8② 屏幕恒定
    for (let i = 0; i + 1 < pts.length; i++) {
      if (
        sqDistToSegment(
          { x: lx, y: ly },
          { x: pts[i]![0], y: pts[i]![1] },
          { x: pts[i + 1]![0], y: pts[i + 1]![1] },
        ) <=
        tol * tol
      ) {
        return true;
      }
    }
    return false;
  }

  /** 线无包围盒语义：points bbox + root 拖拽偏移（getBounds 反映当前视觉位置，docs/03-render-and-interaction/selection-and-transform.md 规则 4） */
  override getBounds(): IRect {
    const pts = asPoints(this.state.points);
    if (pts.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    return {
      x: minX + this.root.x,
      y: minY + this.root.y,
      width: Math.max(...xs) - minX,
      height: Math.max(...ys) - minY,
    };
  }

  /** 未选中画笔的 Hover 贴合世界坐标采样点列（含拖拽预览 root 偏移）。 */
  getHoverGeometry(_world?: IPoint): HoverGeometry | null {
    const points = asPoints(this.state.points).map(([x, y]) => ({
      x: x + this.root.x,
      y: y + this.root.y,
    }));
    return points.length >= 2 ? { kind: 'path', points } : null;
  }

  /** points 世界坐标型：root 钉原点，平移量即 root 偏移（禁止用 init.x——那是 points bbox 原点） */
  override applyDragPreview(_initBounds: IRect, dx: number, dy: number): void {
    this.root.position.set(dx, dy);
  }

  override commitDrag(_initBounds: IRect, dx: number, dy: number): void {
    this._commitPoints(translatePoints(asPoints(this.state.points), dx, dy));
  }

  /** 缩放视觉：points 重映射重绘（不用 root.scale——会拉伸笔宽） */
  override applyResizePreview(startRect: IRect, nextRect: IRect): void {
    this.drawPts(
      mapPointsRect(asPoints(this.state.points), startRect, nextRect),
      this.state.strokeWidth,
      this.state.color,
    );
  }

  override commitResize(startRect: IRect, nextRect: IRect): void {
    this._commitPoints(mapPointsRect(asPoints(this.state.points), startRect, nextRect));
  }

  private _commitPoints(points: Array<[number, number]>): void {
    // 整笔变换（低频全量替换；保持 Y.Array 形态，docs/03-render-and-interaction/performance.md）
    (this.model as PenModel | null)?.setPoints(points);
  }

  /** 框选：points bbox 与矩形相交（按 root 原点 + localBounds 会偏移 bbox） */
  override hitTestRect(r: Rectangle): boolean {
    return rectsIntersect(this.getBounds(), { x: r.x, y: r.y, width: r.width, height: r.height });
  }
}
