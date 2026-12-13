import { describe, expect, it } from 'vitest';
import {
  BPMN_MSG_FLOW_STYLE,
  BPMN_SEQ_FLOW_STYLE,
  isBpmnWidgetJson,
  resolveSmartBpmnFlowPatch,
  type IResolveSmartBpmnFlowArgs,
} from '../../../widgets/bpmn/smartFlow';

/** BPMN 智能流型（docs/04-widgets-and-diagrams/bpmn.md §2.4）：跨池 → 消息流、
 *  同池消息流 → 顺序流；普通容器图零干扰 */

const POOL_A = { lanes: ['泳道 1', '泳道 2'] };
const POOL_B = { lanes: ['泳道 1', '泳道 2'] };
const PLAIN = { lanes: undefined };

const pools = new Map<string, { lanes?: string[] }>([
  ['poolA', POOL_A],
  ['poolB', POOL_B],
  ['plain1', PLAIN],
  ['plain2', PLAIN],
]);

function args(over: Partial<IResolveSmartBpmnFlowArgs> = {}): IResolveSmartBpmnFlowArgs {
  return {
    start: { type: 'SHAPE', parentId: 'poolA' },
    end: { type: 'SHAPE', parentId: 'poolB' },
    flowKind: 'seq-flow',
    lanesOf: (id) => pools.get(id)?.lanes,
    ...over,
  };
}

describe('资格矩阵', () => {
  it('普通两个 FRAME 容器、普通形状、非 bpmn 模式 → 零写', () => {
    expect(
      resolveSmartBpmnFlowPatch(
        args({
          start: { type: 'SHAPE', parentId: 'plain1' },
          end: { type: 'SHAPE', parentId: 'plain2' },
          flowKind: null,
        }),
      ),
    ).toBeNull();
  });

  it('任一端为显式 BPMN 图元即具备资格', () => {
    expect(isBpmnWidgetJson({ type: 'SYMBOL', symbol: 'bpmn-start-event' })).toBe(true);
    expect(isBpmnWidgetJson({ type: 'SHAPE', badge: 'bpmn-user' })).toBe(true);
    expect(isBpmnWidgetJson({ type: 'SYMBOL', symbol: 'net-server' })).toBe(false);
    expect(isBpmnWidgetJson({ type: 'SHAPE' })).toBe(false);
    expect(isBpmnWidgetJson(null)).toBe(false);
  });

  it('assoc-flow（关联注释）永不被改，即便跨池', () => {
    expect(resolveSmartBpmnFlowPatch(args({ flowKind: 'assoc-flow' }))).toBeNull();
  });
});

describe('跨池 → 消息流', () => {
  it('两个不同多泳道池内的普通形状：非 bpmn 模式也自动消息流', () => {
    expect(resolveSmartBpmnFlowPatch(args({ flowKind: null }))).toEqual(BPMN_MSG_FLOW_STYLE);
  });

  it('bpmn 模式选中顺序流但跨池：自动改消息流', () => {
    expect(resolveSmartBpmnFlowPatch(args({ flowKind: 'seq-flow' }))).toEqual(BPMN_MSG_FLOW_STYLE);
  });

  it('只有一端是显式 BPMN 图元的跨池：同样消息流', () => {
    const result = resolveSmartBpmnFlowPatch(
      args({
        flowKind: null,
        start: { type: 'SYMBOL', symbol: 'bpmn-task-placeholder', parentId: 'poolA' },
        end: { type: 'SHAPE', parentId: 'poolB' },
      }),
    );
    expect(result).toEqual(BPMN_MSG_FLOW_STYLE);
  });
});

describe('同池 → 顺序流（只纠正消息流）', () => {
  it('bpmn 模式选消息流却连在同一池：纠正为顺序流', () => {
    expect(
      resolveSmartBpmnFlowPatch(
        args({ flowKind: 'msg-flow', end: { type: 'SHAPE', parentId: 'poolA' } }),
      ),
    ).toEqual(BPMN_SEQ_FLOW_STYLE);
  });

  it('同池顺序流保持原样（零写）', () => {
    expect(
      resolveSmartBpmnFlowPatch(
        args({ flowKind: 'seq-flow', end: { type: 'SHAPE', parentId: 'poolA' } }),
      ),
    ).toBeNull();
  });

  it('端点拖拽：当前是消息流外观且同池 → 纠正为顺序流；非消息外观零写', () => {
    const same = args({
      flowKind: null,
      end: { type: 'SHAPE', parentId: 'poolA' },
      current: { dashed: true, endArrow: 'hollow-triangle' },
    });
    expect(resolveSmartBpmnFlowPatch(same)).toEqual(BPMN_SEQ_FLOW_STYLE);
    expect(
      resolveSmartBpmnFlowPatch({ ...same, current: { dashed: false, endArrow: 'solid' } }),
    ).toBeNull();
  });
});

describe('边界：缺池 / 孤儿 / 自由端', () => {
  it('一端无 parentId（池外自由形状）：不误判为跨池', () => {
    expect(
      resolveSmartBpmnFlowPatch(args({ flowKind: 'msg-flow', end: { type: 'SHAPE' } })),
    ).toBeNull();
  });

  it('孤儿 parentId（容器已删）：多泳道池资格不成立，普通形状零写', () => {
    expect(
      resolveSmartBpmnFlowPatch(
        args({
          flowKind: null,
          start: { type: 'SHAPE', parentId: 'missing' },
          end: { type: 'SHAPE', parentId: 'poolB' },
        }),
      ),
    ).toBeNull();
  });

  it('端点缺失快照 → null', () => {
    expect(resolveSmartBpmnFlowPatch(args({ start: null }))).toBeNull();
    expect(resolveSmartBpmnFlowPatch(args({ end: undefined }))).toBeNull();
  });
});
