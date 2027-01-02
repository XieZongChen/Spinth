// @vitest-environment jsdom
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { runAssetMaintenance, type IAssetMaintenanceHost } from '../../../platform/asset/assetGc';
import type { AssetStoreService } from '../../../platform/asset/assetStoreService';
import type { IDataEngineService } from '../../../types';

/** 启动空闲资产维护入口（docs/02-data-and-storage/assets.md）：仅单机态跑孤儿 GC 并写回观测统计 */
function makeHarness(ws: 'off' | 'connected' = 'off', canUndo = false) {
  const listIds = vi.fn(async (): Promise<string[]> => []);
  const assetStore = { listIds } as unknown as AssetStoreService;
  const engine = {
    wsState$: new BehaviorSubject(ws),
    yWidgets: { toArray: () => [] },
  } as unknown as IDataEngineService;
  const sdk: IAssetMaintenanceHost = {
    assetStore,
    disposed: false,
    outputs: { canUndo$: { value: canUndo } },
    lastAssetMaintenance: null,
  };
  return { sdk, engine, listIds };
}

describe('runAssetMaintenance 启动空闲维护入口', () => {
  it('单机态运行孤儿 GC 并写回统计（无 migrated 字段）', async () => {
    const h = makeHarness('off');
    await runAssetMaintenance(h.sdk, h.engine, 'doc-1');
    expect(h.listIds).toHaveBeenCalledTimes(1);
    expect(h.sdk.lastAssetMaintenance).toMatchObject({
      removed: 0,
      docs: 0,
      assets: 0,
      partial: 'none',
    });
    expect(typeof h.sdk.lastAssetMaintenance?.when).toBe('number');
    expect(Object.keys(h.sdk.lastAssetMaintenance!)).not.toContain('migrated');
  });

  it('非单机态直接跳过，不触碰资产库也不写维护记录', async () => {
    const h = makeHarness('connected');
    await runAssetMaintenance(h.sdk, h.engine, 'doc-1');
    expect(h.listIds).not.toHaveBeenCalled();
    expect(h.sdk.lastAssetMaintenance).toBeNull();
  });

  it('undo 栈非空时 GC 整轮跳过并记录零删除', async () => {
    const h = makeHarness('off', true);
    await runAssetMaintenance(h.sdk, h.engine, 'doc-1');
    expect(h.listIds).not.toHaveBeenCalled();
    expect(h.sdk.lastAssetMaintenance).toMatchObject({ removed: 0 });
  });

  it('Web Locks 被占用时跳过本轮且不写维护记录', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'locks');
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request: async (
          _name: string,
          _opts: unknown,
          cb: (lock: unknown | null) => Promise<void>,
        ): Promise<void> => {
          await cb(null);
        },
      },
    });
    try {
      const h = makeHarness('off');
      await runAssetMaintenance(h.sdk, h.engine, 'doc-1');
      expect(h.listIds).not.toHaveBeenCalled();
      expect(h.sdk.lastAssetMaintenance).toBeNull();
    } finally {
      if (original) Object.defineProperty(navigator, 'locks', original);
      else Reflect.deleteProperty(navigator, 'locks');
    }
  });
});
