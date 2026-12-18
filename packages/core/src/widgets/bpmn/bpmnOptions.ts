import type { FrameData, IActionBarOption, ShapeBadge } from '../../types';
import type { SymbolKind } from '../symbol/symbolGlyphs.generated';
import type { ILineDrawPolicy } from '../line/anchor/lineAxisAnchor';
import { BPMN_MSG_FLOW_STYLE, BPMN_SEQ_FLOW_STYLE } from './smartFlow';

/** BPMN 2.0 核心子集（docs/04-widgets-and-diagrams/bpmn.md）：工具坞菜单、创建预设、拉线策略单源。
 *  BpmnService 只按本表转发，不硬编码具体图形。 */

export const BPMN_EVENT_GATEWAY_KINDS = [
  'start-event',
  'intermediate-event',
  'end-event',
  'gw-exclusive',
  'gw-parallel',
  'gw-inclusive',
] as const;
export type BpmnEventGatewayKind = (typeof BPMN_EVENT_GATEWAY_KINDS)[number];

export const BPMN_TASK_KINDS = ['task', 'user-task', 'service-task', 'subprocess'] as const;
export type BpmnTaskKind = (typeof BPMN_TASK_KINDS)[number];

export const BPMN_POOL_KINDS = ['pool', 'pool-lanes'] as const;
export type BpmnPoolKind = (typeof BPMN_POOL_KINDS)[number];

export const BPMN_ACTIVITY_POOL_KINDS = [...BPMN_TASK_KINDS, ...BPMN_POOL_KINDS] as const;
export type BpmnActivityPoolKind = (typeof BPMN_ACTIVITY_POOL_KINDS)[number];

export const BPMN_FLOW_KINDS = ['seq-flow', 'msg-flow', 'assoc-flow'] as const;
export type BpmnFlowKind = (typeof BPMN_FLOW_KINDS)[number];

export const BPMN_KINDS = [
  ...BPMN_EVENT_GATEWAY_KINDS,
  ...BPMN_ACTIVITY_POOL_KINDS,
  ...BPMN_FLOW_KINDS,
] as const;
export type BpmnKind = (typeof BPMN_KINDS)[number];
export const BPMN_DEFAULT_KIND: BpmnKind = 'start-event';

export const BPMN_EVENT_GATEWAY_OPTIONS: IActionBarOption[] = [
  { id: 'start-event', label: '开始事件', icon: 'symbol-bpmn-start-event' },
  { id: 'intermediate-event', label: '中间事件', icon: 'symbol-bpmn-intermediate-event' },
  { id: 'end-event', label: '结束事件', icon: 'symbol-bpmn-end-event' },
  { id: 'gw-exclusive', label: '排他网关', icon: 'symbol-bpmn-gateway-exclusive' },
  { id: 'gw-parallel', label: '并行网关', icon: 'symbol-bpmn-gateway-parallel' },
  { id: 'gw-inclusive', label: '包容网关', icon: 'symbol-bpmn-gateway-inclusive' },
];

export const BPMN_ACTIVITY_POOL_OPTIONS: IActionBarOption[] = [
  { id: 'task', label: '任务', icon: 'bpmn-task' },
  { id: 'user-task', label: '人工任务', icon: 'bpmn-user-task' },
  { id: 'service-task', label: '服务任务', icon: 'bpmn-service-task' },
  { id: 'subprocess', label: '折叠子流程', icon: 'bpmn-subprocess' },
  { id: 'pool', label: '单泳道池', icon: 'bpmn-pool' },
  { id: 'pool-lanes', label: '双泳道池', icon: 'bpmn-pool-lanes' },
];

export const BPMN_FLOW_OPTIONS: IActionBarOption[] = [
  { id: 'seq-flow', label: '顺序流', icon: 'arrow-solid' },
  { id: 'msg-flow', label: '消息流', icon: 'arrow-dashed-hollow-triangle' },
  { id: 'assoc-flow', label: '关联', icon: 'arrow-dashed-open' },
];

export const BPMN_VALIDATE_OPTIONS: IActionBarOption[] = [
  { id: 'validate', label: '校验流程', icon: 'bpmn-check' },
];

/** 事件/网关符号与默认着色（createSymbol 的 preset） */
export const BPMN_SYMBOL_PRESETS: Readonly<
  Record<BpmnEventGatewayKind, { symbol: SymbolKind; color: string }>
> = {
  'start-event': { symbol: 'bpmn-start-event', color: '#16a34a' },
  'intermediate-event': { symbol: 'bpmn-intermediate-event', color: '#d97706' },
  'end-event': { symbol: 'bpmn-end-event', color: '#dc2626' },
  'gw-exclusive': { symbol: 'bpmn-gateway-exclusive', color: '#b45309' },
  'gw-parallel': { symbol: 'bpmn-gateway-parallel', color: '#b45309' },
  'gw-inclusive': { symbol: 'bpmn-gateway-inclusive', color: '#b45309' },
};

export const BPMN_TASK_BADGES: Readonly<Partial<Record<BpmnTaskKind, ShapeBadge>>> = {
  'user-task': 'bpmn-user',
  'service-task': 'bpmn-service',
  subprocess: 'bpmn-subprocess',
};

/** 不出出边 Quick-Add 连接点的图元（docs/03-render-and-interaction/connectors-and-routing.md）：
 *  结束事件没有后续活动——仍允许手动拉关联/消息虚线 */
export function isBpmnEndEvent(symbol: string | undefined): boolean {
  return symbol === 'bpmn-end-event';
}

export const BPMN_TASK_DEFAULT_SIZE = { width: 140, height: 72 } as const;
export const BPMN_TASK_MIN_SIZE = { width: 80, height: 48 } as const;
export const BPMN_POOL_DEFAULT_SIZE = { width: 560, height: 220 } as const;
export const BPMN_POOL_LANES_DEFAULT_SIZE = { width: 600, height: 320 } as const;

export const BPMN_POOL_PRESET = Object.assign(
  (): Partial<FrameData> => ({
    title: '池',
    headerSide: 'left',
    fill: 'solid',
    color: '#ffffff',
    borderColor: '#64748b',
  }),
  { defaultCreateSize: BPMN_POOL_DEFAULT_SIZE },
);

export const BPMN_POOL_LANES_PRESET = Object.assign(
  (): Partial<FrameData> => ({
    ...BPMN_POOL_PRESET(),
    lanes: ['泳道 1', '泳道 2'],
  }),
  { defaultCreateSize: BPMN_POOL_LANES_DEFAULT_SIZE },
);

/** 池预设按函数引用归属（BpmnService 只清自己写入的那一个） */
export const BPMN_POOL_PRESETS: Readonly<Record<BpmnPoolKind, () => Partial<FrameData>>> = {
  pool: BPMN_POOL_PRESET,
  'pool-lanes': BPMN_POOL_LANES_PRESET,
};

const FLOW_POLICY_BASE = {
  horizontal: false,
  requireAxisTargets: false,
  freeEnds: false,
  selfMessage: false,
  presetOnly: true,
} as const;

/** 三种流均走普通落定（presetOnly），只套样式；ELBOWED 预设 */
export const BPMN_DRAW_POLICIES: Readonly<Record<BpmnFlowKind, ILineDrawPolicy>> = {
  'seq-flow': {
    ...FLOW_POLICY_BASE,
    flowKind: 'seq-flow',
    style: { lineType: 'ELBOWED', ...BPMN_SEQ_FLOW_STYLE },
  },
  'msg-flow': {
    ...FLOW_POLICY_BASE,
    flowKind: 'msg-flow',
    style: { lineType: 'ELBOWED', ...BPMN_MSG_FLOW_STYLE },
  },
  'assoc-flow': {
    ...FLOW_POLICY_BASE,
    flowKind: 'assoc-flow',
    style: { lineType: 'ELBOWED', startArrow: 'none', endArrow: 'arrow', dashed: true },
  },
};

export function isBpmnKind(id: string): id is BpmnKind {
  return (BPMN_KINDS as readonly string[]).includes(id);
}
export function isBpmnEventGatewayKind(id: string): id is BpmnEventGatewayKind {
  return (BPMN_EVENT_GATEWAY_KINDS as readonly string[]).includes(id);
}
export function isBpmnTaskKind(id: string): id is BpmnTaskKind {
  return (BPMN_TASK_KINDS as readonly string[]).includes(id);
}
export function isBpmnPoolKind(id: string): id is BpmnPoolKind {
  return (BPMN_POOL_KINDS as readonly string[]).includes(id);
}
export function isBpmnActivityPoolKind(id: string): id is BpmnActivityPoolKind {
  return (BPMN_ACTIVITY_POOL_KINDS as readonly string[]).includes(id);
}
export function isBpmnFlowKind(id: string): id is BpmnFlowKind {
  return (BPMN_FLOW_KINDS as readonly string[]).includes(id);
}
export function isBpmnCreateKind(id: string): id is BpmnEventGatewayKind | BpmnTaskKind {
  return isBpmnEventGatewayKind(id) || isBpmnTaskKind(id);
}
