// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { BoardSDK } from '../../board/boardSdk';
import { assembleCore } from '../../board/assembly/boardAssemblyCore';
import { assembleInteraction } from '../../board/assembly/boardAssemblyInteraction';
import { assembleTools } from '../../board/assembly/boardAssemblyTools';
import { ProjectFileService } from '../../platform/projectFile/projectFileService';
import {
  StorageStatusService,
  createBrowserStorageManager,
} from '../../platform/storage/storageStatusService';
import { attachViewportPersistence } from '../../platform/viewport/viewportPersist';
import { SPINTH_VERSION } from '../../version';

/**
 * 画布全量销毁顺序锁与防漏托管护栏（docs/01-architecture/overview.md）：
 * 驱动真实装配路径（assembleCore + 项目/视口持久化 + assembleInteraction + assembleTools），
 * 锁死 LifetimeScope 驱动的完整 LIFO 销毁序列、关键安全不变量、幂等性，并动态校验
 * sdk 上全部带 dispose() 的服务实例均已被托管释放。
 */
describe('disposeBoard 真实装配销毁顺序锁与防漏托管护栏', () => {
  it('锁定完整 LIFO 释放序列、核心安全不变量、全服务防漏托管与幂等性', async () => {
    const sdk = new BoardSDK();
    const config = { docId: 'teardown-order-lock', editable: true };

    // 1. 真实核心装配 + 真实 IndexedDB（fake-indexeddb）数据引擎初始化
    const core = assembleCore(sdk);
    await core.engine.initialize({ docId: config.docId, writeEnabled: true });

    // jsdom 无 WebGL：仅桩掉依赖渲染器的指针监听注册，保持 ViewportService 真实实例与 scope 顺序
    vi.spyOn(core.viewport, 'registerGlobalEventListener').mockImplementation(() => {});
    vi.spyOn(core.viewport, 'observePointer').mockImplementation(() => () => {});
    vi.spyOn(core.viewport, 'setHoverCursor').mockImplementation(() => {});
    vi.spyOn(core.viewport, 'dispatchGestureCancel').mockImplementation(() => {});
    vi.spyOn(core.viewport, 'getPageBounds').mockReturnValue({
      x: 0,
      y: 0,
      width: 800,
      height: 600,
    });

    // 2. 与 composeBoard 同序装配项目文件、存储状态与视口持久化
    sdk.projectFile = sdk.scope.own(
      new ProjectFileService({
        getDoc: () => null,
        assetStore: core.assetStore,
        appVersion: SPINTH_VERSION,
        createDoc: async () => {},
        flushCurrentDoc: async () => {},
      }),
    );
    sdk.storageStatus = sdk.scope.own(new StorageStatusService(createBrowserStorageManager()));
    sdk.viewportPersist = sdk.scope.own(
      attachViewportPersistence({
        docId: config.docId,
        viewport: core.viewport,
        engine: core.engine,
        vmEngine: core.vmEngine,
        storage: null,
      }),
    );

    // 3. 真实交互与工具装配
    const ia = assembleInteraction(sdk, core, config);
    assembleTools(sdk, core, ia, config);
    sdk.initialized = true;

    const order: string[] = [];
    sdk.cancelRichEditorPrefetch = () => {
      order.push('cancelRichEditorPrefetch');
    };

    // 前置收口探针
    const origExitActive = ia.editingService.exitActive.bind(ia.editingService);
    vi.spyOn(ia.editingService, 'exitActive').mockImplementation(() => {
      order.push('editingService.exitActive');
      origExitActive();
    });

    // 资产库 close 探针（验证 AssetStoreService.dispose 转调 close）
    const origClose = core.assetStore.close.bind(core.assetStore);
    const assetCloseSpy = vi.spyOn(core.assetStore, 'close').mockImplementation(() => {
      order.push('assetStore.close');
      origClose();
    });

    // 动态为 sdk 上全部具备 dispose() 的服务挂探针（防漏托管通用护栏）
    const disposableServices: Array<[string, ReturnType<typeof vi.spyOn>]> = [];
    for (const [key, value] of Object.entries(sdk as unknown as Record<string, unknown>)) {
      if (key === 'scope' || value === null || typeof value !== 'object') continue;
      const maybe = value as { dispose?: unknown };
      if (typeof maybe.dispose !== 'function') continue;
      const orig = (maybe.dispose as () => void).bind(value);
      const spy = vi.spyOn(maybe as { dispose(): void }, 'dispose').mockImplementation(() => {
        order.push(`${key}.dispose`);
        orig();
      });
      disposableServices.push([key, spy]);
    }

    expect(disposableServices.length).toBeGreaterThanOrEqual(35);

    sdk.dispose();

    const expected = [
      'editingService.exitActive',
      'cancelRichEditorPrefetch',
      'bpmn.dispose',
      'uml.dispose',
      'sequence.dispose',
      'lifeline.dispose',
      'treeService.dispose',
      'editingService.exitActive', // TreeService.dispose 内部防御性退出树节点编辑会话
      'duplicate.dispose',
      'clipboard.dispose',
      'keyboard.dispose',
      'network.dispose',
      'contextMenu.dispose',
      'imageService.dispose',
      'stickyService.dispose',
      'eraserService.dispose',
      'penService.dispose',
      'lineAnchorFollow.dispose',
      'lineService.dispose',
      'symbolService.dispose',
      'shapeService.dispose',
      'textService.dispose',
      'compartment.dispose',
      'frame.dispose',
      'editRouter.dispose',
      'hover.dispose',
      'editingService.dispose',
      'editingService.exitActive', // EditingService.dispose 内部防御性退出当前会话
      'layer.dispose',
      'rectEditor.dispose',
      'interactionState.dispose',
      'group.dispose',
      'edgeScroll.dispose',
      'selector.dispose',
      'gestureArbiter.dispose',
      'gridSnap.dispose',
      'refLine.dispose',
      'history.dispose',
      'culling.dispose',
      'viewportPersist.dispose',
      'storageStatus.dispose',
      'projectFile.dispose',
      'vmEngine.dispose',
      'spatial.dispose',
      'textRender.dispose',
      'imageTextures.dispose',
      'assetStore.dispose',
      'assetStore.close',
      'engine.dispose',
      'viewport.dispose',
    ];

    expect(order).toEqual(expected);

    // 核心安全不变量显式断言
    expect(order[0]).toBe('editingService.exitActive');
    expect(order.indexOf('bpmn.dispose')).toBeLessThan(order.indexOf('uml.dispose'));
    expect(order.indexOf('uml.dispose')).toBeLessThan(order.indexOf('sequence.dispose'));
    expect(order.indexOf('frame.dispose')).toBeLessThan(order.indexOf('engine.dispose'));
    expect(order.indexOf('edgeScroll.dispose')).toBeLessThan(order.indexOf('selector.dispose'));
    expect(order.indexOf('vmEngine.dispose')).toBeLessThan(order.indexOf('imageTextures.dispose'));
    expect(order.indexOf('imageTextures.dispose')).toBeLessThan(order.indexOf('assetStore.close'));
    expect(order.indexOf('textRender.dispose')).toBeLessThan(order.indexOf('viewport.dispose'));
    expect(order.indexOf('engine.dispose')).toBeLessThan(order.indexOf('viewport.dispose'));
    expect(assetCloseSpy).toHaveBeenCalledTimes(1);

    // 防漏托管通用护栏：sdk 上每一个带 dispose() 的实例均被精确调用 1 次
    for (const [key, spy] of disposableServices) {
      expect(spy, `sdk.${key}.dispose 未被 LifetimeScope 托管`).toHaveBeenCalledTimes(1);
    }

    // 生命周期收尾标志与辅助槽位清理
    expect(sdk.disposed).toBe(true);
    expect(sdk.initialized).toBe(false);
    expect(sdk.cancelRichEditorPrefetch).toBeNull();
    expect(sdk.viewportPersist).toBeNull();

    // 二次调用完全幂等
    sdk.dispose();
    expect(order).toEqual(expected);
  });
});
