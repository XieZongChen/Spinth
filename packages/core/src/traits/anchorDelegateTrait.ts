/** 锚定重路由委托 Trait（ActivationVm 实现）：移动/缩放后委托宿主重路由关联连线 */
export interface IAnchorDelegateTrait {
  anchorFollowHosts(): string[];
}

export function isAnchorDelegate(vm: object | null | undefined): vm is IAnchorDelegateTrait {
  if (!vm) return false;
  return typeof (vm as Partial<IAnchorDelegateTrait>).anchorFollowHosts === 'function';
}

/** 移动/数据变更后需重路由的宿主列表：实现委托者直接用其返回值（未绑定激活条返回 []），其余回退 [vm.id] */
export function resolveAnchorFollowHosts(vm: { readonly id: string }): string[] {
  return isAnchorDelegate(vm) ? vm.anchorFollowHosts() : [vm.id];
}

/** 仅返回委托给外部的宿主列表（非委托者返回 []） */
export function delegatedAnchorHostsOf(vm: object | null | undefined): string[] {
  return isAnchorDelegate(vm) ? vm.anchorFollowHosts() : [];
}
