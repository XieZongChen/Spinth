import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { IActionBarHost } from '../../board/api/boardHost';
import { buildActionBarSchema } from '../../board/api/boardActionBar';
import { WIDGET_RUNTIME } from '../../board/assembly/widgetRuntime';
import { WIDGET_REGISTRY } from '../../types';

/**
 * ActionBar schema 分支锁（docs/01-architecture/overview.md）：逐分支快照——
 * slot 顺序/禁用规则/默认值回退都是 E2E toolbar 之外的
 * 单测护栏。桩只覆盖用到的字段（显式 cast 声明不完整性）。
 */
function makeHost(opts: {
  selected: string[];
  vm?: { id: string; type: string } | null;
  /** 额外 VM（轴查询等跨件判定用：id → vm） */
  vms?: Record<string, { id: string; type: string; getAxisAnchor?: () => unknown }>;
  data?: Record<string, unknown>;
  groupState?: { id: 'group' | 'ungroup'; disabled: boolean };
  mindNodeFocused?: boolean;
  focusedLineColor?: string;
  /** 折叠 toggle 消费面（docs/04-widgets-and-diagrams/tree-diagrams.md） */
  focusedState?: { hasChildren: boolean; collapsed: boolean };
  focusedOrientation?: 'horizontal' | 'vertical';
}) {
  const vm = opts.vm ?? null;
  return {
    selector: { selected$: new BehaviorSubject<string[]>(opts.selected) },
    vmEngine: {
      getVmById: (id: string) => opts.vms?.[id] ?? (vm && id === vm.id ? vm : undefined),
    },
    engine: {
      getModelById: (id: string) =>
        vm && id === vm.id ? { toJSON: () => opts.data ?? {} } : undefined,
    },
    group: {
      getGroupActionState: () => opts.groupState ?? { id: 'group' as const, disabled: true },
    },
    styleBrush: { hasStyleBrush: false },
    treeService: {
      isNodeFocused: () => opts.mindNodeFocused ?? false,
      getFocusedLineColor: () => opts.focusedLineColor ?? null,
      // 折叠 toggle 消费面（docs/04-widgets-and-diagrams/tree-diagrams.md）：hasChildren 缺省 false = 不出项
      getFocusedState: () => opts.focusedState ?? { hasChildren: false, collapsed: false },
      getFocusedOrientation: () => opts.focusedOrientation ?? 'horizontal',
    },
  } as unknown as IActionBarHost;
}

describe('buildActionBarSchema 早退', () => {
  it('无选中 → null', () => {
    expect(buildActionBarSchema(makeHost({ selected: [] }), () => 0)).toBeNull();
  });

  it('单选但 vm 缺失（vmEngine 查无此件）→ null', () => {
    expect(buildActionBarSchema(makeHost({ selected: ['w1'] }), () => 0)).toBeNull();
  });
});

describe('buildActionBarSchema 多选分支', () => {
  it('2 参与者：6 对齐键可点、2 分布键禁用、group 键态来自 getGroupActionState', () => {
    const cb = vi.fn(() => 2);
    const schema = buildActionBarSchema(
      makeHost({
        selected: ['a', 'b'],
        groupState: { id: 'ungroup', disabled: false },
      }),
      cb,
    );
    expect(schema?.type).toBe('*');
    const items = schema?.items ?? [];
    expect(items.map((i) => i.id)).toEqual(['alignDistribute', 'ungroup', 'toggleLock']);
    const align = items[0]!;
    expect(align.disabled).toBe(false);
    expect(align.options?.slice(0, 6).every((o) => !o.disabled)).toBe(true);
    expect(align.options?.slice(6, 8).every((o) => o.disabled)).toBe(true);
    expect(items[1]).toMatchObject({ id: 'ungroup', label: '解组', disabled: false });
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('3 参与者：分布键可点；未设 groupState 时回落禁用编组键', () => {
    const schema = buildActionBarSchema(makeHost({ selected: ['a', 'b', 'c'] }), () => 3);
    const items = schema?.items ?? [];
    expect(items[0]?.options?.slice(6, 8).every((o) => !o.disabled)).toBe(true);
    expect(items[1]).toMatchObject({ id: 'group', disabled: true });
  });

  it('参与数回调只在多选分支调用（单选不计算参与集）', () => {
    const cb = vi.fn(() => 99);
    buildActionBarSchema(makeHost({ selected: ['w1'], vm: { id: 'w1', type: 'IMAGE' } }), cb);
    expect(cb).not.toHaveBeenCalled();
  });
});

describe('buildActionBarSchema 单选分支', () => {
  it('SHAPE：shapeType 取当前值；缺省回落 rect；排版项 value 带默认', () => {
    const s1 = buildActionBarSchema(
      makeHost({
        selected: ['w1'],
        vm: { id: 'w1', type: 'SHAPE' },
        data: { shapeType: 'ellipse' },
      }),
      () => 0,
    );
    expect(s1?.type).toBe('SHAPE');
    expect(s1?.items.map((i) => i.id)).toEqual([
      'shapeType',
      'color',
      'borderStyle',
      'borderColor',
      'borderWidth',
      'fontSize',
      'fontFamily',
      'textColor',
      'lineHeight',
      'align',
      'copyStyle',
      'toggleLock',
    ]);
    expect(s1?.items[0]?.value).toBe('ellipse');
    const s2 = buildActionBarSchema(
      makeHost({ selected: ['w1'], vm: { id: 'w1', type: 'SHAPE' }, data: {} }),
      () => 0,
    );
    expect(s2?.items[0]?.value).toBe('rect');
    const byId = Object.fromEntries((s2?.items ?? []).map((i) => [i.id, i]));
    expect(byId.fontSize?.value).toBe('14');
    expect(byId.lineHeight?.value).toBe('1.5');
    expect(byId.align?.value).toBe('center');
    expect(byId.fontFamily?.value).toBe('sans');
    expect(byId.fontFamily?.options?.map((o) => o.id)).toEqual(['sans', 'mono', 'hand']);
    expect(byId.color?.allowCustomColor).toBe(true);
    expect(byId.borderColor?.allowCustomColor).toBe(true);
    expect(byId.textColor?.allowCustomColor).toBe(true);
  });

  it('SHAPE：流程图样式批三项（docs/04-widgets-and-diagrams/flowchart.md）——无填充选项/边框色板/宽度档位/缺省值', () => {
    const s = buildActionBarSchema(
      makeHost({
        selected: ['w1'],
        vm: { id: 'w1', type: 'SHAPE' },
        data: { borderColor: '#000000', borderWidth: 2, fill: 'none' },
      }),
      () => 0,
    );
    const byId = Object.fromEntries((s?.items ?? []).map((i) => [i.id, i]));
    // 填充 popover 末位挂「无填充」（color:'none' 分流写 fill，styleCommands）
    const colorOpts = byId.color?.options ?? [];
    expect(colorOpts[colorOpts.length - 1]).toMatchObject({ id: 'none', label: '无填充' });
    expect(byId.borderColor?.value).toBe('#000000');
    expect((byId.borderColor?.options ?? []).map((o) => o.id)).toEqual([
      '#1f2937',
      '#000000',
      '#ffffff',
      '#64748b',
      '#2563eb',
      '#dc2626',
      '#059669',
      '#d97706',
    ]);
    expect(byId.borderWidth?.value).toBe('2');
    expect((byId.borderWidth?.options ?? []).map((o) => o.id)).toEqual(['1', '1.5', '2', '4']);
    // 无填充态：填充 value 如实 = 'none'（触发钮显示「无填充」图标——data.color
    // 保留旧值只是渲染不读，UI 不得说谎）
    expect(byId.color?.value).toBe('none');
    // 缺省：边框色空串（未写过 = 派生色）+ 触发钮派生色点、边框宽回落 1.5
    const s2 = buildActionBarSchema(
      makeHost({ selected: ['w1'], vm: { id: 'w1', type: 'SHAPE' }, data: {} }),
      () => 0,
    );
    const byId2 = Object.fromEntries((s2?.items ?? []).map((i) => [i.id, i]));
    expect(byId2.borderColor?.value).toBe('');
    // 派生色点 = derivedBorderHexForFill(默认填充 #e8f0fb) = #93c5fd（shapeStyle 同源）
    expect(byId2.borderColor?.displaySwatch).toBe('#93c5fd');
    expect(byId2.borderWidth?.value).toBe('1.5');
    // 显式 borderColor 时 value 命中选项、无需兜底色点
    const s3 = buildActionBarSchema(
      makeHost({
        selected: ['w1'],
        vm: { id: 'w1', type: 'SHAPE' },
        data: { color: '#ffffff', borderColor: '#000000' },
      }),
      () => 0,
    );
    const byId3 = Object.fromEntries((s3?.items ?? []).map((i) => [i.id, i]));
    expect(byId3.borderColor?.value).toBe('#000000');
    expect(byId3.borderColor?.displaySwatch).toBeUndefined();
    expect(byId3.color?.value).toBe('#ffffff');
    // 文字色触发钮兜底（shapeType 判别 SHAPE）：fill 三态全收——无填充随主题
    // （light #333333）、深填充自适应白（shapeVm 单源）；TEXT/STICKY 无 shapeType
    // 不注入（STICKY 的便签底色不被误当填充）
    expect(byId.textColor?.displaySwatch).toBeUndefined(); // 顶层 fill:'none' shape
    expect(byId2.textColor?.displaySwatch).toBeUndefined(); // 缺省 color（非 string）
    const s4 = buildActionBarSchema(
      makeHost({
        selected: ['w1'],
        vm: { id: 'w1', type: 'SHAPE' },
        data: { shapeType: 'rect', color: '#000000' },
      }),
      () => 0,
    );
    const byId4 = Object.fromEntries((s4?.items ?? []).map((i) => [i.id, i]));
    expect(byId4.textColor?.displaySwatch).toBe('#ffffff'); // 黑填充自适应
    const s5 = buildActionBarSchema(
      makeHost({
        selected: ['w1'],
        vm: { id: 'w1', type: 'SHAPE' },
        data: { shapeType: 'rect', color: '#000000', fill: 'none' },
      }),
      () => 0,
    );
    const byId5 = Object.fromEntries((s5?.items ?? []).map((i) => [i.id, i]));
    expect(byId5.textColor?.displaySwatch).toBe('#333333'); // 无填充随主题 light
    const s6 = buildActionBarSchema(
      makeHost({
        selected: ['w1'],
        vm: { id: 'w1', type: 'STICKY' },
        data: { color: '#fff3b0' },
      }),
      () => 0,
    );
    const byId6 = Object.fromEntries((s6?.items ?? []).map((i) => [i.id, i]));
    expect(byId6.textColor?.displaySwatch).toBeUndefined(); // 非 SHAPE 不注入
  });

  it('SYMBOL：按 kind 分池——网络 13 / BPMN 6；未知 bpmn-* 也走 BPMN 池', () => {
    const make = (symbol: string) =>
      buildActionBarSchema(
        makeHost({
          selected: ['w1'],
          vm: { id: 'w1', type: 'SYMBOL' },
          data: { symbol },
        }),
        () => 0,
      )?.items.find((i) => i.id === 'symbol');

    const net = make('net-server');
    expect(net?.options).toHaveLength(13);
    expect(net?.value).toBe('net-server');

    const bpmn = make('bpmn-start-event');
    expect(bpmn?.options?.map((o) => o.id)).toEqual([
      'bpmn-start-event',
      'bpmn-intermediate-event',
      'bpmn-end-event',
      'bpmn-gateway-exclusive',
      'bpmn-gateway-parallel',
      'bpmn-gateway-inclusive',
    ]);
    expect(bpmn?.value).toBe('bpmn-start-event');

    const unknown = make('bpmn-boundary-event');
    expect(unknown?.options).toHaveLength(6);
    expect(unknown?.value).toBe('bpmn-boundary-event');
  });

  it('LINE：9 项顺序固定（线型/线宽/虚线/双箭头/颜色 + 字号/文字色/文字与标签）', () => {
    const s = buildActionBarSchema(
      makeHost({ selected: ['w1'], vm: { id: 'w1', type: 'LINE' }, data: {} }),
      () => 0,
    );
    expect(s?.items.map((i) => i.id)).toEqual([
      'lineType',
      'strokeWidth',
      'dashed',
      'startArrow',
      'endArrow',
      'color',
      'fontSize',
      'textColor',
      'textSide',
      'toggleLock',
    ]);
    expect(s?.items[0]?.value).toBe('STRAIGHT');
    expect(s?.items.find((i) => i.id === 'dashed')?.kind).toBe('toggle');
    // 箭头族：起/终共用十一态选项，顺序固定（docs/04-widgets-and-diagrams/uml-class-and-er.md、docs/04-widgets-and-diagrams/bpmn.md）
    expect(s?.items.find((i) => i.id === 'startArrow')?.options?.map((o) => o.id)).toEqual([
      'none',
      'arrow',
      'solid',
      'diamond',
      'hollow-triangle',
      'hollow-diamond',
      'er-one',
      'er-zero-one',
      'er-many',
      'er-zero-many',
      'hollow-circle',
    ]);
    // 文字位置 + 两端标签入口（docs/04-widgets-and-diagrams/sequence-diagram.md / docs/04-widgets-and-diagrams/uml-class-and-er.md）：
    // 缺省 = 线上（选项 id on，经 styleCommands 转写为 textSide: undefined）；当前值
    // 如实反映文档；位置三项 + 标签两项顺序固定
    const side = s?.items.find((i) => i.id === 'textSide');
    expect(side?.kind).toBe('popover');
    expect(side?.label).toBe('文字与标签');
    expect(side?.value).toBe('on');
    expect(side?.options?.map((o) => o.id)).toEqual([
      'on',
      'above',
      'below',
      'start-label',
      'end-label',
    ]);
    const below = buildActionBarSchema(
      makeHost({
        selected: ['w1'],
        vm: { id: 'w1', type: 'LINE' },
        data: { textSide: 'below' },
      }),
      () => 0,
    );
    expect(below?.items.find((i) => i.id === 'textSide')?.value).toBe('below');
  });

  it('COMPARTMENT：class 五项 / entity 三项；构造型与分栏仅 class 出现', () => {
    const cls = buildActionBarSchema(
      makeHost({
        selected: ['c1'],
        vm: { id: 'c1', type: 'COMPARTMENT' },
        data: { variant: 'class', sections: ['', ''], color: '#ffffff' },
      }),
      () => 0,
    );
    expect(cls?.items.map((i) => i.id)).toEqual([
      'variant',
      'stereotype',
      'sectionCount',
      'color',
      'borderColor',
      'copyStyle',
      'toggleLock',
    ]);
    expect(cls?.items.find((i) => i.id === 'variant')?.options?.map((o) => o.id)).toEqual([
      'class',
      'entity',
    ]);
    expect(cls?.items.find((i) => i.id === 'sectionCount')?.value).toBe('2');
    expect(cls?.items.find((i) => i.id === 'stereotype')?.options?.map((o) => o.id)).toEqual([
      'none',
      'interface',
      'abstract',
      'enum',
    ]);
    expect(cls?.items.find((i) => i.id === 'stereotype')?.options?.map((o) => o.text)).toEqual([
      '无',
      '«I»',
      '«A»',
      '«E»',
    ]);
    expect(cls?.items.find((i) => i.id === 'sectionCount')?.options?.map((o) => o.text)).toEqual([
      '1',
      '2',
      '3',
    ]);

    const entity = buildActionBarSchema(
      makeHost({
        selected: ['c1'],
        vm: { id: 'c1', type: 'COMPARTMENT' },
        data: { variant: 'entity', sections: ['PK id uuid'] },
      }),
      () => 0,
    );
    expect(entity?.items.map((i) => i.id)).toEqual([
      'variant',
      'color',
      'borderColor',
      'copyStyle',
      'toggleLock',
    ]);
  });

  it('LIFELINE：「头部样式」+「添加并行生命线」动作项；ACTIVATION 仍是空栏', () => {
    const s = buildActionBarSchema(
      makeHost({ selected: ['w1'], vm: { id: 'w1', type: 'LIFELINE' }, data: { label: '用户' } }),
      () => 0,
    );
    expect(s?.type).toBe('LIFELINE');
    expect(s?.items).toHaveLength(4);
    expect(s?.items[0]).toMatchObject({
      id: 'head',
      kind: 'popover',
      label: '头部样式',
      value: 'box',
    });
    expect(s?.items[0]?.options?.map((o) => [o.id, o.label])).toEqual([
      ['box', '矩形'],
      ['actor', '小人'],
    ]);
    // 一键并行生命线（docs/04-widgets-and-diagrams/sequence-diagram.md §3.9）
    expect(s?.items[1]).toMatchObject({
      id: 'addParallelLifeline',
      kind: 'action',
      label: '添加并行生命线',
    });
    const actor = buildActionBarSchema(
      makeHost({
        selected: ['w1'],
        vm: { id: 'w1', type: 'LIFELINE' },
        data: { head: 'actor' },
      }),
      () => 0,
    );
    expect(actor?.items[0]?.value).toBe('actor');
    const bar = buildActionBarSchema(
      makeHost({ selected: ['w1'], vm: { id: 'w1', type: 'ACTIVATION' } }),
      () => 0,
    );
    expect(bar?.items.map((i) => i.id)).toEqual(['copyStyle', 'toggleLock']);
  });

  it('LINE 水平消息：出「生成返回消息」动作项；虚线返回 / 折线不出', () => {
    const axis = { x: 160, top: 136, bottom: 620 };
    const vms = {
      L1: { id: 'L1', type: 'LINE' },
      a: { id: 'a', type: 'LIFELINE', getAxisAnchor: () => axis },
      b: { id: 'b', type: 'LIFELINE', getAxisAnchor: () => ({ ...axis, x: 460 }) },
    };
    const horizontal = buildActionBarSchema(
      makeHost({
        selected: ['L1'],
        vm: { id: 'L1', type: 'LINE' },
        vms,
        data: { lineType: 'STRAIGHT', startNodeId: 'a', endNodeId: 'b', pinned: false },
      }),
      () => 0,
    );
    const action = horizontal?.items.find((i) => i.id === 'createReturnMessage');
    expect(action).toMatchObject({ kind: 'action', label: '生成返回消息' });
    // 虚线返回消息不再提供（避免返回的返回）
    const dashed = buildActionBarSchema(
      makeHost({
        selected: ['L1'],
        vm: { id: 'L1', type: 'LINE' },
        vms,
        data: {
          lineType: 'STRAIGHT',
          startNodeId: 'a',
          endNodeId: 'b',
          pinned: false,
          dashed: true,
        },
      }),
      () => 0,
    );
    expect(dashed?.items.some((i) => i.id === 'createReturnMessage')).toBe(false);
    // 折线 / pinned 直线不是水平消息
    const elbow = buildActionBarSchema(
      makeHost({
        selected: ['L1'],
        vm: { id: 'L1', type: 'LINE' },
        vms,
        data: { lineType: 'ELBOWED', startNodeId: 'a', endNodeId: 'b' },
      }),
      () => 0,
    );
    expect(elbow?.items.some((i) => i.id === 'createReturnMessage')).toBe(false);
  });

  it('PEN：笔宽 + 颜色两项；STICKY：便签色 + 全套排版；TEXT：仅排版四项', () => {
    const pen = buildActionBarSchema(
      makeHost({ selected: ['w1'], vm: { id: 'w1', type: 'PEN' }, data: {} }),
      () => 0,
    );
    expect(pen?.items.map((i) => i.id)).toEqual([
      'strokeWidth',
      'color',
      'copyStyle',
      'toggleLock',
    ]);
    const sticky = buildActionBarSchema(
      makeHost({ selected: ['w1'], vm: { id: 'w1', type: 'STICKY' }, data: {} }),
      () => 0,
    );
    expect(sticky?.items.map((i) => i.id)).toEqual([
      'color',
      'fontSize',
      'fontFamily',
      'textColor',
      'lineHeight',
      'align',
      'copyStyle',
      'toggleLock',
    ]);
    expect(sticky?.items[0]?.value).toBe('#fff3b0');
    const text = buildActionBarSchema(
      makeHost({ selected: ['w1'], vm: { id: 'w1', type: 'TEXT' }, data: {} }),
      () => 0,
    );
    expect(text?.items.map((i) => i.id)).toEqual([
      'fontSize',
      'fontFamily',
      'textColor',
      'lineHeight',
      'align',
      'copyStyle',
      'toggleLock',
    ]);
  });

  it('MIND_MAP：节点焦点只出分支色（value 来自 getFocusedLineColor）；根焦点空 items', () => {
    const node = buildActionBarSchema(
      makeHost({
        selected: ['w1'],
        vm: { id: 'w1', type: 'MIND_MAP' },
        mindNodeFocused: true,
        focusedLineColor: '#8b5cf6',
      }),
      () => 0,
    );
    expect(node?.items[0]).toMatchObject({ id: 'lineColor', value: '#8b5cf6' });
    // 排列方向（specs §10.2 图属性）：根/节点焦点统一出现
    expect(node?.items.some((i) => i.id === 'treeOrientation')).toBe(true);
    const root = buildActionBarSchema(
      makeHost({ selected: ['w1'], vm: { id: 'w1', type: 'MIND_MAP' } }),
      () => 0,
    );
    expect(root?.items.map((i) => i.id)).toEqual(['treeOrientation', 'copyStyle', 'toggleLock']);
  });

  it('MIND_MAP：焦点有子时出折叠 toggle（值=collapsed，图标随态翻转）', () => {
    const schema = buildActionBarSchema(
      makeHost({
        selected: ['w1'],
        vm: { id: 'w1', type: 'MIND_MAP' },
        mindNodeFocused: true,
        focusedState: { hasChildren: true, collapsed: true },
      }),
      () => 0,
    );
    const toggle = schema?.items.find((i) => i.id === 'treeCollapsed');
    expect(toggle).toBeDefined();
    expect(toggle?.kind).toBe('toggle');
    expect(toggle?.value).toBe(true);
    expect(toggle?.label).toBe('展开子树');
  });

  it('MIND_MAP：焦点无子时不出折叠 toggle', () => {
    const schema = buildActionBarSchema(
      makeHost({
        selected: ['w1'],
        vm: { id: 'w1', type: 'MIND_MAP' },
        mindNodeFocused: true,
        focusedState: { hasChildren: false, collapsed: false },
      }),
      () => 0,
    );
    expect(schema?.items.some((i) => i.id === 'treeCollapsed')).toBe(false);
  });

  it('FRAME：left / top 双态都出「泳道」1..4 + 追加/等分动作项', () => {
    const left = buildActionBarSchema(
      makeHost({
        selected: ['f1'],
        vm: { id: 'f1', type: 'FRAME' },
        data: { headerSide: 'left', lanes: ['销售', '财务', '归档'], laneRatios: [1, 1, 1] },
      }),
      () => 0,
    );
    const lane = left?.items.find((i) => i.id === 'laneCount');
    expect(lane).toMatchObject({ kind: 'popover', label: '泳道', value: '3' });
    expect(lane?.options?.map((o) => [o.id, o.label])).toEqual([
      ['1', '单泳道'],
      ['2', '双泳道'],
      ['3', '三泳道'],
      ['4', '四泳道'],
      ['append', '追加泳道 (+)'],
      ['equalize', '等分泳道高度/宽度'],
    ]);
    expect(lane?.options?.find((o) => o.id === 'append')?.action).toBe(true);
    // top 同样出泳道项（纵向列泳道）
    const top = buildActionBarSchema(
      makeHost({
        selected: ['f1'],
        vm: { id: 'f1', type: 'FRAME' },
        data: { headerSide: 'top' },
      }),
      () => 0,
    );
    const topLane = top?.items.find((i) => i.id === 'laneCount');
    expect(topLane?.value).toBe('1');
    // 无比例时不出现等分项；单容器仍出现追加项（1→2 一键升级）
    expect(topLane?.options?.map((o) => o.id)).toEqual(['1', '2', '3', '4', 'append']);
    const full = buildActionBarSchema(
      makeHost({
        selected: ['f1'],
        vm: { id: 'f1', type: 'FRAME' },
        data: { headerSide: 'left', lanes: Array.from({ length: 8 }, (_, i) => `泳道 ${i + 1}`) },
      }),
      () => 0,
    );
    expect(
      full?.items.find((i) => i.id === 'laneCount')?.options?.some((o) => o.id === 'append'),
    ).toBe(false);
  });

  it('IMAGE：空 items', () => {
    const s = buildActionBarSchema(
      makeHost({ selected: ['w1'], vm: { id: 'w1', type: 'IMAGE' } }),
      () => 0,
    );
    expect(s?.type).toBe('IMAGE');
    expect(s?.items.map((i) => i.id)).toEqual(['copyStyle', 'toggleLock']);
  });

  it('WIDGET_RUNTIME 单选属性栏键集 ≡ WIDGET_REGISTRY 键集（新增控件防漏配护栏）', () => {
    expect(Object.keys(WIDGET_RUNTIME).sort()).toEqual(Object.keys(WIDGET_REGISTRY).sort());
    for (const entry of Object.values(WIDGET_RUNTIME)) {
      expect(typeof entry.buildActionBar).toBe('function');
    }
  });
});
