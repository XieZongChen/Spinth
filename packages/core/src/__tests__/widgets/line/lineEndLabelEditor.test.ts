// @vitest-environment jsdom
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { LineEndLabelEditor } from '../../../widgets/line/text/lineEndLabelEditor';
import {
  END_LABEL_EDIT_MIN_WIDTH,
  LINE_END_LABEL_LINE_HEIGHT,
  endLabelAnchorOf,
} from '../../../widgets/line/text/lineEndLabel';
import type { IEditSessionDescriptor, IEditingService } from '../../../types';
import type { ILineEditorHost } from '../../../widgets/line/text/lineTextEditor';

function makeHarness(editable = true) {
  const data: Record<string, unknown> = {
    id: 'l1',
    type: 'LINE',
    zOrder: 'a0',
    points: [
      [0, 0],
      [100, 0],
    ],
    lineType: 'STRAIGHT',
    startLabel: '1',
    color: '#4b5563',
    strokeWidth: 2,
    startArrow: 'none',
    endArrow: 'arrow',
    dashed: false,
    text: '',
    textRatio: 0.5,
    x: 0,
    y: 0,
    width: 100,
    height: 0,
  };
  const updates: Array<Record<string, unknown>> = [];
  const model = {
    toJSON: () => ({ ...data }),
    update: (patch: Record<string, unknown>) => {
      updates.push(patch);
      Object.assign(data, patch);
    },
  };
  const vmCalls: string[] = [];
  const vm = {
    id: 'l1',
    type: 'LINE',
    setEndLabelEditing: (end: 'start' | 'end' | null) => vmCalls.push(end ?? 'null'),
  };
  const descriptors: IEditSessionDescriptor[] = [];
  const editing: IEditingService = {
    begin: (d) => {
      descriptors.push(d);
      d.onEnter?.();
    },
    exitActive: vi.fn(),
    editingWidgetId: null,
    activeKernel: null,
    richAttachPending: false,
    session$: { subscribe: () => ({ unsubscribe: () => {} }) } as never,
  };
  const stopCapturing = vi.fn();
  const hideEditOverlays = vi.fn();
  const refreshHandles = vi.fn();
  const host: ILineEditorHost = { hideEditOverlays, refreshHandles };
  const editor = new LineEndLabelEditor(
    {
      viewport: {
        editable$: new BehaviorSubject(editable),
        zoomIn: vi.fn(),
        zoomOut: vi.fn(),
      } as never,
      engine: { getModelById: () => model } as never,
      vmEngine: { getVmById: () => vm } as never,
      history: { stopCapturing } as never,
    },
    { editing, host },
  );
  return {
    editor,
    data,
    updates,
    vmCalls,
    descriptors,
    editing,
    stopCapturing,
    hideEditOverlays,
    refreshHandles,
  };
}

describe('LineEndLabelEditor（docs/04-widgets-and-diagrams/uml-class-and-er.md / docs/03-render-and-interaction/text-and-editing.md）', () => {
  it('开 plain 会话：nodeKey、居中 getRect、11/11 样式、keep、隐藏 sprite', () => {
    const h = makeHarness();
    expect(h.editor.enterEndLabelEdit('l1', 'start')).toBe(true);
    const d = h.descriptors[0]!;
    expect(d.widgetId).toBe('l1');
    expect(d.kernel).toBe('plain');
    expect(d.nodeKey).toBe('startLabel');
    expect(d.emptyTextPolicy).toBe('keep');
    expect(d.getContent()).toBe('1');
    const anchor = endLabelAnchorOf(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      'start',
      LINE_END_LABEL_LINE_HEIGHT,
    );
    expect(d.getRect()).toEqual({
      x: anchor.x - END_LABEL_EDIT_MIN_WIDTH / 2,
      y: anchor.y - LINE_END_LABEL_LINE_HEIGHT / 2,
      width: END_LABEL_EDIT_MIN_WIDTH,
      height: LINE_END_LABEL_LINE_HEIGHT,
    });
    const style = d.style as { fontSize: number; lineHeightPx: number; textAlign: string };
    expect(style.fontSize).toBe(11);
    expect(style.lineHeightPx).toBe(LINE_END_LABEL_LINE_HEIGHT);
    expect(style.textAlign).toBe('center');
    expect(h.vmCalls).toEqual(['start']);
    expect(h.hideEditOverlays).toHaveBeenCalledTimes(1);
    expect(h.editor.editingWidgetId).toBe('l1');
  });

  it('onCommit：trim/截断写字段；空串写 undefined；同值跳过；写过才 stopCapturing', () => {
    const h = makeHarness();
    h.editor.enterEndLabelEdit('l1', 'start');
    const d = h.descriptors[0]!;
    d.onCommit('  0..*  ');
    expect(h.updates).toEqual([{ startLabel: '0..*' }]);
    d.onCommit('   ');
    expect(h.updates[1]).toEqual({ startLabel: undefined });
    const before = h.updates.length;
    d.onCommit('');
    expect(h.updates.length).toBe(before); // 已是空 → 同值跳过
    expect(h.stopCapturing).not.toHaveBeenCalled();
    d.onExit?.(true, { discarded: false });
    expect(h.stopCapturing).toHaveBeenCalledTimes(1);
    expect(h.vmCalls).toEqual(['start', 'null']);
    expect(h.refreshHandles).toHaveBeenCalledWith(['l1']);
  });

  it('Esc 丢弃：onExit discarded 不切撤销窗；exitEndLabelEdit(false) 转发 discard', () => {
    const h = makeHarness();
    h.editor.enterEndLabelEdit('l1', 'end');
    const d = h.descriptors[0]!;
    d.onExit?.(false, { discarded: true });
    expect(h.stopCapturing).not.toHaveBeenCalled();
    h.editor.exitEndLabelEdit(false);
    expect(h.editing.exitActive).toHaveBeenCalledWith({ discard: true });
  });

  it('Enter 提交；Cmd/Ctrl ± 缩放转发；普通键不消费', () => {
    const h = makeHarness();
    h.editor.enterEndLabelEdit('l1', 'start');
    const d = h.descriptors[0]!;
    const key = (over: Partial<KeyboardEvent>): boolean =>
      d.onPlainKeyDown?.({
        key: '',
        isComposing: false,
        preventDefault: vi.fn(),
        ...over,
      } as KeyboardEvent) ?? false;
    expect(key({ key: 'a' })).toBe(false);
    expect(key({ key: '=', metaKey: true })).toBe(true);
    expect(h.editing.exitActive).not.toHaveBeenCalled();
    expect(key({ key: 'Enter' })).toBe(true);
    expect(h.editing.exitActive).toHaveBeenCalled();
  });

  it('只读早退；非 LINE 早退', () => {
    const ro = makeHarness(false);
    expect(ro.editor.enterEndLabelEdit('l1', 'start')).toBe(false);
    expect(ro.descriptors).toHaveLength(0);
    const h = makeHarness();
    h.data.type = 'SHAPE';
    expect(h.editor.enterEndLabelEdit('l1', 'start')).toBe(false);
  });

  it('两端互斥：start/end 使用不同 nodeKey，连续 begin 由 EditingService 全局互斥', () => {
    const h = makeHarness();
    h.editor.enterEndLabelEdit('l1', 'start');
    h.editor.enterEndLabelEdit('l1', 'end');
    expect(h.descriptors.map((d) => d.nodeKey)).toEqual(['startLabel', 'endLabel']);
    expect(h.vmCalls).toEqual(['start', 'end']);
  });
});
