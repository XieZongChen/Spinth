// @vitest-environment jsdom
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { CompartmentEditor } from '../../../widgets/compartment/compartmentEditor';
import {
  HEADER_TEXT_H,
  SECTION_LINE_H,
  layoutCompartment,
} from '../../../widgets/compartment/compartmentLayout';
import type { IEditSessionDescriptor, IEditingService } from '../../../types';

function makeHarness(editable = true) {
  const data: Record<string, unknown> = {
    id: 'c1',
    type: 'COMPARTMENT',
    zOrder: 'a0',
    variant: 'class',
    header: 'User',
    sections: ['- id', '+ save()'],
    color: '#ffffff',
    borderColor: '#1f2937',
    borderWidth: 1.5,
    x: 10,
    y: 20,
    width: 200,
    height: 132,
  };
  const updates: Array<Record<string, unknown>> = [];
  const rects: Array<Record<string, unknown>> = [];
  const model = {
    toJSON: () => ({ ...data }),
    update: (patch: Record<string, unknown>) => {
      updates.push(patch);
      Object.assign(data, patch);
    },
    updateRect: (rect: Record<string, unknown>) => rects.push(rect),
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
  const parts: Array<'header' | number | null> = [];
  const vm = { setEditingPart: (p: 'header' | number | null) => parts.push(p) };
  const reflow = vi.fn();
  const stopCapturing = vi.fn();
  const editor = new CompartmentEditor(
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
    { editing, reflow },
  );
  return { editor, data, updates, rects, descriptors, editing, parts, reflow, stopCapturing };
}

describe('CompartmentEditor（docs/04-widgets-and-diagrams/uml-class-and-er.md）', () => {
  it('header：nodeKey / getRect / getContent / Enter 单行提交', () => {
    const h = makeHarness();
    expect(h.editor.enterPartEdit('c1', 'header')).toBe(true);
    const d = h.descriptors[0]!;
    expect(d.kernel).toBe('plain');
    expect(d.nodeKey).toBe('header');
    expect(d.getContent()).toBe('User');
    const expectRect = layoutCompartment(h.data as never, 200, 132).headerTextRect;
    expect(d.getRect()).toEqual({
      x: 10 + expectRect.x,
      y: 20 + expectRect.y,
      width: expectRect.width,
      height: expectRect.height,
    });
    expect((d.style as { background: string }).background).toBe('transparent');
    expect(d.emptyTextPolicy).toBe('keep');
    d.onCommit('Account');
    expect(h.updates).toEqual([{ header: 'Account' }]);
    expect(h.reflow).toHaveBeenCalledWith('c1');
    const key = (over: Partial<KeyboardEvent>): boolean =>
      d.onPlainKeyDown?.({
        key: '',
        isComposing: false,
        preventDefault: vi.fn(),
        ...over,
      } as KeyboardEvent) ?? false;
    expect(key({ key: 'Enter' })).toBe(true);
    expect(h.editing.exitActive).toHaveBeenCalled();
    d.onExit?.(true, { discarded: false });
    expect(h.stopCapturing).toHaveBeenCalledTimes(1);
    expect(h.parts).toEqual(['header', null]);
  });

  it('section：多行 nodeKey / Enter 换行 / Cmd+Enter 提交 / 空栏 keep', () => {
    const h = makeHarness();
    expect(h.editor.enterPartEdit('c1', 0)).toBe(true);
    const d = h.descriptors[0]!;
    expect(d.nodeKey).toBe('section:0');
    expect(d.getContent()).toBe('- id');
    const sectionRect = layoutCompartment(h.data as never, 200, 132).sectionRects[0]!;
    expect(d.getRect()).toEqual({
      x: 10 + sectionRect.x + 2,
      y: 20 + sectionRect.y,
      width: sectionRect.width - 4,
      height: sectionRect.height,
    });
    const sectionStyle = d.style as { background: string; paddingX: number };
    expect(sectionStyle.background).toBe('transparent');
    expect(sectionStyle.paddingX).toBe(6);
    // 2px 内缩 + 6px padding 与画布原 8px 起点同值
    expect(d.getRect().x + sectionStyle.paddingX).toBe(10 + sectionRect.x + 8);
    d.onCommit('- id\n- name');
    expect(h.updates[0]).toEqual({ sections: ['- id\n- name', '+ save()'] });
    const key = (over: Partial<KeyboardEvent>): boolean =>
      d.onPlainKeyDown?.({
        key: '',
        isComposing: false,
        preventDefault: vi.fn(),
        ...over,
      } as KeyboardEvent) ?? false;
    expect(key({ key: 'Enter' })).toBe(false);
    expect(key({ key: 'Enter', metaKey: true })).toBe(true);
    expect(h.editing.exitActive).toHaveBeenCalled();
    d.onCommit('   ');
    expect(h.updates[1]).toEqual({ sections: ['   ', '+ save()'] });
  });

  it('Esc 丢弃不切撤销窗；onExit 只恢复编辑态', () => {
    const h = makeHarness();
    h.editor.enterPartEdit('c1', 'header');
    const d = h.descriptors[0]!;
    d.onExit?.(false, { discarded: true });
    expect(h.stopCapturing).not.toHaveBeenCalled();
    h.editor.exitPartEdit(false);
    expect(h.editing.exitActive).toHaveBeenCalledWith({ discard: true });
  });

  it('只读早退；非 COMPARTMENT 早退', () => {
    const ro = makeHarness(false);
    expect(ro.editor.enterPartEdit('c1', 'header')).toBe(false);
    expect(ro.descriptors).toHaveLength(0);
    const h = makeHarness();
    h.data.type = 'SHAPE';
    expect(h.editor.enterPartEdit('c1', 'header')).toBe(false);
  });

  it('header 与 section 不同 nodeKey；样式字号/行高同源', () => {
    const h = makeHarness();
    h.editor.enterPartEdit('c1', 'header');
    h.editor.enterPartEdit('c1', 1);
    expect(h.descriptors.map((d) => d.nodeKey)).toEqual(['header', 'section:1']);
    const headerStyle = h.descriptors[0]!.style as {
      fontSize: number;
      lineHeightPx: number;
      maxWidth: number;
      background: string;
      paddingX: number;
    };
    const sectionStyle = h.descriptors[1]!.style as {
      fontSize: number;
      lineHeightPx: number;
      maxWidth: number;
      background: string;
      paddingX: number;
    };
    expect(headerStyle.fontSize).toBe(13);
    expect(headerStyle.lineHeightPx).toBe(HEADER_TEXT_H);
    expect(sectionStyle.fontSize).toBe(12);
    expect(sectionStyle.lineHeightPx).toBe(SECTION_LINE_H);
    // 整栏宽（border-box 已含 padding，不再 -16 双扣）
    expect(headerStyle.maxWidth).toBe(200);
    expect(sectionStyle.maxWidth).toBe(200);
    expect(headerStyle.background).toBe('transparent');
    expect(sectionStyle.background).toBe('transparent');
    expect(headerStyle.paddingX).toBe(0);
    expect(sectionStyle.paddingX).toBe(6);
  });
});
