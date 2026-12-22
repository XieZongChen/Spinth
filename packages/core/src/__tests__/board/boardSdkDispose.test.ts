// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { BoardSDK } from '../../board/boardSdk';

/**
 * 命令层只读守卫 + dispose 幂等（Board.tsx StrictMode
 * 双挂载双调 dispose 的真实场景）。桩法照 boardSdkCursorMode 先例。
 */
describe('BoardSDK 命令层守卫与 dispose 幂等', () => {
  it('1.13 editable=false：写命令 no-op（引擎/服务零触碰）', () => {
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

  it('1.16 dispose 二次调用不崩（StrictMode 双挂载）', () => {
    const sdk = new BoardSDK();
    const w = sdk as unknown as Record<string, unknown>;
    const editingExit = vi.fn();
    const cancelPrefetch = vi.fn();
    w.editingService = { exitActive: editingExit, dispose: vi.fn() };
    w.cancelRichEditorPrefetch = cancelPrefetch;
    w.keyboard = { dispose: vi.fn() };
    w.clipboard = { dispose: vi.fn() };
    w.layer = { dispose: vi.fn() };
    w.registry = { dispose: vi.fn() };
    sdk.dispose();
    expect(editingExit).toHaveBeenCalledTimes(1);
    expect(cancelPrefetch).toHaveBeenCalledTimes(1);
    expect(w.cancelRichEditorPrefetch).toBeNull();
    expect(() => sdk.dispose()).not.toThrow(); // 幂等
    expect(editingExit).toHaveBeenCalledTimes(1); // 二次不再执行
  });

  it('容器服务在销毁序列内，且早于引擎销毁', () => {
    // FrameService 的 onModelCreated$ 订阅永不 complete——不入序列则引擎一直
    // 持有它；yDoc 两个监听也靠 dispose 摘，必须早于 engine.dispose()（文档销毁）
    const sdk = new BoardSDK();
    const w = sdk as unknown as Record<string, unknown>;
    const frameDispose = vi.fn();
    const engineDispose = vi.fn();
    w.registry = { dispose: vi.fn() };
    w.frame = { dispose: frameDispose };
    w.engine = { dispose: engineDispose };
    sdk.dispose();
    expect(frameDispose).toHaveBeenCalledTimes(1);
    expect(frameDispose.mock.invocationCallOrder[0]!).toBeLessThan(
      engineDispose.mock.invocationCallOrder[0]!,
    );
    sdk.dispose();
    expect(frameDispose).toHaveBeenCalledTimes(1); // 二次不再执行
  });

  it('时序图服务在销毁序列内（早于引擎），且二次 dispose 不重复', () => {
    const sdk = new BoardSDK();
    const w = sdk as unknown as Record<string, unknown>;
    const lifelineDispose = vi.fn();
    const sequenceDispose = vi.fn();
    const engineDispose = vi.fn();
    w.registry = { dispose: vi.fn() };
    w.lifeline = { dispose: lifelineDispose };
    w.sequence = { dispose: sequenceDispose };
    w.engine = { dispose: engineDispose };
    sdk.dispose();
    expect(lifelineDispose).toHaveBeenCalledTimes(1);
    expect(sequenceDispose).toHaveBeenCalledTimes(1);
    expect(lifelineDispose.mock.invocationCallOrder[0]!).toBeLessThan(
      engineDispose.mock.invocationCallOrder[0]!,
    );
    sdk.dispose();
    expect(lifelineDispose).toHaveBeenCalledTimes(1);
    expect(sequenceDispose).toHaveBeenCalledTimes(1);
  });

  it('工具与订阅（bpmn/uml/compartment/viewportPersist）均早于 engine 与 viewport 销毁，且 bpmn 先于 uml', () => {
    const sdk = new BoardSDK();
    const w = sdk as unknown as Record<string, unknown>;
    const order: string[] = [];
    const mark = (name: string) => vi.fn(() => order.push(name));
    w.registry = { dispose: mark('registry') };
    w.bpmn = { dispose: mark('bpmn') };
    w.uml = { dispose: mark('uml') };
    w.compartment = { dispose: mark('compartment') };
    w.viewportPersist = { dispose: mark('viewportPersist') };
    w.vmEngine = { dispose: mark('vmEngine') };
    w.imageTextures = { dispose: mark('imageTextures') };
    w.assetStore = { close: mark('assetStore') };
    w.engine = { dispose: mark('engine') };
    w.viewport = { dispose: mark('viewport') };

    sdk.dispose();

    expect(order.indexOf('bpmn')).toBeLessThan(order.indexOf('uml'));
    for (const tool of ['bpmn', 'uml', 'compartment', 'viewportPersist']) {
      expect(order.indexOf(tool)).toBeLessThan(order.indexOf('engine'));
      expect(order.indexOf(tool)).toBeLessThan(order.indexOf('viewport'));
    }
    expect(order.indexOf('vmEngine')).toBeLessThan(order.indexOf('imageTextures'));
    expect(order.indexOf('imageTextures')).toBeLessThan(order.indexOf('assetStore'));
    expect(order.indexOf('engine')).toBeLessThan(order.indexOf('viewport'));
    expect(order.indexOf('viewport')).toBeLessThan(order.indexOf('registry'));
  });

  it('teardownBag 按 LIFO 逆序释放，且早于核心服务与引擎，二次 dispose 不重复执行', () => {
    const sdk = new BoardSDK();
    const w = sdk as unknown as Record<string, unknown>;
    const order: string[] = [];
    w.registry = { dispose: vi.fn() };
    w.engine = { dispose: vi.fn(() => order.push('engine')) };
    sdk.teardownBag.add(
      () => order.push('first'),
      { dispose: () => order.push('second') },
      () => order.push('third'),
    );
    sdk.dispose();
    expect(order).toEqual(['third', 'second', 'first', 'engine']);
    sdk.dispose();
    expect(order).toEqual(['third', 'second', 'first', 'engine']);
  });
});
