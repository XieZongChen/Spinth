import type { IPoint, IRect } from '../common/geometry';

/** 自定义选中/悬停轮廓 Trait（LifelineVm 实现）：返回世界坐标闭合多边形 */
export interface ISelectionOutlineTrait {
  getSelectionOutline(rect?: IRect): IPoint[] | null;
}

export function isSelectionOutline(vm: object | null | undefined): vm is ISelectionOutlineTrait {
  if (!vm) return false;
  return typeof (vm as Partial<ISelectionOutlineTrait>).getSelectionOutline === 'function';
}

export function getSelectionOutline(vm: object | null | undefined, rect?: IRect): IPoint[] | null {
  return isSelectionOutline(vm) ? vm.getSelectionOutline(rect) : null;
}
