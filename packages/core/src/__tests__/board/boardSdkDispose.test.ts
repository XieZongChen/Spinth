// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { BoardSDK } from '../../board/boardSdk';
import type { IBoardServices } from '../../board/api/boardHost';

/**
 * 命令层只读守卫 + dispose 幂等（Board.tsx StrictMode
 * 双挂载双调 dispose 的真实场景）与 LifetimeScope LIFO 托管验证。
 */
describe('BoardSDK 命令层守卫与 dispose 幂等', () => {
  it('editable=false：写命令 no-op（引擎/服务零触碰）', () => {
    const sdk = new BoardSDK();
    const undo = vi.fn();
    const removeSelected = vi.fn();
    const apply = vi.fn();
    sdk.services = {
      viewport: { editable$: { value: false } },
      history: { undo, redo: vi.fn() },
      selector: { removeSelected },
      layer: { apply },
      treeService: { isNodeFocused: () => false },
    } as unknown as IBoardServices;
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
    sdk.services = { editingService: editing } as unknown as IBoardServices;
    w.cancelRichEditorPrefetch = cancelPrefetch;

    sdk.dispose();
    expect(editingExit).toHaveBeenCalledTimes(1);
    expect(cancelPrefetch).toHaveBeenCalledTimes(1);
    expect(editingDispose).toHaveBeenCalledTimes(1);
    expect(keyboardDispose).toHaveBeenCalledTimes(1);
    expect(w.cancelRichEditorPrefetch).toBeNull();
    expect(sdk.services).toBeNull();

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

  it('未初始化：查询回落零值、toScreenPoint 抛错、项目门面抛 PROJECT_NOT_READY', async () => {
    const sdk = new BoardSDK();
    expect(sdk.getSelectionBounds()).toBeNull();
    expect(sdk.getMindAddButtons()).toBeNull();
    expect(sdk.getTreeAddButtons()).toBeNull();
    expect(sdk.getMinimapItems()).toEqual([]);
    expect(sdk.modelCount).toBe(0);
    expect(() => sdk.toScreenPoint({ x: 0, y: 0 })).toThrow('画布未初始化或已释放');
    await expect(sdk.exportProject()).rejects.toMatchObject({ code: 'PROJECT_NOT_READY' });
    await expect(sdk.importProject(new Blob([]))).rejects.toMatchObject({
      code: 'PROJECT_NOT_READY',
    });
  });
});
