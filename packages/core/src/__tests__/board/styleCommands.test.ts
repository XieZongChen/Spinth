/** updateSelectedStyle 的切回折线编排：重路由并入切型事务（一步撤销），
 *  线型没变不触发。宿主用最小桩——只验证调用次序与事务嵌套深度 */
import { describe, expect, it, vi } from 'vitest';
import type { IBoardCommandHost } from '../../board/api/boardHost';
import { updateSelectedStyle } from '../../board/commands/styleCommands';
import { normalizeStylePatch } from '../../board/commands/stylePatchNormalize';

function makeHost(
  current: string,
  doc: Record<string, unknown> = {},
): { host: IBoardCommandHost; calls: string[] } {
  const calls: string[] = [];
  let depth = 0;
  const model = {
    toJSON: () => ({ lineType: current, ...doc }),
    update: vi.fn(() => {
      calls.push('update');
    }),
  };
  const host = {
    selector: { selected$: { value: ['L1'] } },
    viewport: { editable$: { value: true } },
    engine: {
      transact: (fn: () => void) => {
        depth++;
        try {
          fn();
        } finally {
          depth--;
        }
      },
      getModelById: () => model,
    },
    history: { stopCapturing: vi.fn() },
    lineService: {
      rerouteLine: vi.fn(() => {
        calls.push(`reroute@${depth}`);
      }),
    },
  } as unknown as IBoardCommandHost;
  return { host, calls };
}

describe('updateSelectedStyle：切回折线的重路由编排', () => {
  it('STRAIGHT → ELBOWED：同一切型事务内、写入之后重路由', () => {
    const { host, calls } = makeHost('STRAIGHT');
    updateSelectedStyle(host, { lineType: 'ELBOWED' });
    expect(calls).toEqual(['update', 'reroute@1']);
  });

  it('线型没变（重复点选当前项）：不重路由', () => {
    const { host, calls } = makeHost('ELBOWED');
    updateSelectedStyle(host, { lineType: 'ELBOWED' });
    expect(calls).toEqual(['update']);
  });

  it('自消息（落定即 ELBOWED、两端同轴）：点选折线不触发 rerouteLine——重路由只挂在「切回折线」上（docs/04-widgets-and-diagrams/sequence-diagram.md）', () => {
    const { host, calls } = makeHost('ELBOWED', {
      startNodeId: 'l1',
      endNodeId: 'l1',
      startJoin: 'right',
      endJoin: 'right',
    });
    updateSelectedStyle(host, { lineType: 'ELBOWED' });
    expect(host.lineService?.rerouteLine).not.toHaveBeenCalled();
    expect(calls).toEqual(['update']);
  });

  it('切到其他线型 / 不含 lineType：不重路由', () => {
    for (const patch of [{ lineType: 'STRAIGHT' }, { lineType: 'CURVE' }, { color: '#2563eb' }]) {
      const { host, calls } = makeHost('ELBOWED');
      updateSelectedStyle(host, patch);
      expect(calls).toEqual(['update']);
    }
  });
});

describe('updateSelectedStyle：字族切换触发高度重排', () => {
  it('fontFamily patch 在主事务后调用 reflowHeight（换行行数会变）', () => {
    const reflowHeight = vi.fn();
    const host = {
      selector: { selected$: { value: ['T1'] } },
      viewport: { editable$: { value: true } },
      engine: {
        transact: (fn: () => void) => fn(),
        getModelById: () => ({ toJSON: () => ({}), update: vi.fn() }),
      },
      history: { stopCapturing: vi.fn() },
      textService: { reflowHeight },
    } as unknown as IBoardCommandHost;
    updateSelectedStyle(host, { fontFamily: 'mono' });
    expect(reflowHeight).toHaveBeenCalledWith('T1');
  });
});

describe('updateSelectedStyle：文字位置的「线上」转写（docs/04-widgets-and-diagrams/sequence-diagram.md）', () => {
  function makePatchHost(selected: string[] = ['L1'], compartmentHandled = false) {
    const model = { toJSON: () => ({}), update: vi.fn() };
    const enterEndLabelEdit = vi.fn();
    const applyStyle = vi.fn(() => compartmentHandled);
    const host = {
      selector: { selected$: { value: selected } },
      viewport: { editable$: { value: true } },
      engine: { transact: (fn: () => void) => fn(), getModelById: () => model },
      history: { stopCapturing: vi.fn() },
      lineService: { enterEndLabelEdit },
      compartment: { applyStyle },
    } as unknown as IBoardCommandHost;
    return { host, model, enterEndLabelEdit, applyStyle };
  }

  it('选项 id on 不是合法枚举值 → 写 textSide: undefined（读回即缺省）', () => {
    const { host, model } = makePatchHost();
    updateSelectedStyle(host, { textSide: 'on' });
    expect(model.update).toHaveBeenCalledTimes(1);
    const patch = model.update.mock.calls[0]![0] as Record<string, unknown>;
    expect('textSide' in patch).toBe(true);
    expect(patch.textSide).toBeUndefined();
  });

  it('above / below 原样落库；不含 textSide 的 patch 不被添键', () => {
    const a = makePatchHost();
    updateSelectedStyle(a.host, { textSide: 'above' });
    expect(a.model.update.mock.calls[0]![0]).toEqual({ textSide: 'above' });
    const b = makePatchHost();
    updateSelectedStyle(b.host, { color: '#2563eb' });
    expect(b.model.update.mock.calls[0]![0]).toEqual({ color: '#2563eb', fill: 'solid' });
  });

  it('起点/终点标签：分流到 LineService，不写 textSide / 不碰模型', () => {
    for (const [id, end] of [
      ['start-label', 'start'],
      ['end-label', 'end'],
    ] as const) {
      const h = makePatchHost();
      updateSelectedStyle(h.host, { textSide: id });
      expect(h.enterEndLabelEdit).toHaveBeenCalledWith('L1', end);
      expect(h.model.update).not.toHaveBeenCalled();
    }
  });

  it('COMPARTMENT 变体/构造型/分栏：applyStyle 分流，不写通用 model', () => {
    const h = makePatchHost(['C1'], true);
    updateSelectedStyle(h.host, { variant: 'entity' });
    expect(h.applyStyle).toHaveBeenCalledWith('C1', { variant: 'entity' });
    expect(h.model.update).not.toHaveBeenCalled();
    const miss = makePatchHost(['S1'], false);
    updateSelectedStyle(miss.host, { color: '#2563eb' });
    expect(miss.applyStyle).toHaveBeenCalled();
    expect(miss.model.update).toHaveBeenCalledTimes(1);
  });

  it('标签入口多选不触发（ActionBar LINE 仅单选，双保险）', () => {
    const h = makePatchHost(['L1', 'L2']);
    updateSelectedStyle(h.host, { textSide: 'start-label' });
    expect(h.enterEndLabelEdit).not.toHaveBeenCalled();
    expect(h.model.update).not.toHaveBeenCalled();
  });
});

describe('updateSelectedStyle：容器泳道分流（docs/04-widgets-and-diagrams/bpmn.md）', () => {
  const makeLaneHost = (selected: string[], data: Record<string, unknown> = {}) => {
    const calls: string[] = [];
    const host = {
      selector: { selected$: { value: selected } },
      viewport: { editable$: { value: true } },
      engine: {
        getModelById: () => ({
          toJSON: () => data,
          update: (patch: Record<string, unknown>) =>
            calls.push(
              'update:' +
                Object.entries(patch)
                  .map(([k, v]) => `${k}=${String(v)}`)
                  .join(','),
            ),
        }),
        transact: (fn: () => void) => fn(),
      },
      history: { stopCapturing: vi.fn() },
      frame: {
        setLaneCount: (id: string, n: number) => calls.push(`count:${id}:${n}`),
        appendParallelLane: (id: string) => calls.push(`append:${id}`),
        equalizeLanes: (id: string) => calls.push(`equalize:${id}`),
      },
    } as unknown as IBoardCommandHost;
    return { host, calls };
  };

  it('数字 / 追加 / 等分都走 FrameService，不写通用 model', () => {
    const numeric = makeLaneHost(['f1']);
    updateSelectedStyle(numeric.host, { laneCount: '3' });
    expect(numeric.calls).toEqual(['count:f1:3']);
    const append = makeLaneHost(['f1']);
    updateSelectedStyle(append.host, { laneCount: 'append' });
    expect(append.calls).toEqual(['append:f1']);
    const equalize = makeLaneHost(['f1']);
    updateSelectedStyle(equalize.host, { laneCount: 'equalize' });
    expect(equalize.calls).toEqual(['equalize:f1']);
  });

  it('多选不触发（Frame ActionBar 泳道项仅单选）', () => {
    const h = makeLaneHost(['f1', 'f2']);
    updateSelectedStyle(h.host, { laneCount: '2' });
    expect(h.calls).toEqual([]);
  });

  it('表头换向（顶 ↔ 左）：保留 lanes 并清 laneRatios（同一事务直写）', () => {
    const h = makeLaneHost(['f1'], { lanes: ['A', 'B'], laneRatios: [2, 1], headerSide: 'left' });
    updateSelectedStyle(h.host, { headerSide: 'top' });
    expect(h.calls).toEqual(['update:headerSide=top', 'update:laneRatios=undefined']);
  });

  it('换向但无 lanes / 无比例：不补写 laneRatios 键', () => {
    const h = makeLaneHost(['f1'], { headerSide: 'left' });
    updateSelectedStyle(h.host, { headerSide: 'top' });
    expect(h.calls).toEqual(['update:headerSide=top']);
  });
});

describe('updateSelectedStyle：头部样式切换的事务内重算（docs/04-widgets-and-diagrams/sequence-diagram.md）', () => {
  /** 两个选中件（按 id 取模型）的最小桩：记录 update 与 onHeadChanged 的事务深度 */
  function makeHeadHost(heads: Record<string, string | undefined>) {
    const calls: string[] = [];
    let depth = 0;
    const models = new Map(
      Object.entries(heads).map(([id, head]) => [
        id,
        {
          toJSON: () => ({ head }),
          update: vi.fn(() => {
            calls.push(`update:${id}@${depth}`);
          }),
        },
      ]),
    );
    const host = {
      selector: { selected$: { value: Object.keys(heads) } },
      viewport: { editable$: { value: true } },
      engine: {
        transact: (fn: () => void) => {
          depth++;
          try {
            fn();
          } finally {
            depth--;
          }
        },
        getModelById: (id: string) => models.get(id),
      },
      history: { stopCapturing: vi.fn() },
      sequence: {
        onHeadChanged: vi.fn((id: string, old: string | undefined) => {
          calls.push(`head:${id}:${old}@${depth}`);
        }),
      },
    } as unknown as IBoardCommandHost;
    return { host, calls };
  }

  it('box → actor：写入 head 的同一事务内、写入之后，带写入前的旧值调 onHeadChanged', () => {
    const { host, calls } = makeHeadHost({ L1: undefined });
    updateSelectedStyle(host, { head: 'actor' });
    expect(calls).toEqual(['update:L1@1', 'head:L1:undefined@1']);
  });

  it('同值（重复点选当前项）不触发；不含 head 的 patch 不触发', () => {
    const same = makeHeadHost({ L1: 'actor' });
    updateSelectedStyle(same.host, { head: 'actor' });
    expect(same.calls).toEqual(['update:L1@1']);
    const other = makeHeadHost({ L1: undefined });
    updateSelectedStyle(other.host, { label: 'x' });
    expect(other.calls).toEqual(['update:L1@1']);
  });

  it('多选：只有头部样式真变的件触发，各带自己的旧值', () => {
    const { host, calls } = makeHeadHost({ L1: undefined, L2: 'actor' });
    updateSelectedStyle(host, { head: 'actor' });
    expect(calls).toEqual(['update:L1@1', 'head:L1:undefined@1', 'update:L2@1']);
  });
});

describe('updateSelectedStyle：形状类型切换的收口延后（重路由同一步撤销）', () => {
  function makeShapeHost() {
    const update = vi.fn();
    const stopCapturing = vi.fn();
    const host = {
      selector: { selected$: { value: ['s1'] } },
      viewport: { editable$: { value: true } },
      engine: {
        getModelById: () => ({
          toJSON: () => ({ shapeType: 'rect' }),
          update,
          updateRect: vi.fn(),
        }),
        transact: (fn: () => void) => fn(),
      },
      history: { stopCapturing },
    } as unknown as IBoardCommandHost;
    return { host, update, stopCapturing };
  }

  it('shapeType：同步写字段，stopCapturing 延后一拍（VM state 重路由并入同一捕获窗）', async () => {
    const { host, update, stopCapturing } = makeShapeHost();
    updateSelectedStyle(host, { shapeType: 'diamond' });
    expect(update.mock.calls[0]![0]).toEqual({ shapeType: 'diamond' });
    expect(stopCapturing).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(stopCapturing).toHaveBeenCalledTimes(1);
  });

  it('非形状键：仍同步收口（既有一步撤销语义不变）', () => {
    const { host, stopCapturing } = makeShapeHost();
    updateSelectedStyle(host, { color: '#2563eb' });
    expect(stopCapturing).toHaveBeenCalledTimes(1);
  });
});

describe('updateSelectedStyle：时序图快捷动作分流（docs/04-widgets-and-diagrams/sequence-diagram.md §3）', () => {
  const makeSeqHost = (selected: string[] = ['w1']) => {
    const calls: string[] = [];
    const host = {
      selector: { selected$: { value: selected } },
      viewport: { editable$: { value: true } },
      engine: { getModelById: () => undefined, transact: (fn: () => void) => fn() },
      history: { stopCapturing: vi.fn() },
      sequence: {
        addParallelLifeline: (id: string) => calls.push(`parallel:${id}`),
        createReturnMessage: (id: string) => calls.push(`return:${id}`),
      },
    } as unknown as IBoardCommandHost;
    return { host, calls };
  };

  it('addParallelLifeline / createReturnMessage 分流到 SequenceService，不写通用 model', () => {
    const parallel = makeSeqHost();
    updateSelectedStyle(parallel.host, { addParallelLifeline: true });
    expect(parallel.calls).toEqual(['parallel:w1']);
    const ret = makeSeqHost();
    updateSelectedStyle(ret.host, { createReturnMessage: true });
    expect(ret.calls).toEqual(['return:w1']);
  });

  it('多选不触发（动作项仅单选）', () => {
    const h = makeSeqHost(['w1', 'w2']);
    updateSelectedStyle(h.host, { createReturnMessage: true });
    expect(h.calls).toEqual([]);
  });
});

describe('normalizeStylePatch：纯补丁归一化', () => {
  it('数值档位转数字、无填充/色板转 fill、textSide=on 与 badge=none 转 undefined', () => {
    expect(
      normalizeStylePatch({
        fontSize: '18',
        strokeWidth: '3',
        lineHeight: '1.5',
        borderWidth: '2',
        color: 'none',
        textSide: 'on',
        badge: 'none',
      }),
    ).toEqual({
      fontSize: 18,
      strokeWidth: 3,
      lineHeight: 1.5,
      borderWidth: 2,
      fill: 'none',
      textSide: undefined,
      badge: undefined,
    });
    expect(normalizeStylePatch({ color: '#2563eb' })).toEqual({
      color: '#2563eb',
      fill: 'solid',
    });
  });
});
