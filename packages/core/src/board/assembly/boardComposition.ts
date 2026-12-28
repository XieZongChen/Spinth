import type { IBoardConfig } from '../api/boardConfig';
import type { BoardSDK } from '../boardSdk';
import { assembleCore, type ICoreServices } from './boardAssemblyCore';
import { assembleInteraction } from './boardAssemblyInteraction';
import { assembleTools } from './boardAssemblyTools';
import { createDocFromSnapshot } from '../../platform/dataEngine/dbProvider';
import {
  ASSET_MAINTENANCE_DELAY_MS,
  runAssetMaintenance,
} from '../../platform/asset/assetMigration';
import { ProjectFileService } from '../../platform/projectFile/projectFileService';
import {
  StorageStatusService,
  createBrowserStorageManager,
} from '../../platform/storage/storageStatusService';
import { SPINTH_VERSION } from '../../version';
import { scheduleRichEditorPrefetchFor } from '../../platform/textEngine/richTextEditorLoader';
import { attachViewportPersistence } from '../../platform/viewport/viewportPersist';

/**
 * BoardSDK 组装体（docs/01-architecture/overview.md）：按顺序契约编排各装配阶段，
 * 每阶段返回强类型非空服务包传给下游（消除组合根内部的非空断言）。
 * throwIfAborted 只在固定异步检查点调用，helper 内不检查。
 */
export async function composeBoard(
  sdk: BoardSDK,
  config: IBoardConfig,
  root: HTMLElement,
  throwIfAborted: () => void,
): Promise<void> {
  // 1. 同步构造（vmEngine 先于 engine.initialize 订阅；横切订阅先于恢复数据）
  const core = assembleCore(sdk);
  throwIfAborted();

  // 2. 数据恢复（db attach → onModelCreated$ → vmEngine.addWidget 进 widgetLayer）
  await attachData(core, config);
  throwIfAborted();

  // 5. 项目文件门面 + 存储状态服务
  const storageStatus = assembleProject(sdk, core, config);

  // 6. 渲染就绪（widgetLayer 此时可能已有恢复的控件，首帧即完整）
  await core.viewport.initialize(root, { editable: config.editable ?? true });
  throwIfAborted();
  // 8. renderer 就位：纹理服务接入快照生成（降级 Text 的 DocDisplay 此处重评）
  core.textRender.attachRenderer(core.viewport.renderer!);

  // 8.5 视口恢复 / 首次非空画布居中（先于 culling.initialize：首帧直接按最终视口裁剪）
  sdk.viewportPersist = sdk.scope.own(
    attachViewportPersistence({
      docId: config.docId,
      viewport: core.viewport,
      engine: core.engine,
      vmEngine: core.vmEngine,
      storage: typeof localStorage !== 'undefined' ? localStorage : null,
    }),
  );

  // 9. 交互服务（culling 先于恢复事件消费；lineService.initialize 后接 resizeMove）
  const ia = assembleInteraction(sdk, core, config);
  // 10. 工具与外围服务（contextMenu 先于 keyboard；tree 先于 awareness）
  assembleTools(sdk, core, ia, config);

  // 11. initialized = true；所有服务已就位
  sdk.initialized = true;

  // 存储持久化申请（docs/02-data-and-storage/data-engine.md）：启动 refresh 一次，未持久化才申请 persist；
  // 失败不抛、不阻塞初始化
  void storageStatus.initialize().catch(() => {});

  // 12. 资产维护链 idle 调度（只读/关闭维护不调度；双重闸门见 docs/02-data-and-storage/assets.md）
  scheduleMaintenance(sdk, core, config);

  // 13. 富文本内核 idle 预取（docs/03-render-and-interaction/text-and-editing.md）：只看 editable
  sdk.cancelRichEditorPrefetch = scheduleRichEditorPrefetchFor(config);
}

/** 数据恢复：db attach → onModelCreated$ → vmEngine.addWidget 进 widgetLayer */
async function attachData(core: ICoreServices, config: IBoardConfig): Promise<void> {
  await core.engine.initialize({
    docId: config.docId,
    wsUrl: config.wsUrl,
    syncProviderFactory: config.syncProviderFactory,
    userName: config.userName,
    // 只读标签连磁盘写入一起拒绝（docs/02-data-and-storage/multi-tab-and-readonly.md）——editable 从第一帧起就是终值
    writeEnabled: config.editable !== false,
  });
}

/** 项目文件门面 + 存储状态服务 */
function assembleProject(
  sdk: BoardSDK,
  core: ICoreServices,
  config: IBoardConfig,
): StorageStatusService {
  const { engine, assetStore } = core;
  sdk.projectFile = sdk.scope.own(
    new ProjectFileService({
      getDoc: () => {
        if (engine.docState$.value !== 'synced') return null;
        return { yDoc: engine.yDoc, yWidgets: engine.yWidgets, docId: config.docId };
      },
      assetStore,
      appVersion: SPINTH_VERSION,
      createDoc: createDocFromSnapshot,
      flushCurrentDoc: async () => {
        await engine.flushLocalWrites();
        if (engine.persistState$.value === 'failed') {
          throw new Error('当前文档落盘失败（persistState=failed）');
        }
      },
    }),
  );
  const storageStatus = sdk.scope.own(new StorageStatusService(createBrowserStorageManager()));
  sdk.storageStatus = storageStatus;
  return storageStatus;
}

/** 资产维护链 idle 调度（只读/关闭维护不调度；双重闸门见 docs/02-data-and-storage/assets.md） */
function scheduleMaintenance(sdk: BoardSDK, core: ICoreServices, config: IBoardConfig): void {
  if (config.assetMaintenance !== false && config.editable !== false) {
    const runMaintenance = (): void => {
      if (sdk.disposed) return;
      if (config.editable === false || config.assetMaintenance === false) return;
      void runAssetMaintenance(sdk, core.engine, config.docId).catch((err) => {
        console.error('[spinth:asset] 启动维护链失败', err);
      });
    };
    const ric = (
      globalThis as unknown as {
        requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number;
      }
    ).requestIdleCallback;
    if (typeof ric === 'function') {
      ric(runMaintenance, { timeout: ASSET_MAINTENANCE_DELAY_MS });
    } else {
      setTimeout(runMaintenance, ASSET_MAINTENANCE_DELAY_MS);
    }
  }
}
