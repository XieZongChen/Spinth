// @vitest-environment jsdom
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { FrameTitleEditor } from '../../../widgets/frame/frameTitleEditor';
import type { IEditSessionDescriptor, IEditingService } from '../../../types';
import { FRAME_TITLE_LINE_HEIGHT } from '../../../widgets/frame/frameGeometry';
import { clampSingleLineLabel } from '../../../platform/textEngine/labelText';

/** 容器标题 plain 编辑会话（docs/04-widgets-and-diagrams/containers-and-frames.md）：descriptor 语义、
 *  同值跳过、空标题 keep、Enter 恒提交、只读早退、写过才切撤销项。
 *  symbolEdit.test 同款桩法：editing 桩捕获 descriptor 直驱回调。 */

function makeHarness(editable = true) {
  const data: Record<string, unknown> = {
    id: 'f1',
    type: 'FRAME',
    zOrder: 'a0',
    title: '审批',
    color: '#ffffff',
    x: 100,
    y: 50,
    width: 320,
    height: 220,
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
    id: 'f1',
    type: 'FRAME',
    setTitleEditing: (on: boolean) => vmCalls.push(on ? 'enter' : 'exit'),
    setEditingLane: (index: number | null) =>
      vmCalls.push(index === null ? 'lane:exit' : `lane:${index}`),
  };
  let descriptor: IEditSessionDescriptor | null = null;
  const editing: IEditingService = {
    begin: (d) => {
      descriptor = d;
      d.onEnter?.(); // 真实 EditingService 语义：开会话即进编辑
    },
    exitActive: vi.fn(),
    editingWidgetId: null,
    activeKernel: null,
    richAttachPending: false,
    session$: { subscribe: () => ({ unsubscribe: () => {} }) } as never,
  };
  const stopCapturing = vi.fn();
  const editor = new FrameTitleEditor(
    { editable$: new BehaviorSubject(editable), zoomIn: vi.fn(), zoomOut: vi.fn() } as never,
    { getModelById: () => model } as never,
    { getVmById: () => vm } as never,
    { stopCapturing } as never,
    editing,
  );
  return {
    editor,
    data,
    updates,
    vmCalls,
    stopCapturing,
    exitActive: editing.exitActive,
    getDescriptor: () => descriptor,
  };
}

describe('FrameTitleEditor（§4.10）', () => {
  it('开 plain 会话：descriptor 声明正确（getRect 世界坐标、单行样式、keep、进编辑清画布标题）', () => {
    const h = makeHarness();
    expect(h.editor.enterTitleEdit('f1')).toBe(true);
    const d = h.getDescriptor()!;
    expect(d.widgetId).toBe('f1');
    expect(d.kernel).toBe('plain');
    expect(d.nodeKey).toBe('title');
    expect(d.emptyTextPolicy).toBe('keep');
    expect(d.getContent()).toBe('审批');
    // 标题文字区（世界）：top 带内 INSET 19 + 垂直居中 (28-18)/2 = 5 → y = 50+5
    expect(d.getRect()).toEqual({ x: 119, y: 55, width: 291, height: 18 });
    const style = d.style as {
      fontSize: number;
      lineHeightPx: number;
      color: string;
      background: string;
      fontWeight: string;
    };
    expect(style.fontSize).toBe(13);
    expect(style.lineHeightPx).toBe(FRAME_TITLE_LINE_HEIGHT);
    expect(style.color).toBe('#333333'); // 白带自适应深字
    // 底层标题已隐藏：透明底透出 PIXI 标题带；字重对齐 PIXI 'normal'
    expect(style.background).toBe('transparent');
    expect(style.fontWeight).toBe('400');
    expect(h.vmCalls).toEqual(['enter']); // onEnter 清画布标题（编辑器独占）
    expect(h.editor.editingWidgetId).toBe('f1');
  });

  it('left 侧 getRect：表头列垂直居中同源', () => {
    const h = makeHarness();
    h.data.headerSide = 'left';
    h.editor.enterTitleEdit('f1');
    const d = h.getDescriptor()!;
    // (220-18)/2 = 101 → y = 50+101；x = 100+19；宽 112-29 = 83
    expect(d.getRect()).toEqual({ x: 119, y: 151, width: 83, height: 18 });
  });

  it('多泳道池标题 getRect：poolTitleRect（88 列宽）+ d.x/d.y', () => {
    const h = makeHarness();
    h.data.headerSide = 'left';
    h.data.lanes = ['销售', '财务'];
    expect(h.editor.enterTitleEdit('f1')).toBe(true);
    const d = h.getDescriptor()!;
    expect(d.nodeKey).toBe('title');
    expect(d.getRect()).toEqual({ x: 110, y: 151, width: 68, height: 18 });
    expect((d.style as { maxWidth: number }).maxWidth).toBe(68);
  });

  it('泳道标题：world 命中第 2 道 → lane:1，getRect 加非原点 d.x/d.y', () => {
    const h = makeHarness();
    h.data.headerSide = 'left';
    h.data.lanes = ['销售', '财务'];
    expect(h.editor.enterTitleEdit('f1', { x: 200, y: 200 })).toBe(true);
    const d = h.getDescriptor()!;
    expect(d.nodeKey).toBe('lane:1');
    expect(d.getContent()).toBe('财务');
    // 世界：x=100+88+10, y=50+110+(110-18)/2；宽 88-20
    expect(d.getRect()).toEqual({ x: 198, y: 206, width: 68, height: 18 });
    expect(h.vmCalls).toEqual(['lane:1']);
  });

  it('180px 高泳道表头：单行编辑盒垂直居中，高为 FRAME_TITLE_LINE_HEIGHT', () => {
    const h = makeHarness();
    h.data.headerSide = 'left';
    h.data.height = 360;
    h.data.lanes = ['销售', '财务'];
    expect(h.editor.enterLaneEdit('f1', 0)).toBe(true);
    expect(h.getDescriptor()!.getRect()).toEqual({
      x: 198,
      y: 50 + (180 - FRAME_TITLE_LINE_HEIGHT) / 2,
      width: 68,
      height: FRAME_TITLE_LINE_HEIGHT,
    });
  });

  it('泳道标题提交：只改该道、同值跳过、退出切一次撤销窗', () => {
    const h = makeHarness();
    h.data.headerSide = 'left';
    h.data.lanes = ['销售', '财务'];
    h.editor.enterTitleEdit('f1', { x: 200, y: 200 });
    const d = h.getDescriptor()!;
    d.onCommit('财务');
    expect(h.updates).toEqual([]);
    d.onCommit('财务二');
    expect(h.updates).toEqual([{ lanes: ['销售', '财务二'] }]);
    d.onExit?.(false, { discarded: false });
    expect(h.stopCapturing).toHaveBeenCalledTimes(1);
    expect(h.vmCalls).toEqual(['lane:1', 'lane:exit']);
  });

  it('泳道标题超长/含换行：clampSingleLineLabel 清洗后落库，不抛 ZodError', () => {
    const h = makeHarness();
    h.data.headerSide = 'left';
    h.data.lanes = ['销售', '财务'];
    h.editor.enterTitleEdit('f1', { x: 200, y: 200 });
    const d = h.getDescriptor()!;
    const raw = '第一行\n第二行' + 'x'.repeat(80);
    const clean = clampSingleLineLabel(raw, 64);
    expect(() => d.onCommit(raw)).not.toThrow();
    expect(h.updates.at(-1)).toEqual({ lanes: ['销售', clean] });
    expect(clean).not.toContain('\n');
    expect(clean).toHaveLength(64);
  });

  it('泳道标题 Esc 丢弃：不落库不切撤销窗；world 在 body 仍走池标题', () => {
    const h = makeHarness();
    h.data.headerSide = 'left';
    h.data.lanes = ['销售', '财务'];
    h.editor.enterTitleEdit('f1', { x: 200, y: 200 });
    const d = h.getDescriptor()!;
    d.onExit?.(true, { discarded: true });
    expect(h.updates).toEqual([]);
    expect(h.stopCapturing).not.toHaveBeenCalled();
    expect(h.vmCalls).toEqual(['lane:1', 'lane:exit']);

    const h2 = makeHarness();
    h2.data.headerSide = 'left';
    h2.data.lanes = ['销售', '财务'];
    expect(h2.editor.enterTitleEdit('f1', { x: 350, y: 200 })).toBe(true);
    expect(h2.getDescriptor()!.nodeKey).toBe('title');
  });

  it('泳道编辑只读早退 / 索引越界拒绝', () => {
    const ro = makeHarness(false);
    ro.data.headerSide = 'left';
    ro.data.lanes = ['销售', '财务'];
    expect(ro.editor.enterTitleEdit('f1', { x: 200, y: 200 })).toBe(false);
    expect(ro.getDescriptor()).toBeNull();
    const h = makeHarness();
    h.data.headerSide = 'left';
    h.data.lanes = ['销售', '财务'];
    expect(h.editor.enterLaneEdit('f1', 5)).toBe(false);
    expect(h.getDescriptor()).toBeNull();
  });

  it('onCommit：同值跳过；真变更 update({title}) 并标记写过（onExit 才切窗）', () => {
    const h = makeHarness();
    h.editor.enterTitleEdit('f1');
    const d = h.getDescriptor()!;
    d.onCommit('审批'); // 同值
    expect(h.updates).toEqual([]);
    d.onCommit('跨职能审批');
    expect(h.updates).toEqual([{ title: '跨职能审批' }]);
    // 未退出不 stopCapturing
    expect(h.stopCapturing).not.toHaveBeenCalled();
    d.onExit?.(false, { discarded: false });
    expect(h.stopCapturing).toHaveBeenCalledTimes(1); // 一次编辑一步 undo
    expect(h.vmCalls).toEqual(['enter', 'exit']); // 退出恢复画布标题
  });

  it('onExit 未写过不切窗；discarded（Esc）不 stopCapturing', () => {
    const h = makeHarness();
    h.editor.enterTitleEdit('f1');
    const d = h.getDescriptor()!;
    d.onExit?.(false, { discarded: false });
    expect(h.stopCapturing).not.toHaveBeenCalled();

    h.editor.enterTitleEdit('f1');
    const d2 = h.getDescriptor()!;
    d2.onCommit('新标题');
    d2.onExit?.(true, { discarded: true }); // Esc 丢弃
    expect(h.stopCapturing).not.toHaveBeenCalled();
  });

  it('onPlainKeyDown：Enter（含 Shift）恒提交返回 true；IME 合成不抢键', () => {
    const h = makeHarness();
    h.editor.enterTitleEdit('f1');
    const d = h.getDescriptor()!;
    const kd = d.onPlainKeyDown!;
    expect(h.exitActive).not.toHaveBeenCalled();
    expect(kd({ key: 'Enter', preventDefault: () => {} } as never)).toBe(true);
    expect(h.exitActive).toHaveBeenCalledTimes(1);
    expect(kd({ key: 'Enter', shiftKey: true, preventDefault: () => {} } as never)).toBe(true); // 单行：Shift+Enter 也是提交
    expect(kd({ key: 'Enter', isComposing: true, preventDefault: () => {} } as never)).toBe(false); // IME 不抢
    expect(kd({ key: 'a', preventDefault: () => {} } as never)).toBe(false); // 其余放行
  });

  it('只读早退：editable=false 不开会话', () => {
    const h = makeHarness(false);
    expect(h.editor.enterTitleEdit('f1')).toBe(false);
    expect(h.editor.isEditing).toBe(false);
    expect(h.getDescriptor()).toBeNull();
  });

  it('editingService null（未组装）与非容器 id：静默 no-op / 拒绝', () => {
    const editor = new FrameTitleEditor(
      { editable$: new BehaviorSubject(true) } as never,
      { getModelById: () => null } as never,
      { getVmById: () => undefined } as never,
      { stopCapturing: vi.fn() } as never,
      null,
    );
    expect(editor.enterTitleEdit('f1')).toBe(false);
    const h = makeHarness();
    h.data.type = 'SHAPE';
    expect(h.editor.enterTitleEdit('f1')).toBe(false);
  });
});
