import type { LineArrow } from '../../types';

/**
 * BPMN 智能流型（docs/04-widgets-and-diagrams/bpmn.md §2.4）：拉线落定 / 端点重锚定时按
 * 「同池 / 跨池」自动选用顺序流或消息流，与 `bpmnValidate` 规则 1/2 同口径。
 * 纯函数：普通容器图零干扰（资格矩阵见 resolveSmartBpmnFlowPatch）。
 */

export interface ISmartFlowStyle {
  dashed: boolean;
  startArrow: LineArrow;
  endArrow: LineArrow;
}

/** 顺序流：实线 + 实心三角 */
export const BPMN_SEQ_FLOW_STYLE: ISmartFlowStyle = {
  dashed: false,
  startArrow: 'none',
  endArrow: 'solid',
};
/** 消息流：虚线 + 空心圆起点 + 空心三角终点 */
export const BPMN_MSG_FLOW_STYLE: ISmartFlowStyle = {
  dashed: true,
  startArrow: 'hollow-circle',
  endArrow: 'hollow-triangle',
};

/** 容器泳道名（模型快照 → 泳道列表；非容器/孤儿 undefined） */
export function laneNamesOf(
  engine: { getModelById(id: string): { toJSON(): unknown } | undefined },
  id: string,
): readonly string[] | undefined {
  const data = engine.getModelById(id)?.toJSON();
  if (!data || typeof data !== 'object') return undefined;
  const lanes = (data as { lanes?: unknown }).lanes;
  return Array.isArray(lanes) ? (lanes as string[]) : undefined;
}

/** 端点快照（模型 JSON 的窄面） */
export interface ISmartFlowNode {
  parentId?: string;
  symbol?: string;
  badge?: string;
  type?: string;
}

export function isBpmnWidgetJson(w: ISmartFlowNode | null | undefined): boolean {
  if (!w) return false;
  const kind = w.type === 'SYMBOL' ? w.symbol : w.type === 'SHAPE' ? w.badge : undefined;
  return typeof kind === 'string' && kind.startsWith('bpmn-');
}

export interface IResolveSmartBpmnFlowArgs {
  start: ISmartFlowNode | null | undefined;
  end: ISmartFlowNode | null | undefined;
  /** 'seq-flow' | 'msg-flow' | 'assoc-flow' | null（null = 非 bpmn 拉线工具） */
  flowKind: string | null;
  /** 容器泳道名列表（存活 FRAME 且 ≥2 道 = BPMN 池；非容器/孤儿返回 undefined） */
  lanesOf(id: string): readonly string[] | undefined;
  /** 端点拖拽场景的现行样式（消息流同池纠正用） */
  current?: { dashed?: boolean; endArrow?: string };
}

/**
 * 命中返回样式补丁（只含 dashed/startArrow/endArrow 三键），不命中 null（零写）：
 * 1. 注释关联（assoc-flow）永不被改；
 * 2. 资格 = bpmn 流工具 ∨ 任一端是显式 BPMN 图元 ∨ 两端分属两个不同的多泳道池；
 * 3. 跨池（两端 parentId 不同）→ 消息流；
 * 4. 同池（parentId 相同）且「选了 msg-flow」或「端点拖拽且当前是消息流外观」→ 顺序流。
 */
export function resolveSmartBpmnFlowPatch(args: IResolveSmartBpmnFlowArgs): ISmartFlowStyle | null {
  const { start, end, flowKind, lanesOf, current } = args;
  if (flowKind === 'assoc-flow') return null;
  if (!start || !end) return null;
  const laneCount = (id: string | undefined): number => {
    if (!id) return 0;
    const lanes = lanesOf(id);
    return lanes ? lanes.length : 0;
  };
  const bothPools =
    Boolean(start.parentId && end.parentId && start.parentId !== end.parentId) &&
    laneCount(start.parentId) >= 2 &&
    laneCount(end.parentId) >= 2;
  // 端点拖拽的「消息流外观」仅在多泳道池内算 BPMN 资格（普通容器里的虚线空心线不误伤）
  const msgLikeCurrent =
    flowKind === null && current?.dashed === true && current.endArrow === 'hollow-triangle';
  const inBpmnPool = laneCount(start.parentId) >= 2 || laneCount(end.parentId) >= 2;
  const eligible =
    flowKind === 'seq-flow' ||
    flowKind === 'msg-flow' ||
    isBpmnWidgetJson(start) ||
    isBpmnWidgetJson(end) ||
    bothPools ||
    (msgLikeCurrent && inBpmnPool);
  if (!eligible) return null;
  const crossPool = Boolean(start.parentId && end.parentId && start.parentId !== end.parentId);
  if (crossPool) return BPMN_MSG_FLOW_STYLE;
  const samePool = Boolean(start.parentId && start.parentId === end.parentId);
  const msgLike = flowKind === 'msg-flow' || msgLikeCurrent;
  if (samePool && msgLike) return BPMN_SEQ_FLOW_STYLE;
  return null;
}
