// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject } from 'rxjs';
import { ClipboardService } from '../../../platform/clipboard/clipboardService';

/** 加载窗口剪贴板闸门（R1）：所有入口 no-op，不建件、不改 buffer/clipboard */
describe('ClipboardService 加载窗口闸门', () => {
  function makeSvc(pending: boolean) {
    const engine = {
      removeByIds: vi.fn(),
      getModelById: vi.fn(() => ({
        toJSON: () => ({ id: 'w1', type: 'SHAPE' }),
      })),
    };
    const vmEngine = {
      getVmById: vi.fn(() => ({ getBounds: () => ({ x: 0, y: 0, width: 1, height: 1 }) })),
    };
    const selector = { selected$: new BehaviorSubject(['w1']), setSelected: vi.fn() };
    const viewport = { editable$: new BehaviorSubject(true) };
    const history = { stopCapturing: vi.fn() };
    const svc = new ClipboardService(
      {
        engine: engine as never,
        vmEngine: vmEngine as never,
        selector: selector as never,
        viewport: viewport as never,
        history: history as never,
      },
      { isEditInputPending: () => pending },
    );
    return { svc, engine, selector, history };
  }

  const clipboardEvent = (target: EventTarget = document.body): ClipboardEvent =>
    ({
      target,
      preventDefault: vi.fn(),
      clipboardData: {
        setData: vi.fn(),
        getData: vi.fn(() => ''),
        files: [],
      },
    }) as unknown as ClipboardEvent;

  it('pending：copy/cut/paste 直接返回，不写剪贴板、不删件', () => {
    const h = makeSvc(true);
    const copy = clipboardEvent();
    (h.svc as unknown as { handleCopy: (e: ClipboardEvent, cut: boolean) => void }).handleCopy(
      copy,
      false,
    );
    const cut = clipboardEvent();
    (h.svc as unknown as { handleCopy: (e: ClipboardEvent, cut: boolean) => void }).handleCopy(
      cut,
      true,
    );
    const paste = clipboardEvent();
    (h.svc as unknown as { handlePaste: (e: ClipboardEvent) => void }).handlePaste(paste);
    expect(copy.clipboardData?.setData).not.toHaveBeenCalled();
    expect(paste.preventDefault).not.toHaveBeenCalled();
    expect(h.engine.removeByIds).not.toHaveBeenCalled();
    expect(h.selector.setSelected).not.toHaveBeenCalled();
    expect(h.svc.hasBuffer).toBe(false);
  });

  it('pending：pasteAt / copySelected 也 no-op', async () => {
    const h = makeSvc(true);
    h.svc.pasteAt({ x: 10, y: 20 });
    await h.svc.copySelected(true);
    expect(h.engine.removeByIds).not.toHaveBeenCalled();
    expect(h.history.stopCapturing).not.toHaveBeenCalled();
    expect(h.svc.hasBuffer).toBe(false);
  });

  it('非 pending：copy 恢复原有行为（对照，防过度拦截）', () => {
    const h = makeSvc(false);
    const copy = clipboardEvent();
    (h.svc as unknown as { handleCopy: (e: ClipboardEvent, cut: boolean) => void }).handleCopy(
      copy,
      false,
    );
    expect(copy.clipboardData?.setData).toHaveBeenCalled();
    expect(h.svc.hasBuffer).toBe(true);
  });
});
