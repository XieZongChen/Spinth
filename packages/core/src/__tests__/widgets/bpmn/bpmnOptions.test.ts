import { describe, expect, it } from 'vitest';
import {
  BPMN_ACTIVITY_POOL_KINDS,
  BPMN_ACTIVITY_POOL_OPTIONS,
  BPMN_DRAW_POLICIES,
  BPMN_EVENT_GATEWAY_KINDS,
  BPMN_EVENT_GATEWAY_OPTIONS,
  BPMN_FLOW_KINDS,
  BPMN_FLOW_OPTIONS,
  BPMN_KINDS,
  BPMN_POOL_LANES_PRESET,
  BPMN_POOL_PRESET,
  BPMN_POOL_PRESETS,
  BPMN_SYMBOL_PRESETS,
  BPMN_TASK_BADGES,
  BPMN_TASK_DEFAULT_SIZE,
  BPMN_TASK_MIN_SIZE,
  BPMN_VALIDATE_OPTIONS,
  isBpmnActivityPoolKind,
  isBpmnCreateKind,
  isBpmnEventGatewayKind,
  isBpmnFlowKind,
  isBpmnKind,
  isBpmnPoolKind,
  isBpmnTaskKind,
} from '../../../widgets/bpmn/bpmnOptions';

/** BPMN 工具菜单/预设单源（docs/04-widgets-and-diagrams/bpmn.md） */

describe('BPMN 选项三组与视觉标识', () => {
  it('15 种 kind：事件/网关 6 + 任务/池 6 + 流 3', () => {
    expect(BPMN_EVENT_GATEWAY_KINDS).toHaveLength(6);
    expect(BPMN_ACTIVITY_POOL_KINDS).toHaveLength(6);
    expect(BPMN_FLOW_KINDS).toHaveLength(3);
    expect(BPMN_KINDS).toHaveLength(15);
    expect([...BPMN_EVENT_GATEWAY_OPTIONS.map((o) => o.id)]).toEqual([...BPMN_EVENT_GATEWAY_KINDS]);
    expect([...BPMN_ACTIVITY_POOL_OPTIONS.map((o) => o.id)]).toEqual([...BPMN_ACTIVITY_POOL_KINDS]);
    expect([...BPMN_FLOW_OPTIONS.map((o) => o.id)]).toEqual([...BPMN_FLOW_KINDS]);
  });

  it('三组 15 项 + 校验动作共 16 个 icon 全互异', () => {
    const all = [
      ...BPMN_EVENT_GATEWAY_OPTIONS,
      ...BPMN_ACTIVITY_POOL_OPTIONS,
      ...BPMN_FLOW_OPTIONS,
      ...BPMN_VALIDATE_OPTIONS,
    ];
    expect(all).toHaveLength(16);
    const icons = all.map((o) => o.icon);
    expect(icons.every((i) => typeof i === 'string' && i.length > 0)).toBe(true);
    expect(new Set(icons).size).toBe(16);
    // 事件/网关复用 symbol-bpmn-*，任务/池自绘 bpmn-*，流 arrow-* 不重合
    expect(BPMN_EVENT_GATEWAY_OPTIONS.every((o) => o.icon?.startsWith('symbol-bpmn-'))).toBe(true);
    expect(BPMN_ACTIVITY_POOL_OPTIONS.every((o) => o.icon?.startsWith('bpmn-'))).toBe(true);
    expect(BPMN_FLOW_OPTIONS.every((o) => o.icon?.startsWith('arrow-'))).toBe(true);
  });

  it('任务与池预设：默认尺寸/最小尺寸/角标/池双列头', () => {
    expect(BPMN_TASK_DEFAULT_SIZE).toEqual({ width: 140, height: 72 });
    expect(BPMN_TASK_MIN_SIZE).toEqual({ width: 80, height: 48 });
    expect(BPMN_TASK_BADGES).toEqual({
      'user-task': 'bpmn-user',
      'service-task': 'bpmn-service',
      subprocess: 'bpmn-subprocess',
    });
    expect(BPMN_POOL_PRESET()).toEqual({
      title: '池',
      headerSide: 'left',
      fill: 'solid',
      color: '#ffffff',
      borderColor: '#64748b',
    });
    expect(BPMN_POOL_LANES_PRESET().lanes).toEqual(['泳道 1', '泳道 2']);
    expect(BPMN_POOL_PRESETS.pool).toBe(BPMN_POOL_PRESET);
    expect(BPMN_POOL_PRESETS['pool-lanes']).toBe(BPMN_POOL_LANES_PRESET);
  });

  it('事件/网关符号与默认色', () => {
    expect(BPMN_SYMBOL_PRESETS['start-event']).toEqual({
      symbol: 'bpmn-start-event',
      color: '#16a34a',
    });
    expect(BPMN_SYMBOL_PRESETS['end-event'].color).toBe('#dc2626');
    expect(BPMN_SYMBOL_PRESETS['gw-inclusive'].symbol).toBe('bpmn-gateway-inclusive');
  });
});

describe('BPMN 流预设', () => {
  it('三种流均 presetOnly + ELBOWED，箭头/虚线准确', () => {
    expect(BPMN_DRAW_POLICIES['seq-flow']).toMatchObject({
      presetOnly: true,
      horizontal: false,
      requireAxisTargets: false,
      freeEnds: false,
      selfMessage: false,
      style: { lineType: 'ELBOWED', startArrow: 'none', endArrow: 'solid', dashed: false },
    });
    expect(BPMN_DRAW_POLICIES['msg-flow'].style).toMatchObject({
      lineType: 'ELBOWED',
      startArrow: 'hollow-circle',
      endArrow: 'hollow-triangle',
      dashed: true,
    });
    expect(BPMN_DRAW_POLICIES['assoc-flow'].style).toMatchObject({
      lineType: 'ELBOWED',
      startArrow: 'none',
      endArrow: 'arrow',
      dashed: true,
    });
  });
});

describe('BPMN 类型守卫', () => {
  it('五种分类与 create 守卫', () => {
    expect(isBpmnKind('user-task')).toBe(true);
    expect(isBpmnKind('diamond')).toBe(false);
    expect(isBpmnEventGatewayKind('gw-parallel')).toBe(true);
    expect(isBpmnEventGatewayKind('task')).toBe(false);
    expect(isBpmnTaskKind('subprocess')).toBe(true);
    expect(isBpmnTaskKind('pool')).toBe(false);
    expect(isBpmnPoolKind('pool-lanes')).toBe(true);
    expect(isBpmnPoolKind('pool')).toBe(true);
    expect(isBpmnActivityPoolKind('task')).toBe(true);
    expect(isBpmnActivityPoolKind('msg-flow')).toBe(false);
    expect(isBpmnFlowKind('assoc-flow')).toBe(true);
    expect(isBpmnFlowKind('pool')).toBe(false);
    expect(isBpmnCreateKind('start-event')).toBe(true);
    expect(isBpmnCreateKind('pool')).toBe(false);
  });
});
