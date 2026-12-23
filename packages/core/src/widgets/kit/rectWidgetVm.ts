import type { Point, Rectangle } from 'pixi.js';
import { BaseWidgetVm } from '../../base/baseWidgetVm';
import type { IHostGeom, IRect } from '../../common/geometry';
import { rotatedRectBounds } from '../../common/geometry';
import {
  pointInRotatedRect,
  rotatedRectIntersectsRect,
} from '../../platform/rectEditor/rotateMath';
import type { IWidgetData } from '../../types';

export interface ITypoFields {
  text?: string;
  fontSize?: number;
  textColor?: string;
  align?: string;
  lineHeight?: number;
  fontFamily?: string;
}

/** 共享富文本排版键比对（ShapeVm / StickyVm 同口径） */
export function sameTypoFields(prev: ITypoFields, next: ITypoFields): boolean {
  return (
    (prev.text || '') === (next.text || '') &&
    prev.fontSize === next.fontSize &&
    prev.textColor === next.textColor &&
    prev.align === next.align &&
    prev.lineHeight === next.lineHeight &&
    prev.fontFamily === next.fontFamily
  );
}

export interface ILayeredRenderOptions {
  /** 编辑期：仅按 !sameBg 重绘底板并早退，跳过画布文字重建（DOM 编辑器独占视觉） */
  editing: boolean;
  /** 底板样式/几何/主题键是否未变（已含 bgRendered && themeVer 一致性） */
  sameBg: boolean;
  /** 纯平移快速路径是否满足（文字键未变且文字节点齐备） */
  fastPath: boolean;
  /** 旋转角（默认 0） */
  rotation?: number;
  /** 重绘底板（仅 !sameBg 时调用；调用方同步置 bgRendered/renderedThemeVer） */
  drawBg: () => void;
  /** 重建文字/标签节点（仅非编辑且非快速路径时调用） */
  rebuildText: () => void;
  /** 快速路径命中后可选标脏（如 textRender?.markDirty()） */
  onFastPath?: () => void;
}

/** 矩形控件几何基类：视觉矩形（预览感知）→ AABB/局部矩形/host 几何/命中单源 */
export abstract class RectWidgetVm<D extends IWidgetData & IRect> extends BaseWidgetVm<D> {
  /**
   * 双层渲染守卫模板（底板 Graphics + 文本/标签）：
   * ① 编辑期按 !sameBg 重绘底板后早退；② 纯平移快速路径只挪 root（不碰 scale）；
   * ③ 常规路径按需重绘底板 + 重建文字 + 复位 root.scale(1)。
   */
  protected renderLayered(next: IRect, opts: ILayeredRenderOptions): void {
    const rot = opts.rotation ?? 0;
    if (opts.editing) {
      if (!opts.sameBg) {
        opts.drawBg();
        this.root.scale.set(1);
      }
      this.applyRootTransform(next.x, next.y, next.width, next.height, rot);
      return;
    }
    if (opts.sameBg && opts.fastPath) {
      this.applyRootTransform(next.x, next.y, next.width, next.height, rot);
      opts.onFastPath?.();
      return;
    }
    if (!opts.sameBg) opts.drawBg();
    opts.rebuildText();
    this.applyRootTransform(next.x, next.y, next.width, next.height, rot);
    // 拖拽/缩放反馈用过 root.scale，全量渲染归位时重置（快速路径不碰 scale）
    this.root.scale.set(1);
  }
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
