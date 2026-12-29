/** 连线拾取、快捷加号与路由避障策略 Trait（Shape / Symbol / Frame / Lifeline / Activation / Line / Pen 实现） */
export interface IConnectionPolicyTrait {
  isConnectionTarget(): boolean;
  canQuickAdd(): boolean;
  isRouteObstacle(): boolean;
}

export function isConnectionPolicy(vm: object | null | undefined): vm is IConnectionPolicyTrait {
  if (!vm) return false;
  const p = vm as Partial<IConnectionPolicyTrait>;
  return (
    typeof p.isConnectionTarget === 'function' &&
    typeof p.canQuickAdd === 'function' &&
    typeof p.isRouteObstacle === 'function'
  );
}

/** 是否允许作为连线锚定目标（缺省 true） */
export function isConnectionTarget(vm: object | null | undefined): boolean {
  if (!vm) return false;
  const p = vm as Partial<IConnectionPolicyTrait>;
  return typeof p.isConnectionTarget === 'function' ? p.isConnectionTarget() : true;
}

/** 是否展示四向连线快捷加号（缺省 true） */
export function canQuickAddTarget(vm: object | null | undefined): boolean {
  if (!vm) return false;
  const p = vm as Partial<IConnectionPolicyTrait>;
  return typeof p.canQuickAdd === 'function' ? p.canQuickAdd() : true;
}

/** 是否作为第三方避障与 pinned 穿模的实体屏障（缺省 true） */
export function isRouteObstacle(vm: object | null | undefined): boolean {
  if (!vm) return false;
  const p = vm as Partial<IConnectionPolicyTrait>;
  return typeof p.isRouteObstacle === 'function' ? p.isRouteObstacle() : true;
}
