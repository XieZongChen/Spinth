// @vitest-environment jsdom
// 回归：docs/03-render-and-interaction/text-and-editing.md 三态契约「Esc / 点击外部退出编辑」——点外退出布线曾缺失（验收发现）
import { describe, it, expect, vi, afterEach } from 'vitest';
import { BehaviorSubject } from 'rxjs';
import { RichTextEditor } from '../../../platform/textEngine/richTextEditor';
import type { IViewportService } from '../../../types';
import { CANVAS_FONT_MONO } from '../../../common/font';

function fakeViewport(scale = 1): IViewportService {
  return {
    vpScale$: new BehaviorSubject(scale),
    vpBounds$: new BehaviorSubject({ x: 0, y: 0, width: 800, height: 600 }),
    toScreen: (p: { x: number; y: number }) => ({ x: p.x, y: p.y }),
    worldToClient: (p: { x: number; y: number }) => ({ x: p.x, y: p.y }),
  } as unknown as IViewportService;
}

function fakeCallbacks() {
  return { onUpdate: vi.fn(), onUndo: vi.fn(), onRedo: vi.fn(), onExit: vi.fn() };
}

function pointerDownOn(el: Element): void {
  el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
}

/** 编辑器根 DOM（容器 #spinth-text-layer 的唯一子节点；dom 字段为私有） */
function editorDom(): HTMLElement {
  const dom = document.querySelector<HTMLElement>('#spinth-text-layer > div');
  if (!dom) throw new Error('editor dom not mounted');
  return dom;
}

/** ProseMirror 内容节点（真实 keydown 目标；父容器冒泡会晚于 PM 拆段） */
function proseMirror(): HTMLElement {
  const el = editorDom().querySelector<HTMLElement>('.ProseMirror');
  if (!el) throw new Error('prosemirror not mounted');
  return el;
}

afterEach(() => {
  document.getElementById('spinth-text-layer')?.remove();
});

describe('RichTextEditor 内联格式（ActionBar 保活）', () => {
  it('ActionBar 内 pointerdown 不退出编辑', async () => {
    const cb = fakeCallbacks();
    const ed = new RichTextEditor(fakeViewport(), cb);
    ed.attachAndRemember({ x: 10, y: 10, width: 200, height: 40 }, '<p>hi</p>', 'edit', {
      fontSize: 16,
      color: '#333333',
      lineHeight: 1.5,
    });
    await vi.waitFor(() => expect(ed.editor.isEditable).toBe(true));
    const bar = document.createElement('div');
    bar.setAttribute('data-spinth-action-bar', '');
    document.body.appendChild(bar);
    pointerDownOn(bar);
    expect(cb.onExit).not.toHaveBeenCalled();
    bar.remove();
    ed.dispose();
  });

  it('toggleMark 产出 u/s/ul，getFormatState 同步五态并广播', async () => {
    const onFormatChange = vi.fn();
    const ed = new RichTextEditor(fakeViewport(), { ...fakeCallbacks(), onFormatChange });
    ed.attachAndRemember({ x: 0, y: 0, width: 200, height: 40 }, '<p>hello</p>', 'edit', {
      fontSize: 16,
      color: '#333333',
      lineHeight: 1.5,
    });
    await vi.waitFor(() => expect(ed.editor.isEditable).toBe(true));
    ed.editor.commands.selectAll();
    ed.toggleMark('bold');
    ed.toggleMark('italic');
    ed.toggleMark('underline');
    ed.toggleMark('strike');
    expect(ed.getHTML()).toContain('<strong>');
    expect(ed.getHTML()).toContain('<em>');
    expect(ed.getHTML()).toContain('<u>');
    expect(ed.getHTML()).toContain('<s>');
    expect(ed.getFormatState()).toMatchObject({
      bold: true,
      italic: true,
      underline: true,
      strike: true,
    });
    expect(onFormatChange).toHaveBeenCalled();
    ed.editor.commands.selectAll();
    ed.toggleMark('bulletList');
    expect(ed.getHTML()).toContain('<ul>');
    ed.dispose();
  });

  it('toggleMark(bulletList) 同步 state/广播 true，再次 toggle 恢复 false', async () => {
    const onFormatChange = vi.fn();
    const ed = new RichTextEditor(fakeViewport(), { ...fakeCallbacks(), onFormatChange });
    ed.attachAndRemember({ x: 0, y: 0, width: 200, height: 40 }, '<p>hello</p>', 'edit', {
      fontSize: 16,
      color: '#333333',
      lineHeight: 1.5,
    });
    await vi.waitFor(() => expect(ed.editor.isEditable).toBe(true));
    ed.toggleMark('bulletList');
    expect(ed.getHTML()).toContain('<ul>');
    expect(ed.getFormatState().bulletList).toBe(true);
    expect(onFormatChange).toHaveBeenLastCalledWith(expect.objectContaining({ bulletList: true }));
    ed.toggleMark('bulletList');
    expect(ed.getHTML()).not.toContain('<ul>');
    expect(ed.getFormatState().bulletList).toBe(false);
    expect(onFormatChange).toHaveBeenLastCalledWith(expect.objectContaining({ bulletList: false }));
    ed.dispose();
  });
});

describe('单行控件（SYMBOL）：ProseMirror 层拦截 Enter / Shift+Enter', () => {
  it('Enter 与 Shift+Enter 均提交退出，HTML 保持单段且 onUpdate 无脏内容', async () => {
    const cb = fakeCallbacks();
    const ed = new RichTextEditor(fakeViewport(), cb);
    ed.attachAndRemember({ x: 0, y: 0, width: 100, height: 20 }, '<p>hello</p>', 'edit', {
      fontSize: 16,
      color: '#333333',
      lineHeight: 1.5,
      singleLine: true,
    });
    await vi.waitFor(() => expect(ed.editor.isEditable).toBe(true));

    proseMirror().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(cb.onExit).toHaveBeenCalledTimes(1);
    expect(ed.getHTML()).toBe('<p>hello</p>');
    expect(ed.getHTML()).not.toContain('<br');
    expect(ed.getHTML()).not.toContain('</p><p>');

    cb.onExit.mockClear();
    proseMirror().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }),
    );
    expect(cb.onExit).toHaveBeenCalledTimes(1);
    expect(ed.getHTML()).toBe('<p>hello</p>');
    for (const call of cb.onUpdate.mock.calls) {
      expect(String(call[0])).not.toMatch(/<br|<\/p><p>/);
    }
    ed.dispose();

    const cb2 = fakeCallbacks();
    const ed2 = new RichTextEditor(fakeViewport(), cb2);
    ed2.attachAndRemember({ x: 0, y: 0, width: 100, height: 20 }, '<p>hello</p>', 'edit', {
      fontSize: 16,
      color: '#333333',
      lineHeight: 1.5,
    });
    await vi.waitFor(() => expect(ed2.editor.isEditable).toBe(true));
    proseMirror().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(cb2.onExit).not.toHaveBeenCalled();
    ed2.dispose();
  });
});

describe('几何重定位保留选区（move/syncTransform 不回灌内容）', () => {
  it('cursor:end 初始落末尾；move/vpScale 重放后选区仍在中间', async () => {
    const cb = fakeCallbacks();
    const vp = fakeViewport();
    const ed = new RichTextEditor(vp, cb);
    ed.attachAndRemember({ x: 0, y: 0, width: 200, height: 40 }, '<p>hello world</p>', 'edit', {
      fontSize: 16,
      color: '#333333',
      lineHeight: 1.5,
      cursor: 'end',
    });
    await vi.waitFor(() => expect(ed.editor.isEditable).toBe(true));
    expect(ed.editor.state.selection.from).toBe(12); // text 11 字 + 段首位置 1

    ed.editor.commands.setTextSelection(3);
    ed.move({ x: 10, y: 0, width: 200, height: 40 });
    expect(ed.editor.state.selection.from).toBe(3);

    (vp.vpScale$ as unknown as { next(v: number): void }).next(2);
    expect(ed.editor.state.selection.from).toBe(3);

    // 显式内容重放仍按 cursor 语义落末尾
    ed.attachAndRemember({ x: 10, y: 0, width: 200, height: 40 }, '<p>hello world</p>', 'edit', {
      fontSize: 16,
      color: '#333333',
      lineHeight: 1.5,
      cursor: 'end',
    });
    expect(ed.editor.state.selection.from).toBe(12);
    ed.dispose();
  });
});

describe('RichTextEditor 点外退出（onExit 布线）', () => {
  it('edit 态：点击编辑器外部触发 onExit，点击编辑器内部不触发', async () => {
    const cb = fakeCallbacks();
    const ed = new RichTextEditor(fakeViewport(), cb);
    ed.attachAndRemember({ x: 10, y: 10, width: 200, height: 40 }, '<p>hi</p>', 'edit', {
      fontSize: 16,
      color: '#333333',
      lineHeight: 1.5,
    });
    await vi.waitFor(() => expect(ed.editor.isEditable).toBe(true));

    pointerDownOn(document.body);
    expect(cb.onExit).toHaveBeenCalledTimes(1);

    cb.onExit.mockClear();
    pointerDownOn(editorDom());
    expect(cb.onExit).not.toHaveBeenCalled();

    ed.dispose();
  });

  it('select 态（DOM 透明只承接键盘）：点外不触发 onExit', async () => {
    const cb = fakeCallbacks();
    const ed = new RichTextEditor(fakeViewport(), cb);
    ed.attachAndRemember({ x: 0, y: 0, width: 100, height: 20 }, '<p>x</p>', 'select', {
      fontSize: 16,
      color: '#333333',
      lineHeight: 1.5,
    });
    await vi.waitFor(() => expect(ed.editor.isEditable).toBe(false));

    pointerDownOn(document.body);
    expect(cb.onExit).not.toHaveBeenCalled();

    ed.dispose();
  });

  it('preview 态（未 attach / 已 detach）：点外不触发 onExit', () => {
    const cb = fakeCallbacks();
    const ed = new RichTextEditor(fakeViewport(), cb);
    pointerDownOn(document.body);
    expect(cb.onExit).not.toHaveBeenCalled();

    ed.attachAndRemember({ x: 0, y: 0, width: 100, height: 20 }, '<p>x</p>', 'edit', {
      fontSize: 16,
      color: '#333333',
      lineHeight: 1.5,
    });
    ed.detach();
    pointerDownOn(document.body);
    expect(cb.onExit).not.toHaveBeenCalled();

    ed.dispose();
  });

  it('attach 的 fontFamily 显式写到编辑器 DOM；缺省回到 sans', async () => {
    const cb = fakeCallbacks();
    const ed = new RichTextEditor(fakeViewport(), cb);
    ed.attachAndRemember({ x: 0, y: 0, width: 100, height: 20 }, '<p>x</p>', 'select', {
      fontSize: 16,
      color: '#333333',
      lineHeight: 1.5,
      fontFamily: CANVAS_FONT_MONO,
    });
    await vi.waitFor(() => expect(editorDom().style.fontFamily).toContain('ui-monospace'));
    ed.attachAndRemember({ x: 0, y: 0, width: 100, height: 20 }, '<p>x</p>', 'select', {
      fontSize: 16,
      color: '#333333',
      lineHeight: 1.5,
    });
    expect(editorDom().style.fontFamily).toContain('Nunito Variable');
    ed.dispose();
  });

  it('dispose 后移除 document 监听', async () => {
    const cb = fakeCallbacks();
    const ed = new RichTextEditor(fakeViewport(), cb);
    ed.attachAndRemember({ x: 0, y: 0, width: 100, height: 20 }, '<p>x</p>', 'edit', {
      fontSize: 16,
      color: '#333333',
      lineHeight: 1.5,
    });
    await vi.waitFor(() => expect(ed.editor.isEditable).toBe(true));
    ed.dispose();

    pointerDownOn(document.body);
    expect(cb.onExit).not.toHaveBeenCalled();
  });
});
describe('画布缩放下的世界尺寸（transform 承载 scale，width/height 不二次乘）', () => {
  it.each([0.5, 1, 2])(
    'vpScale=%s：style.width/height 等于世界宽高，box-sizing=border-box',
    async (s) => {
      const cb = fakeCallbacks();
      const ed = new RichTextEditor(fakeViewport(s), cb);
      ed.attachAndRemember({ x: 10, y: 20, width: 200, height: 40 }, '<p>x</p>', 'edit', {
        fontSize: 16,
        color: '#333333',
        lineHeight: 1.5,
        heightMode: 'fixed',
      });
      const dom = editorDom();
      expect(dom.style.width).toBe('200px');
      expect(dom.style.height).toBe('40px');
      expect(dom.style.boxSizing).toBe('border-box');
      expect(dom.style.transform).toContain(`scale(${s})`);
      ed.dispose();
    },
  );
});
