// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { BoardSDK } from '../../board/boardSdk';

/**
 * 命令层只读守卫 + dispose 幂等（Board.tsx StrictMode
 * 双挂载双调 dispose 的真实场景）与 LifetimeScope LIFO 托管验证。
 */
describe('BoardSDK 命令层守卫与 dispose 幂等', () => {
  it('editable=false：写命令 no-op（引擎/服务零触碰）', () => {
    const sdk = new BoardSDK();
    const w = sdk as unknown as Record<string, unknown>;
    const undo = vi.fn();
    const removeSelected = vi.fn();
    const apply = vi.fn();
    w.viewport = { editable$: { value: false } };
    w.history = { undo, redo: vi.fn() };
    w.selector = { removeSelected };
    w.layer = { apply };
    w.treeService = { isNodeFocused: () => false };
    sdk.commands.undo();
    sdk.commands.redo();
    sdk.commands.removeSelected();
    sdk.commands.bringToFront();
    sdk.commands.mindAddChild();
    expect(undo).not.toHaveBeenCalled();
    expect(removeSelected).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
  });

  it('dispose 二次调用不崩（StrictMode 双挂载），前置收口与 scope 均只执行一次', () => {
    const sdk = new BoardSDK();
    const w = sdk as unknown as Record<string, unknown>;
    const editingExit = vi.fn();
    const editingDispose = vi.fn();
    const cancelPrefetch = vi.fn();
    const keyboardDispose = vi.fn();
    const editing = sdk.scope.own({ exitActive: editingExit, dispose: editingDispose });
    sdk.scope.own({ dispose: keyboardDispose });
    w.editingService = editing;
    w.cancelRichEditorPrefetch = cancelPrefetch;

    sdk.dispose();
    expect(editingExit).toHaveBeenCalledTimes(1);
    expect(cancelPrefetch).toHaveBeenCalledTimes(1);
    expect(editingDispose).toHaveBeenCalledTimes(1);
    expect(keyboardDispose).toHaveBeenCalledTimes(1);
    expect(w.cancelRichEditorPrefetch).toBeNull();

    expect(() => sdk.dispose()).not.toThrow(); // 幂等
    expect(editingExit).toHaveBeenCalledTimes(1);
    expect(editingDispose).toHaveBeenCalledTimes(1);
    expect(keyboardDispose).toHaveBeenCalledTimes(1);
  });

  it('LifetimeScope 按 LIFO 逆序释放，且早于核心引擎托管的上层服务先释放', () => {
    const sdk = new BoardSDK();
    const order: string[] = [];
    sdk.scope.own({ dispose: () => order.push('viewport') });
    sdk.scope.own({ dispose: () => order.push('engine') });
    sdk.scope.own({ dispose: () => order.push('frame') });
    sdk.scope.add(
      () => order.push('first'),
      { dispose: () => order.push('second') },
      () => order.push('third'),
    );

    sdk.dispose();
    expect(order).toEqual(['third', 'second', 'first', 'frame', 'engine', 'viewport']);

    sdk.dispose();
    expect(order).toEqual(['third', 'second', 'first', 'frame', 'engine', 'viewport']);
  });
});
