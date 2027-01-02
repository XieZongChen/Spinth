import { getWidgetStaticTraits } from '../types';

/** 连接线运行时特征 Trait（LineVm 实现） */
export interface IConnectorTrait {
  isAnchored(): boolean;
  isAxisMessage(): boolean;
}

export function isConnectorVm(vm: object | null | undefined): vm is IConnectorTrait {
  if (!vm) return false;
  const p = vm as Partial<IConnectorTrait>;
  return typeof p.isAnchored === 'function' && typeof p.isAxisMessage === 'function';
}

export function isConnectorType(type: string): boolean {
  return getWidgetStaticTraits(type)?.connector === true;
}

/** 判定 VM 是否为连接线：纯 Trait 守卫（LineVm 实现 IConnectorTrait） */
export function isConnector(vm: object | null | undefined): boolean {
  return isConnectorVm(vm);
}

/** 两端均锚在生命线轴上的直线消息（支持沿轴平移） */
export function isAxisMessage(vm: object | null | undefined): boolean {
  if (!vm) return false;
  const p = vm as Partial<IConnectorTrait>;
  return typeof p.isAxisMessage === 'function' && p.isAxisMessage();
}

/** 判定数据记录是否为已锚定的连接线（编组排除、对齐过滤与容器收纳共用单源） */
export function isAnchoredConnectorData(
  data:
    | {
        type?: string;
        startNodeId?: string | null;
        endNodeId?: string | null;
      }
    | null
    | undefined,
): boolean {
  if (!data || typeof data.type !== 'string' || !isConnectorType(data.type)) return false;
  return Boolean(data.startNodeId) || Boolean(data.endNodeId);
}
