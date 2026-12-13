import type { Point, Rectangle } from 'pixi.js';
import { BaseWidgetVm } from '../../base/baseWidgetVm';
import type { IHostGeom, IRect } from '../../common/geometry';
import { rotatedRectBounds } from '../../common/geometry';
import {
  pointInRotatedRect,
  rotatedRectIntersectsRect,
} from '../../platform/rectEditor/rotateMath';
import type { IWidgetData } from '../../types';

/** 矩形控件几何基类：视觉矩形（预览感知）→ AABB/局部矩形/host 几何/命中单源 */
export abstract class RectWidgetVm<D extends IWidgetData & IRect> extends BaseWidgetVm<D> {
  /** 视觉局部矩形：以 root.position 为心、state 尺寸 × root.scale 的未旋转矩形 */
  protected visualRect(): IRect {
    const w = this.state.width * this.root.scale.x;
    const h = this.state.height * this.root.scale.y;
    return { x: this.root.x - w / 2, y: this.root.y - h / 2, width: w, height: h };
  }

  override getBounds(): IRect {
    return rotatedRectBounds(this.visualRect(), this.root.rotation);
  }

  /** 数据矩形（未旋转局部系——resize/级联展开/微移的输入语义） */
  override getLocalRect(): IRect {
    return { x: this.state.x, y: this.state.y, width: this.state.width, height: this.state.height };
  }

  /** 锚定链宿主几何：「放平矩形」= 视觉中心/视觉尺寸的轴对齐矩形 + θ */
  override getHostGeom(): IHostGeom {
    return { rect: this.visualRect(), rotation: this.root.rotation };
  }

  override hitTestPoint(p: Point): boolean {
    return pointInRotatedRect(p, this.visualRect(), this.root.rotation);
  }

  override hitTestRect(r: Rectangle): boolean {
    return rotatedRectIntersectsRect(this.getLocalRect(), this.getRotation(), {
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
    });
  }
}
