import { describe, expect, it } from 'vitest';
import { validateBpmnDiagram, type IBpmnWidgetSnapshot } from '../../../widgets/bpmn/bpmnValidate';

/** BPMN 四条语义规则（docs/04-widgets-and-diagrams/bpmn.md）：纯快照输入，空画布/普通流程图零误报 */

type Snap = IBpmnWidgetSnapshot;
const frame = (id: string): Snap => ({ id, type: 'FRAME' });
const task = (id: string, parentId?: string, badge = 'bpmn-user'): Snap => ({
  id,
  type: 'SHAPE',
  badge,
  ...(parentId ? { parentId } : {}),
});
const sym = (id: string, symbol: string, parentId?: string): Snap => ({
  id,
  type: 'SYMBOL',
  symbol,
  ...(parentId ? { parentId } : {}),
});
const line = (
  id: string,
  start: string | null,
  end: string | null,
  extra: Partial<Snap> = {},
): Snap => ({ id, type: 'LINE', startNodeId: start, endNodeId: end, ...extra });
const startEnd = (): Snap[] => [sym('start', 'bpmn-start-event'), sym('end', 'bpmn-end-event')];
const rules = (widgets: Snap[]) => validateBpmnDiagram(widgets).map((i) => i.rule);

describe('sequence-flow-cross-pool', () => {
  it('两端在不同池的顺序流 → 精确检出线 id', () => {
    const widgets = [
      frame('p1'),
      frame('p2'),
      task('a', 'p1'),
      task('b', 'p2'),
      ...startEnd(),
      line('l1', 'a', 'b', { dashed: false, endArrow: 'solid' }),
    ];
    const issues = validateBpmnDiagram(widgets);
    expect(issues).toContainEqual({
      rule: 'sequence-flow-cross-pool',
      message: '跨池连线应使用消息流（虚线）',
      widgetIds: ['l1'],
    });
  });

  it('同池 / 一端不在池 / 非 solid 顺序流不报', () => {
    const base = [frame('p1'), frame('p2'), task('a', 'p1'), task('b', 'p2'), ...startEnd()];
    expect(rules([...base, line('l1', 'a', 'b', { endArrow: 'arrow' })])).not.toContain(
      'sequence-flow-cross-pool',
    );
    expect(
      rules([
        frame('p1'),
        task('a', 'p1'),
        task('b'),
        ...startEnd(),
        line('l1', 'a', 'b', { endArrow: 'solid' }),
      ]),
    ).not.toContain('sequence-flow-cross-pool');
    expect(
      rules([
        frame('p1'),
        task('a', 'p1'),
        task('b', 'p1'),
        ...startEnd(),
        line('l1', 'a', 'b', { endArrow: 'solid' }),
      ]),
    ).not.toContain('sequence-flow-cross-pool');
  });

  it('父指向不存在的 FRAME 不算池', () => {
    expect(
      rules([
        frame('p1'),
        task('a', 'p1'),
        task('b', 'missing-frame'),
        ...startEnd(),
        line('l1', 'a', 'b', { endArrow: 'solid' }),
      ]),
    ).not.toContain('sequence-flow-cross-pool');
  });
});

describe('message-flow-same-pool', () => {
  const base = (p1: string, p2: string): Snap[] => [
    frame('p1'),
    frame('p2'),
    task('a', p1),
    task('b', p2),
    ...startEnd(),
  ];

  it('同池消息流 → 检出；不同池不报', () => {
    const same = [
      ...base('p1', 'p1'),
      line('l1', 'a', 'b', { dashed: true, startArrow: 'hollow-circle' }),
    ];
    expect(validateBpmnDiagram(same)).toContainEqual({
      rule: 'message-flow-same-pool',
      message: '同池连线应使用顺序流（实线）',
      widgetIds: ['l1'],
    });
    const diff = [
      ...base('p1', 'p2'),
      line('l2', 'a', 'b', { dashed: true, startArrow: 'hollow-circle' }),
    ];
    expect(rules(diff)).not.toContain('message-flow-same-pool');
  });

  it('parentId 为空 / 非消息流不报', () => {
    expect(
      rules([
        frame('p1'),
        task('a', 'p1'),
        task('b'),
        ...startEnd(),
        line('l1', 'a', 'b', { dashed: true, startArrow: 'hollow-circle' }),
      ]),
    ).not.toContain('message-flow-same-pool');
    expect(
      rules([
        frame('p1'),
        task('a', 'p1'),
        task('b', 'p1'),
        ...startEnd(),
        line('l1', 'a', 'b', { dashed: true, startArrow: 'arrow' }),
      ]),
    ).not.toContain('message-flow-same-pool');
  });
});

describe('missing-start-or-end', () => {
  it('有 BPMN 任务/网关但缺开始或结束 → 空 widgetIds 提示', () => {
    const onlyTask = validateBpmnDiagram([task('t1')]);
    expect(onlyTask).toContainEqual({
      rule: 'missing-start-or-end',
      message: '流程缺少开始或结束事件',
      widgetIds: [],
    });
    expect(rules([task('t1'), sym('s', 'bpmn-start-event')])).toContain('missing-start-or-end');
    expect(
      rules([task('t1'), sym('s', 'bpmn-start-event'), sym('e', 'bpmn-end-event')]),
    ).not.toContain('missing-start-or-end');
  });

  it('开始/中间事件 + 普通无 badge 任务但无结束 → 检出', () => {
    expect(rules([sym('s', 'bpmn-start-event'), { id: 'plain', type: 'SHAPE' }])).toContain(
      'missing-start-or-end',
    );
    expect(
      rules([
        sym('s', 'bpmn-start-event'),
        sym('i', 'bpmn-intermediate-event'),
        { id: 'plain', type: 'SHAPE' },
      ]),
    ).toContain('missing-start-or-end');
  });

  it('仅开始/结束事件（无任务/网关）不报；普通流程图不报', () => {
    expect(rules(startEnd())).not.toContain('missing-start-or-end');
    expect(rules([frame('f1'), { id: 'plain', type: 'SHAPE' }])).not.toContain(
      'missing-start-or-end',
    );
  });
});

describe('gateway-branch-count', () => {
  const gateway = (): Snap => sym('g1', 'bpmn-gateway-exclusive');

  it('入 ≤1 且出 ≤1 → 检出网关 id；两条出边不报', () => {
    const one = validateBpmnDiagram([
      ...startEnd(),
      gateway(),
      line('in', null, 'g1'),
      line('out', 'g1', null),
    ]);
    expect(one).toContainEqual({
      rule: 'gateway-branch-count',
      message: '网关应有至少两条分支或汇聚连线',
      widgetIds: ['g1'],
    });
    expect(
      rules([
        ...startEnd(),
        gateway(),
        line('in', null, 'g1'),
        line('out1', 'g1', null),
        line('out2', 'g1', null),
      ]),
    ).not.toContain('gateway-branch-count');
  });

  it('两条入边也不报；无连线的网关仍报', () => {
    expect(
      rules([
        ...startEnd(),
        gateway(),
        line('in1', null, 'g1'),
        line('in2', null, 'g1'),
        line('out', 'g1', null),
      ]),
    ).not.toContain('gateway-branch-count');
    expect(rules([...startEnd(), gateway()])).toContain('gateway-branch-count');
  });
});

describe('空画布 / 普通流程图', () => {
  it('空数组零告警', () => {
    expect(validateBpmnDiagram([])).toEqual([]);
  });

  it('普通流程图形状 + 普通连线零告警', () => {
    const widgets: Snap[] = [
      { id: 's1', type: 'SHAPE' },
      { id: 's2', type: 'SHAPE' },
      line('l1', 's1', 's2', { endArrow: 'arrow' }),
    ];
    expect(validateBpmnDiagram(widgets)).toEqual([]);
  });
});
