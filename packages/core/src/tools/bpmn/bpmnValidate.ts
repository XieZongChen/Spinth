/**
 * BPMN 可选语义校验（docs/04-widgets-and-diagrams/bpmn.md）：纯函数、零写操作、零副作用。
 * 输入为扁平快照（服务层从 model.toJSON 投影），池判定只认存活 FRAME。
 */

export type BpmnRuleId =
  | 'sequence-flow-cross-pool'
  | 'message-flow-same-pool'
  | 'missing-start-or-end'
  | 'gateway-branch-count';

export interface IBpmnWidgetSnapshot {
  id: string;
  type: string;
  parentId?: string;
  shapeType?: string;
  badge?: string;
  symbol?: string;
  dashed?: boolean;
  startArrow?: string;
  endArrow?: string;
  startNodeId?: string | null;
  endNodeId?: string | null;
}

export interface IBpmnValidationIssue {
  rule: BpmnRuleId;
  message: string;
  widgetIds: string[];
}

export interface IBpmnValidationPayload {
  issues: IBpmnValidationIssue[];
  checkedAt: number;
}

const MESSAGES: Record<BpmnRuleId, string> = {
  'sequence-flow-cross-pool': '跨池连线应使用消息流（虚线）',
  'message-flow-same-pool': '同池连线应使用顺序流（实线）',
  'missing-start-or-end': '流程缺少开始或结束事件',
  'gateway-branch-count': '网关应有至少两条分支或汇聚连线',
};

const isStartEvent = (w: IBpmnWidgetSnapshot): boolean => w.symbol === 'bpmn-start-event';
const isEndEvent = (w: IBpmnWidgetSnapshot): boolean => w.symbol === 'bpmn-end-event';
const isIntermediateEvent = (w: IBpmnWidgetSnapshot): boolean =>
  w.symbol === 'bpmn-intermediate-event';
const isGateway = (w: IBpmnWidgetSnapshot): boolean =>
  w.type === 'SYMBOL' && typeof w.symbol === 'string' && w.symbol.startsWith('bpmn-gateway-');
const isTask = (w: IBpmnWidgetSnapshot): boolean =>
  w.type === 'SHAPE' && typeof w.badge === 'string' && w.badge.startsWith('bpmn-');

/** 4 条规则按固定顺序输出；空画布 / 普通流程图零告警 */
export function validateBpmnDiagram(
  widgets: readonly IBpmnWidgetSnapshot[],
): IBpmnValidationIssue[] {
  const byId = new Map(widgets.map((w) => [w.id, w] as const));
  const frameIds = new Set(widgets.filter((w) => w.type === 'FRAME').map((w) => w.id));
  const lines = widgets.filter((w) => w.type === 'LINE');
  const poolOf = (w: IBpmnWidgetSnapshot): string | undefined =>
    w.parentId && frameIds.has(w.parentId) ? w.parentId : undefined;
  const endsOf = (line: IBpmnWidgetSnapshot) => {
    const start = line.startNodeId ? byId.get(line.startNodeId) : undefined;
    const end = line.endNodeId ? byId.get(line.endNodeId) : undefined;
    return start && end ? { start, end } : null;
  };
  const issues: IBpmnValidationIssue[] = [];

  // 1) 顺序流跨池：两端都在池内且不是同一池
  for (const line of lines) {
    if (line.dashed || line.endArrow !== 'solid') continue;
    const ends = endsOf(line);
    if (!ends) continue;
    const startPool = poolOf(ends.start);
    const endPool = poolOf(ends.end);
    if (startPool && endPool && startPool !== endPool) {
      issues.push({
        rule: 'sequence-flow-cross-pool',
        message: MESSAGES['sequence-flow-cross-pool'],
        widgetIds: [line.id],
      });
    }
  }

  // 2) 消息流同池：两端 parentId 相同且非空
  for (const line of lines) {
    if (!line.dashed || line.startArrow !== 'hollow-circle') continue;
    const ends = endsOf(line);
    if (!ends) continue;
    const startPool = poolOf(ends.start);
    const endPool = poolOf(ends.end);
    if (startPool && endPool && startPool === endPool) {
      issues.push({
        rule: 'message-flow-same-pool',
        message: MESSAGES['message-flow-same-pool'],
        widgetIds: [line.id],
      });
    }
  }

  // 3) 画布存在任意明确 BPMN 元素但缺开始或结束事件（事件本身也算流程）
  const hasBpmnElement =
    widgets.some(isTask) ||
    widgets.some(isGateway) ||
    widgets.some(isStartEvent) ||
    widgets.some(isEndEvent) ||
    widgets.some(isIntermediateEvent);
  if (hasBpmnElement) {
    const hasStart = widgets.some(isStartEvent);
    const hasEnd = widgets.some(isEndEvent);
    if (!hasStart || !hasEnd) {
      issues.push({
        rule: 'missing-start-or-end',
        message: MESSAGES['missing-start-or-end'],
        widgetIds: [],
      });
    }
  }

  // 4) 网关入边/出边均不足两条
  for (const gateway of widgets) {
    if (!isGateway(gateway)) continue;
    let incoming = 0;
    let outgoing = 0;
    for (const line of lines) {
      if (line.endNodeId === gateway.id) incoming++;
      if (line.startNodeId === gateway.id) outgoing++;
    }
    if (incoming <= 1 && outgoing <= 1) {
      issues.push({
        rule: 'gateway-branch-count',
        message: MESSAGES['gateway-branch-count'],
        widgetIds: [gateway.id],
      });
    }
  }

  return issues;
}
