import type { IRect } from '../common/geometry';
import type { ResizeDir } from '../types';

/** 缩放整形与单轴约束 Trait（CompartmentVm / LifelineVm / ActivationVm 实现） */
export interface IResizeShapedTrait {
  constrainResize(start: IRect, next: IRect, dir: ResizeDir): IRect;
  resizeAxis(): 'v' | null;
}

export function isResizeShaped(vm: object | null | undefined): vm is IResizeShapedTrait {
  if (!vm) return false;
  const p = vm as Partial<IResizeShapedTrait>;
  return typeof p.constrainResize === 'function' && typeof p.resizeAxis === 'function';
}

/** 仅允许单轴缩放的控件返回 'v'，其余返回 null */
export function getResizeAxis(vm: object | null | undefined): 'v' | null {
  if (!vm) return null;
  const p = vm as Partial<IResizeShapedTrait>;
  return typeof p.resizeAxis === 'function' ? p.resizeAxis() : null;
}

/** 返回绑定好 this 的缩放整形回调，无整形需求返回 undefined */
export function getResizeConstraint(
  vm: object | null | undefined,
): ((start: IRect, next: IRect, dir: ResizeDir) => IRect) | undefined {
  if (!vm) return undefined;
  const p = vm as Partial<IResizeShapedTrait>;
  return typeof p.constrainResize === 'function' ? p.constrainResize.bind(vm) : undefined;
}
