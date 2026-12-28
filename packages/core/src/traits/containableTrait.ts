import { WIDGET_REGISTRY, type IWidgetStaticTraits } from '../types';

/** 安全读取注册表静态特征（防御未知类型与原型链键） */
function traitsOf(type: string): IWidgetStaticTraits | null {
  if (!Object.prototype.hasOwnProperty.call(WIDGET_REGISTRY, type)) return null;
  return WIDGET_REGISTRY[type as keyof typeof WIDGET_REGISTRY].traits;
}

/** 是否容器类型（仅 FRAME） */
export function isContainerType(type: string): boolean {
  return traitsOf(type)?.container === true;
}

/** 是否可作为容器子元素：静态允许且非锚定态连线（自由连线仍可出现在 childIds / 移出容器） */
export function canBeFrameChild(data: {
  type: string;
  startNodeId?: string | null;
  endNodeId?: string | null;
}): boolean {
  if (traitsOf(data.type)?.containable !== true) return false;
  return !(Boolean(data.startNodeId) || Boolean(data.endNodeId));
}

/** 是否参与拖拽/微移落点归属重判（SHAPE/TEXT/STICKY/IMAGE/SYMBOL/COMPARTMENT/PEN） */
export function canReconcileContainment(type: string): boolean {
  return traitsOf(type)?.reconcileContainment === true;
}

/** 是否参与创建/粘贴落点自动归属（排除 points 型占位矩形） */
export function canAutoAdoptByLanding(type: string): boolean {
  const t = traitsOf(type);
  return t !== null && t.reconcileContainment && t.geometryKind === 'rect';
}
