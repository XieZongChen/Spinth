import { describe, expect, it } from 'vitest';
import type { IRect } from '../../../common/geometry';
import { LineQuickAddService } from '../../../widgets/line/draw/lineQuickAddService';
import {
  BPMN_SEQ_FLOW_LINE_STYLE,
  BPMN_TASK_PAYLOAD,
  DEFAULT_ARROW_LINE_STYLE,
  ER_ONE_TO_MANY_LINE_STYLE,
  isBpmnQuickAddSource,
  resolveQuickAddSpec,
  type IQuickAddSource,
} from '../../../widgets/line/draw/quickAddProviders';
import { BPMN_TASK_DEFAULT_SIZE, isBpmnEndEvent } from '../../../tools/bpmn/bpmnOptions';
import { BRANCH_STAGGER_GAP } from '../../../widgets/line/handles/lineHandles';

/** 多态 Quick-Add 策略（docs/03-render-and-interaction/connectors-and-routing.md §6.2）：
 *  源控件 → 目标 payload / 尺寸 / 连线样式的单一真值表；plan 预览尺寸同源 */

describe('resolveQuickAddSpec：普通 SHAPE', () => {
  it('无显式样式：保持既有默认 #e8f0fb + 源尺寸 + 实心箭头', () => {
    const spec = resolveQuickAddSpec({ type: 'SHAPE', width: 140, height: 72 }, 'rect');
    expect(spec.payload).toEqual({
      type: 'SHAPE',
      shapeType: 'round-rect',
      color: '#e8f0fb',
      borderStyle: 'solid',
    });
    expect(spec.targetSize).toEqual({ width: 140, height: 72 });
    expect(spec.lineStyle).toEqual(DEFAULT_ARROW_LINE_STYLE);
  });

  it('白底黑框：完整继承显式样式（color/fill/borderColor/borderWidth/边框线型/字号/文字色）', () => {
    const spec = resolveQuickAddSpec(
      {
        type: 'SHAPE',
        shapeType: 'rect',
        color: '#ffffff',
        borderColor: '#000000',
        borderWidth: 2,
        borderStyle: 'dashed',
        fontSize: 16,
        textColor: '#111111',
        width: 160,
        height: 80,
      },
      'rect',
    );
    expect(spec.payload).toMatchObject({
      type: 'SHAPE',
      shapeType: 'rect',
      color: '#ffffff',
      borderColor: '#000000',
      borderWidth: 2,
      borderStyle: 'dashed',
      fontSize: 16,
      textColor: '#111111',
    });
    expect(spec.targetSize).toEqual({ width: 160, height: 80 });
  });

  it('圆角继承、特殊形状（菱形/椭圆/胶囊）回落 round-rect；无填充继承 fill:none', () => {
    expect(
      resolveQuickAddSpec({ type: 'SHAPE', shapeType: 'round-rect' }, 'rect').payload.shapeType,
    ).toBe('round-rect');
    for (const shapeType of ['diamond', 'ellipse', 'stadium']) {
      expect(resolveQuickAddSpec({ type: 'SHAPE', shapeType }, 'rect').payload.shapeType).toBe(
        'round-rect',
      );
    }
    expect(
      resolveQuickAddSpec({ type: 'SHAPE', shapeType: 'rect', fill: 'none' }, 'rect').payload.fill,
    ).toBe('none');
  });
});

describe('resolveQuickAddSpec：BPMN 图元', () => {
  it('事件/网关/任务都生成 BPMN 普通任务（140×72 白底深框圆角）+ 顺序流', () => {
    for (const src of [
      { type: 'SYMBOL', symbol: 'bpmn-start-event' },
      { type: 'SYMBOL', symbol: 'bpmn-gateway-exclusive' },
      { type: 'SHAPE', shapeType: 'round-rect', badge: 'bpmn-user' },
    ] as IQuickAddSource[]) {
      expect(isBpmnQuickAddSource(src)).toBe(true);
      const spec = resolveQuickAddSpec(src, 'rect');
      expect(spec.payload).toEqual(BPMN_TASK_PAYLOAD);
      expect(spec.targetSize).toEqual(BPMN_TASK_DEFAULT_SIZE);
      expect(spec.lineStyle).toEqual(BPMN_SEQ_FLOW_LINE_STYLE);
    }
  });

  it('结束事件：出边 Quick-Add 被资格探针拦截（仍可手动拉线）', () => {
    expect(isBpmnEndEvent('bpmn-end-event')).toBe(true);
    expect(isBpmnEndEvent('bpmn-start-event')).toBe(false);
    expect(isBpmnQuickAddSource({ type: 'SYMBOL', symbol: 'bpmn-end-event' })).toBe(true);
  });

  it('非 bpmn- 前缀符号不是 BPMN 图元', () => {
    expect(isBpmnQuickAddSource({ type: 'SYMBOL', symbol: 'net-server' })).toBe(false);
    expect(isBpmnQuickAddSource({ type: 'SHAPE', badge: undefined })).toBe(false);
    expect(isBpmnQuickAddSource(undefined)).toBe(false);
  });
});

describe('resolveQuickAddSpec：UML 类图 / ER 图', () => {
  it('class：同宽双空栏，继承边框', () => {
    const spec = resolveQuickAddSpec(
      {
        type: 'COMPARTMENT',
        variant: 'class',
        color: '#ffffff',
        borderColor: '#111111',
        borderWidth: 2,
        width: 240,
        height: 150,
      },
      'rect',
    );
    expect(spec.payload).toEqual({
      type: 'COMPARTMENT',
      variant: 'class',
      header: 'Class',
      sections: ['', ''],
      color: '#ffffff',
      borderColor: '#111111',
      borderWidth: 2,
    });
    expect(spec.targetSize).toEqual({ width: 240, height: 150 });
    expect(spec.lineStyle).toEqual(DEFAULT_ARROW_LINE_STYLE);
  });

  it('entity：table_name + PK 行，连线 1:N 鸦爪', () => {
    const spec = resolveQuickAddSpec(
      { type: 'COMPARTMENT', variant: 'entity', headerBg: '#eef2ff', width: 260, height: 140 },
      'rect',
    );
    expect(spec.payload).toMatchObject({
      type: 'COMPARTMENT',
      variant: 'entity',
      header: 'table_name',
      sections: ['PK id : bigint'],
      headerBg: '#eef2ff',
      color: '#ffffff',
      borderColor: '#94a3b8',
      borderWidth: 1.5,
    });
    expect(spec.lineStyle).toEqual(ER_ONE_TO_MANY_LINE_STYLE);
    expect(spec.targetSize).toEqual({ width: 260, height: 140 });
  });
});

describe('resolveQuickAddSpec：网络符号 / 便签 / 兜底', () => {
  it('SYMBOL 同种类同色，标签留空', () => {
    const spec = resolveQuickAddSpec(
      { type: 'SYMBOL', symbol: 'net-router', color: '#2563eb', width: 64, height: 64 },
      'rect',
    );
    expect(spec.payload).toEqual({
      type: 'SYMBOL',
      symbol: 'net-router',
      label: '',
      color: '#2563eb',
    });
    expect(spec.targetSize).toEqual({ width: 64, height: 64 });
  });

  it('STICKY 同尺寸同底色、空文本；无底色回落便签默认色', () => {
    const spec = resolveQuickAddSpec(
      { type: 'STICKY', color: '#fff3b0', width: 180, height: 180 },
      'rect',
    );
    expect(spec.payload).toEqual({ type: 'STICKY', color: '#fff3b0', text: '' });
    expect(resolveQuickAddSpec({ type: 'STICKY' }, 'rect').payload.color).toBe('#fff3b0');
  });

  it('未知类型/缺数据：回落默认 SHAPE（会话默认型 + #e8f0fb）', () => {
    const spec = resolveQuickAddSpec({ type: 'TEXT', width: 90, height: 30 }, 'round-rect');
    expect(spec.payload).toEqual({
      type: 'SHAPE',
      shapeType: 'round-rect',
      color: '#e8f0fb',
      borderStyle: 'solid',
    });
    expect(spec.targetSize).toEqual({ width: 90, height: 30 });
    const missing = resolveQuickAddSpec(undefined, 'rect');
    expect(missing.payload.shapeType).toBe('rect');
    expect(missing.targetSize).toEqual({ width: 140, height: 72 });
  });
});

describe('plan()：预览尺寸与 provider 同源', () => {
  const SB: IRect = { x: 100, y: 100, width: 120, height: 80 };

  function makeQuickAdd(src: Record<string, unknown> | undefined) {
    return new LineQuickAddService(
      {
        viewport: {
          vpScale$: { value: 1 },
          worldToClient: (p: { x: number; y: number }) => ({ ...p }),
        } as never,
        engine: {
          getModelById: (id: string) => (id === 'src' && src ? { toJSON: () => src } : undefined),
        } as never,
        vmEngine: { getVmsInRect: () => [], getAllVms: () => [] } as never,
        selector: { selected$: { value: ['src'] } } as never,
        history: {} as never,
      },
      { session: {} as never, getDefaultShapeType: () => 'rect' } as never,
    );
  }

  it('普通 SHAPE 源：落位矩形 = 源尺寸（旧决策树逐值不变）', () => {
    const qa = makeQuickAdd({ type: 'SHAPE', shapeType: 'rect', width: 120, height: 80 });
    const plan = qa.plan('src', SB, { x: 220, y: 140 }, 'right', null);
    if (plan.kind !== 'create') throw new Error('期望 create');
    expect(plan.rect).toEqual({ x: 330, y: 100, width: 120, height: 80 });
    expect(plan.spec.targetSize).toEqual({ width: 120, height: 80 });
    expect(plan.spec.payload.color).toBe('#e8f0fb');
  });

  it('BPMN 源：落位矩形取任务尺寸 140×72（与落库同源）', () => {
    const qa = makeQuickAdd({ type: 'SYMBOL', symbol: 'bpmn-start-event', width: 36, height: 36 });
    const plan = qa.plan('src', SB, { x: 220, y: 140 }, 'right', null);
    if (plan.kind !== 'create') throw new Error('期望 create');
    expect(plan.rect.width).toBe(BPMN_TASK_DEFAULT_SIZE.width);
    expect(plan.rect.height).toBe(BPMN_TASK_DEFAULT_SIZE.height);
    expect(plan.rect.x).toBe(220 + 110);
    expect(plan.rect.y + plan.rect.height / 2).toBeCloseTo(140, 5);
    expect(plan.spec.payload.shapeType).toBe('round-rect');
    expect(plan.spec.lineStyle).toEqual(BPMN_SEQ_FLOW_LINE_STYLE);
  });

  it('白底黑框源：落位与 payload 同时继承（幽灵 = 落库）', () => {
    const qa = makeQuickAdd({
      type: 'SHAPE',
      shapeType: 'rect',
      color: '#ffffff',
      borderColor: '#000000',
      width: 160,
      height: 80,
    });
    const plan = qa.plan('src', SB, { x: 220, y: 140 }, 'right', null);
    if (plan.kind !== 'create') throw new Error('期望 create');
    expect(plan.rect.width).toBe(160);
    expect(plan.spec.payload).toMatchObject({ color: '#ffffff', borderColor: '#000000' });
  });
});

describe('多分支交替错位：步距按目标尺寸（异尺寸源/目标）', () => {
  const GATEWAY = {
    id: 'src',
    type: 'SYMBOL',
    symbol: 'bpmn-gateway-exclusive',
    width: 56,
    height: 72,
  };
  const SB: IRect = { x: 100, y: 100, width: 56, height: 72 };
  const ANCHOR = { x: 128, y: 172 };

  function makeBranchQuickAdd(lines: Array<Record<string, unknown>>) {
    const models = new Map<string, Record<string, unknown>>();
    models.set('src', GATEWAY);
    for (const l of lines) models.set(String(l['id']), { type: 'LINE', ...l });
    return new LineQuickAddService(
      {
        viewport: {
          vpScale$: { value: 1 },
          worldToClient: (p: { x: number; y: number }) => ({ ...p }),
        } as never,
        engine: {
          getModelById: (id: string) => {
            const data = models.get(id);
            return data ? { toJSON: () => data } : undefined;
          },
        } as never,
        vmEngine: {
          getVmsInRect: () => [],
          getAllVms: () =>
            [...models.entries()]
              .filter(([, d]) => d['type'] === 'LINE')
              .map(([id]) => ({ id, type: 'LINE' })),
        } as never,
        selector: { selected$: { value: ['src'] } } as never,
        history: {} as never,
      },
      { session: {} as never, getDefaultShapeType: () => 'rect' } as never,
    );
  }

  it('56×72 网关向下连续两次分支（目标 140×72）：两卡水平间距 ≥ BRANCH_STAGGER_GAP', () => {
    const first = makeBranchQuickAdd([]).plan('src', SB, ANCHOR, 'bottom', null);
    const second = makeBranchQuickAdd([
      { id: 'L1', startNodeId: 'src', startJoin: 'bottom', endNodeId: 'other' },
    ]).plan('src', SB, ANCHOR, 'bottom', null);
    if (first.kind !== 'create' || second.kind !== 'create') throw new Error('期望 create');
    expect(first.rect).toMatchObject({
      width: BPMN_TASK_DEFAULT_SIZE.width,
      height: BPMN_TASK_DEFAULT_SIZE.height,
    });
    expect(second.rect).toMatchObject({
      width: BPMN_TASK_DEFAULT_SIZE.width,
      height: BPMN_TASK_DEFAULT_SIZE.height,
    });
    const gap = Math.abs(first.rect.x - second.rect.x) - first.rect.width;
    expect(gap).toBeGreaterThanOrEqual(BRANCH_STAGGER_GAP);
  });
});
