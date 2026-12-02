import { describe, expect, it, vi } from 'vitest';
import { LineSelectHandles } from '../../../widgets/line/handles/lineSelectHandles';
import type { LineVm } from '../../../widgets/line/lineVm';

/**
 * 选中连线的线柄（lineSelectHandles，自 lineHoverOverlay 拆出）：点列 = 视觉语义路径
 * + root 偏移。轴消息拖拽预览只移 root（`applyDragPreview` → `root.position.set(0, dy)`，
 * onStateChanged$ 不发）——手柄不随偏移走就会留原地、松手才跳过去。
 */

function stubHandles() {
  const endpoint = { show: vi.fn(), hide: vi.fn() };
  const segment = { show: vi.fn(), hide: vi.fn() };
  const handles = new LineSelectHandles(endpoint as never, segment as never);
  return { handles, endpoint, segment };
}

function stubLine(over: Record<string, unknown> = {}): LineVm {
  return {
    state: {
      points: [
        [300, 200],
        [600, 200],
      ],
      lineType: 'STRAIGHT',
      startNodeId: 'a',
      endNodeId: 'b',
    },
    knockoutRectDebug: null,
    root: { position: { x: 0, y: 0 } },
    ...over,
  } as unknown as LineVm;
}

describe('LineSelectHandles', () => {
  it('端点圆点与段胶囊都画在视觉语义路径上；快照 = 胶囊中点，无高亮', () => {
    const { handles, endpoint, segment } = stubHandles();
    handles.show(stubLine(), 1, null, false);
    expect(endpoint.show.mock.calls[0]![0]).toEqual([
      { x: 300, y: 200 },
      { x: 600, y: 200 },
    ]);
    expect(segment.show.mock.calls[0]![0]).toEqual([
      { x: 300, y: 200 },
      { x: 600, y: 200 },
    ]);
    expect(handles.segmentSnapshot).toEqual([{ x: 450, y: 200 }]);
    expect(handles.segmentActiveSnapshot).toBeNull();
    expect(handles.endpointActiveSnapshot).toBeNull();
  });

  it('轴消息拖拽预览（root 纵向偏移 +30）：圆点、胶囊与快照都随偏移走——与 getBounds 同口径', () => {
    const { handles, endpoint, segment } = stubHandles();
    handles.show(stubLine({ root: { position: { x: 0, y: 30 } } }), 1, null, false);
    expect(endpoint.show.mock.calls[0]![0]).toEqual([
      { x: 300, y: 230 },
      { x: 600, y: 230 },
    ]);
    expect(segment.show.mock.calls[0]![0]).toEqual([
      { x: 300, y: 230 },
      { x: 600, y: 230 },
    ]);
    expect(handles.segmentSnapshot).toEqual([{ x: 450, y: 230 }]);
  });

  it('ELBOWED ≥3 点：withCorners 把拐点交给段手柄；悬停重画（false）不画拐点（既有口径）', () => {
    const { handles, segment } = stubHandles();
    const pts = [
      [300, 200],
      [450, 200],
      [450, 400],
      [600, 400],
    ];
    const line = stubLine({
      state: { points: pts, lineType: 'ELBOWED', startNodeId: 'a', endNodeId: 'b' },
    });
    handles.show(line, 1, null, true);
    expect(segment.show.mock.calls[0]![4]).toEqual([
      { x: 450, y: 200 },
      { x: 450, y: 400 },
    ]);
    handles.show(line, 1, null, false);
    expect(segment.show.mock.calls[1]![4]).toBeNull();
  });

  it('不足两点不画（快照不动）；hide 收手柄并清快照', () => {
    const { handles, endpoint, segment } = stubHandles();
    handles.show(stubLine(), 1, null, false);
    endpoint.show.mockClear();
    segment.show.mockClear();
    handles.show(
      stubLine({
        state: { points: [[300, 200]], lineType: 'STRAIGHT', startNodeId: null, endNodeId: null },
      }),
      1,
      null,
      false,
    );
    expect(endpoint.show).not.toHaveBeenCalled();
    expect(segment.show).not.toHaveBeenCalled();
    expect(handles.segmentSnapshot).toEqual([{ x: 450, y: 200 }]);

    handles.hide();
    expect(endpoint.hide).toHaveBeenCalledTimes(1);
    expect(segment.hide).toHaveBeenCalledTimes(1);
    expect(handles.segmentSnapshot).toBeNull();
    expect(handles.endpointActiveSnapshot).toBeNull();
  });
});
