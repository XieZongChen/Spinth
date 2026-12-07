import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { BoardSDK } from '../../app';

/** 全选/复写命令面（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：只读守卫、空画布 no-op、转发。 */

function makeSdk(editable = true) {
  const sdk = new BoardSDK();
  const w = sdk as unknown as Record<string, unknown>;
  const setSelected = vi.fn();
  const duplicateSelected = vi.fn(() => ['copy-1']);
  const reset = vi.fn();
  const vms: Array<{ id: string }> = [];
  w.viewport = { editable$: new BehaviorSubject(editable) };
  w.vmEngine = { getAllVms: () => vms };
  w.selector = {
    setSelected,
    selected$: new BehaviorSubject<string[]>([]),
    removeSelected: vi.fn(),
  };
  w.duplicate = { duplicateSelected, reset };
  w.history = { undo: vi.fn(), redo: vi.fn() };
  return { sdk, setSelected, duplicateSelected, reset, vms };
}

describe('BoardCommands 全选/复写', () => {
  it('全选：空画布 no-op；有件选中全部 id', () => {
    const h = makeSdk();
    h.sdk.selectAll();
    expect(h.setSelected).not.toHaveBeenCalled();
    h.vms.push({ id: 'a' }, { id: 'b' });
    h.sdk.selectAll();
    expect(h.setSelected).toHaveBeenCalledWith(['a', 'b']);
  });

  it('只读：全选不建选区、复写 no-op', () => {
    const h = makeSdk(false);
    h.vms.push({ id: 'a' });
    h.sdk.selectAll();
    expect(h.setSelected).not.toHaveBeenCalled();
    expect(h.sdk.duplicateSelected()).toEqual([]);
    expect(h.duplicateSelected).not.toHaveBeenCalled();
  });

  it('复写转发并返回副本 id', () => {
    const h = makeSdk();
    expect(h.sdk.duplicateSelected()).toEqual(['copy-1']);
    expect(h.duplicateSelected).toHaveBeenCalledTimes(1);
  });

  it('撤销/删除等非连拍命令重置智能等距记忆', () => {
    const h = makeSdk();
    h.sdk.undo();
    h.sdk.redo();
    h.sdk.removeSelected();
    expect(h.reset).toHaveBeenCalledTimes(3);
  });
});
