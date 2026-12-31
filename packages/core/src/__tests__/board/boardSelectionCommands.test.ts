import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { BoardSDK } from '../../board/boardSdk';
import type { IBoardServices } from '../../board/api/boardHost';

/** 全选/复写命令面（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：只读守卫、空画布 no-op、转发。 */

function makeSdk(editable = true) {
  const sdk = new BoardSDK();
  const setSelected = vi.fn();
  const duplicateSelected = vi.fn(() => ['copy-1']);
  const reset = vi.fn();
  const vms: Array<{ id: string }> = [];
  const selected$ = new BehaviorSubject<string[]>([]);
  const removeSelected = vi.fn();
  const services: Record<string, unknown> = {
    viewport: { editable$: new BehaviorSubject(editable) },
    vmEngine: { getAllVms: () => vms },
    selector: { setSelected, selected$, removeSelected },
    duplicate: { duplicateSelected, reset },
    history: { undo: vi.fn(), redo: vi.fn() },
    treeService: { isNodeFocused: () => false },
    editingService: { editingWidgetId: null, exitActive: vi.fn() },
  };
  sdk.services = services as unknown as IBoardServices;
  return { sdk, services, setSelected, selected$, removeSelected, duplicateSelected, reset, vms };
}

describe('BoardCommands 全选/复写', () => {
  it('全选：空画布 no-op；有件选中全部 id', () => {
    const h = makeSdk();
    h.sdk.commands.selectAll();
    expect(h.setSelected).not.toHaveBeenCalled();
    h.vms.push({ id: 'a' }, { id: 'b' });
    h.sdk.commands.selectAll();
    expect(h.setSelected).toHaveBeenCalledWith(['a', 'b']);
  });

  it('只读：全选不建选区、复写 no-op', () => {
    const h = makeSdk(false);
    h.vms.push({ id: 'a' });
    h.sdk.commands.selectAll();
    expect(h.setSelected).not.toHaveBeenCalled();
    expect(h.sdk.commands.duplicateSelected()).toEqual([]);
    expect(h.duplicateSelected).not.toHaveBeenCalled();
  });

  it('复写转发并返回副本 id', () => {
    const h = makeSdk();
    expect(h.sdk.commands.duplicateSelected()).toEqual(['copy-1']);
    expect(h.duplicateSelected).toHaveBeenCalledTimes(1);
  });

  it('编辑态删除：先 discard 退会话再删选中；非编辑目标不触发', () => {
    const h = makeSdk();
    const exitActive = vi.fn();
    h.services.editingService = { editingWidgetId: 'w1', exitActive };
    h.selected$.next(['w1']);

    h.sdk.commands.removeSelected();

    expect(exitActive).toHaveBeenCalledWith({ discard: true });
    expect(exitActive.mock.invocationCallOrder[0]!).toBeLessThan(
      h.removeSelected.mock.invocationCallOrder[0]!,
    );
    expect(h.removeSelected).toHaveBeenCalledTimes(1);

    h.selected$.next(['other']);
    h.sdk.commands.removeSelected();
    expect(exitActive).toHaveBeenCalledTimes(1);
    expect(h.removeSelected).toHaveBeenCalledTimes(2);
  });

  it('撤销/删除等非连拍命令重置智能等距记忆', () => {
    const h = makeSdk();
    h.sdk.commands.undo();
    h.sdk.commands.redo();
    h.sdk.commands.removeSelected();
    expect(h.reset).toHaveBeenCalledTimes(3);
  });
});
