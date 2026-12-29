import { Container, Graphics, type Rectangle } from 'pixi.js';
import { RectWidgetTrait } from '../../traits/rectWidgetTrait';
import type { IResizeShapedTrait } from '../../traits/resizeShapedTrait';
import { rectsIntersect, type IPoint, type IRect } from '../../common/geometry';
import type { CompartmentData, ResizeDir } from '../../types';
import {
  constrainCompartmentResize,
  hitCompartmentPart,
  layoutCompartment,
  type ICompartmentLayout,
} from './compartmentLayout';
import {
  drawCompartmentFrame,
  renderCompartmentText,
  type CompartmentEditingPart,
} from './compartmentPaint';
import { textThemeVersion } from '../../common/theme';
import type { HoverGeometry } from '../../platform/hover/hoverVm';

/**
 * COMPARTMENT 视图层（docs/04-widgets-and-diagrams/uml-class-and-er.md）：外框/头区/分割线/ER 徽标走 Graphics，
 * 标题/栏文本走独立 Container 的 Pixi Text（无富文本，逐栏 plain 编辑）。
 * 拖拽走 root 预览；内容/主题/编辑态变化全量重绘（单件规模小，无快速路径）。
 */
export class CompartmentVm
  extends RectWidgetTrait<CompartmentData & IRect>
  implements IResizeShapedTrait
{
  private readonly g = new Graphics();
  private readonly textLayer = new Container();
  private editingPart: CompartmentEditingPart = null;
  /** 渲染时的主题版本：render 目前无快速路径；显式记账可保证未来加入缓存也不会吞主题切换 */
  private renderedThemeVer = -1;

  constructor() {
    super({
      id: '',
      type: 'COMPARTMENT',
      zOrder: '',
      variant: 'class',
      header: 'Class',
      sections: ['', ''],
      color: '#ffffff',
      borderColor: '#1f2937',
      borderWidth: 1.5,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
    this.root.eventMode = 'none';
    this.root.addChild(this.g, this.textLayer);
  }

  /** 编辑态：隐藏该栏全部画布文字/徽标（DOM textarea 独占） */
  setEditingPart(part: CompartmentEditingPart): void {
    if (this.editingPart === part) return;
    this.editingPart = part;
    this.refresh();
  }

  override render(_prev: CompartmentData & IRect, next: CompartmentData & IRect): void {
    const themeVer = textThemeVersion();
    const themeChanged = this.renderedThemeVer !== themeVer;
    if (themeChanged) this.renderedThemeVer = themeVer;
    this.applyRootTransform(next.x, next.y, next.width, next.height, 0);
    this.root.scale.set(1);
    const layout = layoutCompartment(next, next.width, next.height);
    drawCompartmentFrame(this.g, next, layout, this.editingPart, next.height);
    renderCompartmentText(this.textLayer, next, layout, this.editingPart, next.height);
  }

  get layoutDebug(): ICompartmentLayout {
    return layoutCompartment(this.state, this.state.width, this.state.height);
  }

  partAt(local: { x: number; y: number }): 'header' | { section: number } | null {
    return hitCompartmentPart(local, this.layoutDebug);
  }

  override hitTestRect(r: Rectangle): boolean {
    return rectsIntersect(this.getBounds(), { x: r.x, y: r.y, width: r.width, height: r.height });
  }

  /** 与 compartmentPaint 的 roundRect 圆角一致，整张卡片为一个悬浮轮廓。 */
  getHoverGeometry(_world?: IPoint): HoverGeometry {
    return { kind: 'rect', rect: this.getLocalRect(), rotation: 0, radius: 8 };
  }

  resizeAxis(): null {
    return null;
  }

  constrainResize(start: IRect, next: IRect, dir: ResizeDir): IRect {
    return constrainCompartmentResize(start, next, dir);
  }

  override commitResize(start: IRect, next: IRect): void {
    super.commitResize(start, next);
    if (Math.abs(next.height - start.height) > 0.5) {
      this.model?.update({ autoHeight: false } as never);
    }
  }
}
