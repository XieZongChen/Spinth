// @vitest-environment jsdom
import { stubPixiCanvasDocument } from '../../helpers/pixiNodeEnv';
stubPixiCanvasDocument();
import { describe, expect, it } from 'vitest';
import { BehaviorSubject } from 'rxjs';
import { LineEndpointDragService } from '../../../widgets/line/handles/lineEndpointDragService';
import type { LineVm } from '../../../widgets/line/lineVm';

/**
 * 端点重锚定落定重排（docs/04-widgets-and-diagrams/flowchart.md）：把普通线
 * 拖成同边自环会改变既有自环的嵌套档——onUp 必须经 host.onSettled 触发
 * reattachAll（与拉线 settle 同款），否则其他自环停在旧几何与被拖线重叠。
 * 这里直接验证 LineEndpointDragService 的 onUp 调用 host.onSettled + 写库顺序。
 */

function makeDrag(opts: { extraSelfLoop?: boolean } = {}) {
  const settledCalls: number[] = [];
  const updates: Array<Record<string, unknown>> = [];
  const previewCalls: Array<Array<[number, number]>> = [];
  const state = {
    id: 'L1',
    type: 'LINE',
    lineType: 'ELBOWED',
    startNodeId: 'A',
    startJoin: 'top' as const,
    endNodeId: null,
    endJoin: null,
    points: [
      [500, 316],
      [700, 400],
    ] as Array<[number, number]>,
  };
  const vm = {
    id: 'L1',
    type: 'LINE',
    state,
    previewRoute: (pts: Array<{ x: number; y: number }>) =>
      previewCalls.push(pts.map((p) => [p.x, p.y] as [number, number])),
  } as unknown as LineVm;
  // 六轮预览断言：已有同边自环 L0 时，目标 L1 应拿到 spanScale=2 的外环档；
  // 预览走 selfLoopSpanOf（live 覆写），不读尚未落库的 endNodeId。
  const existingState = opts.extraSelfLoop
    ? {
        id: 'L0',
        type: 'LINE',
        lineType: 'ELBOWED',
        startNodeId: 'A',
        startJoin: 'top' as const,
        endNodeId: 'A',
        endJoin: 'top' as const,
        points: [
          [500, 316],
          [500, 286],
          [460, 286],
          [460, 316],
        ] as Array<[number, number]>,
      }
    : null;
  const existingVm = existingState
    ? ({
        id: 'L0',
        type: 'LINE',
        state: existingState,
        previewRoute: () => {},
      } as unknown as LineVm)
    : null;
  const modelById = new Map([
    [
      'L1',
      {
        toJSON: () => state,
        update: (p: Record<string, unknown>) => updates.push(p),
      },
    ],
    ...(existingState
      ? [
          [
            'L0',
            {
              toJSON: () => existingState,
              update: () => {},
            },
          ] as const,
        ]
      : []),
  ]);
  const drag = new LineEndpointDragService(
    {
      viewport: {
        clientToWorld: (x: number, y: number) => ({ x, y }),
        vpScale$: new BehaviorSubject(1),
      } as never,
      engine: { getModelById: (id: string) => modelById.get(id) } as never,
      vmEngine: {
        getAllVms: () => (existingVm ? [existingVm, vm] : [vm]),
        getVmsInRect: () => [],
        getVmById: (id: string) =>
          id === 'L1'
            ? vm
            : id === 'A'
              ? {
                  getHostGeom: () => ({
                    rect: { x: 440, y: 316, width: 120, height: 80 },
                    rotation: 0,
                  }),
                }
              : null,
      } as never,
      history: { stopCapturing: () => {} } as never,
    },
    {
      overlay: {
        showDrawFeedback: () => {},
        hideDrawFeedback: () => {},
        refreshHandles: () => {},
        showEndpointHandles: () => {},
        hideHandles: () => {},
        hideAll: () => {},
      } as never,
      host: {
        hitTest: () => ({
          id: 'A',
          geom: { rect: { x: 440, y: 316, width: 120, height: 80 }, rotation: 0 },
        }),
        gridSnapOn: () => false,
        onSettled: () => settledCalls.push(updates.length), // 记录调用时已写入次数
      },
    },
  );
  return { drag, state, updates, settledCalls, previewCalls };
}

const fire = (type: string, x: number, y: number): void => {
  window.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y }));
};

describe('端点重锚定 onUp 触发 host.onSettled', () => {
  it('拖拽命中重锚定 → update 落库后、onSettled 恰好调用一次（重排并入同事务）', () => {
    const { drag, updates, settledCalls } = makeDrag();
    expect(drag.begin('L1', 'end')).toBe(true);
    // 命中 A（世界 500,318 顶边内侧）拖动 >4px 再松手
    fire('pointermove', 510, 320);
    fire('pointerup', 510, 320);
    expect(updates).toHaveLength(1); // 被拖线落库（重锚定为自环端）
    expect(settledCalls).toEqual([1]); // onSettled 在 update 之后调用一次
  });

  it('端点自环预览 = 落库档：已有自环时目标预览为外环 120（live 覆写）', () => {
    const { drag, previewCalls } = makeDrag({ extraSelfLoop: true });
    expect(drag.begin('L1', 'end')).toBe(true);
    fire('pointermove', 500, 320); // 命中 A 顶边中点（port=0.5）→ 目标变成同边自环
    const preview = previewCalls.at(-1)!;
    const xs = preview.map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(120, 0); // L1 字典序 > L0 → spanScale 2
    fire('pointerup', 500, 320); // 清理 window 监听
  });
});
