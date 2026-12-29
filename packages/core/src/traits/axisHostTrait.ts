import type { IHostGeom } from '../common/geometry';
import type { IAxisAnchor } from '../types';

/** 轴锚定宿主 Trait（LifelineVm 实现）：返回世界坐标下的竖直轴段 */
export interface IAxisHostTrait {
  getAxisAnchor(geom?: IHostGeom): IAxisAnchor | null;
}

export function isAxisHost(vm: object | null | undefined): vm is IAxisHostTrait {
  if (!vm) return false;
  return typeof (vm as Partial<IAxisHostTrait>).getAxisAnchor === 'function';
}

export function getAxisAnchor(vm: object | null | undefined, geom?: IHostGeom): IAxisAnchor | null {
  return isAxisHost(vm) ? vm.getAxisAnchor(geom) : null;
}
