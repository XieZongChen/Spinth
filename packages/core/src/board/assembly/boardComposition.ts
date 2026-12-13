import type { IBoardConfig } from '../api/boardConfig';
import type { BoardSDK } from '../../app';
import { assembleCore } from './boardAssemblyCore';
import { assembleInteraction } from './boardAssemblyInteraction';
import { assembleTools } from './boardAssemblyTools';
import { createDocFromSnapshot } from '../../platform/dataEngine/dbProvider';
import {
  ASSET_MAINTENANCE_DELAY_MS,
  runAssetMaintenance,
} from '../../platform/dataEngine/assetMigration';
import { ProjectFileService } from '../../platform/projectFile/projectFileService';
import {
  StorageStatusService,
  createBrowserStorageManager,
} from '../../platform/storage/storageStatusService';
import { SPINTH_VERSION } from '../../version';
import { scheduleRichEditorPrefetchFor } from '../../platform/textEngine/richTextEditorLoader';
import { attachViewportPersistence } from '../../platform/viewport/viewportPersist';

/**
 * BoardSDK 组装体（app.ts 组装体拆分）：原 initialize()
 * 275 行组装+接线整体迁出——时序注释原样保留（组装时序是语义：vmEngine 先于
 * engine.initialize 订阅、横切订阅先于恢复数据到达……见各段注释）。
 * sdk 即宿主门面（组装即字段赋值过程——组装体以 friend 函数形式访问 private
 * 字段；非公开 API，BoardSDK.initialize 是唯一调用方）。
 *
 * 装配阶段拆分（docs/01-architecture/conventions.md）：各阶段本体在 boardAssembly*
 * 协作者文件，本函数只按**顺序契约**编排——步骤编号对应契约表，不可重排；
 * throwIfAborted 只在固定位置调用（步骤 2/4/7），helper 内不检查。
 */
export async function composeBoard(
  sdk: BoardSDK,
  config: IBoardConfig,
  root: HTMLElement,
  throwIfAborted: () => void,
): Promise<void> {
  // 1. 同步构造（vmEngine 先于 engine.initialize 订阅；横切订阅先于恢复数据）
  assembleCore(sdk);
  throwIfAborted();

  // 2. 数据恢复（db attach → onModelCreated$ → vmEngine.addWidget 进 widgetLayer，
  //    widgetLayer 是同步字段，此时尚未挂 stage 也安全）
  await attachData(sdk, config);
  throwIfAborted();

  // 5. 项目文件门面 + 存储状态服务
  assembleProject(sdk, config);

  // 6. 渲染就绪（widgetLayer 此时可能已有恢复的控件，首帧即完整）
  await sdk.viewport!.initialize(root, { editable: config.editable ?? true });
  throwIfAborted();
  // 8. renderer 就位：纹理服务接入快照生成（此前降级 Text 的 DocDisplay 此处重评）
  sdk.textRender!.attachRenderer(sdk.viewport!.renderer!);

  // 8.5 视口恢复 / 首次非空画布居中（先于 culling.initialize：首帧直接按最终视口裁剪）
  sdk.viewportPersist = attachViewportPersistence({
    docId: config.docId,
    viewport: sdk.viewport!,
    engine: sdk.engine!,
    vmEngine: sdk.vmEngine!,
    storage: typeof localStorage !== 'undefined' ? localStorage : null,
  });

  // 9. 交互服务（culling 先于恢复事件消费；lineService.initialize 后接 resizeMove）
  assembleInteraction(sdk, config);
  // 10. 工具与外围服务（contextMenu 先于 keyboard；mind 先于 awareness）
  assembleTools(sdk, config);

  // 11. initialized = true；所有服务已就位
  sdk.initialized = true;

  // 存储持久化申请（docs/02-data-and-storage/data-engine.md）：浏览器在存储压力下可驱逐 IndexedDB
  // （Safari 尤甚）——启动 refresh 一次，未持久化才申请一次 persist；
  // 失败不抛、不阻塞初始化（此前是 fire-and-forget 丢弃返回值）
  void sdk.storageStatus!.initialize().catch(() => {});

  // 12. 资产维护链 idle 调度（只读/关闭维护不调度；双重闸门见 boardMaintenanceSchedule）
  scheduleMaintenance(sdk, config);

  // 13. 富文本内核 idle 预取（docs/03-render-and-interaction/text-and-editing.md）：与维护链分开调度——维护链可被
  //     assetMaintenance 关掉，预取只看 editable（只读标签不进编辑，不预取）
  sdk.cancelRichEditorPrefetch = scheduleRichEditorPrefetchFor(config);
}

/** 数据恢复：db attach → onModelCreated$ → vmEngine.addWidget 进 widgetLayer */
async function attachData(sdk: BoardSDK, config: IBoardConfig): Promise<void> {
  await sdk.engine!.initialize({
    docId: config.docId,
    wsUrl: config.wsUrl,
    syncProviderFactory: config.syncProviderFactory,
    userName: config.userName,
    // 只读标签连磁盘写入一起拒绝（docs/02-data-and-storage/multi-tab-and-readonly.md）——editable 从第一帧起就是终值
    writeEnabled: config.editable !== false,
  });
}

/** 项目文件门面 + 存储状态服务 */
function assembleProject(sdk: BoardSDK, config: IBoardConfig): void {
  sdk.projectFile = new ProjectFileService({
    getDoc: () => {
      const engine = sdk.engine;
      if (!engine || engine.docState$.value !== 'synced') return null;
      return { yDoc: engine.yDoc, yWidgets: engine.yWidgets, docId: config.docId };
    },
    assetStore: sdk.assetStore!,
    appVersion: SPINTH_VERSION,
    createDoc: createDocFromSnapshot,
    flushCurrentDoc: async () => {
      await sdk.engine!.flushLocalWrites();
      if (sdk.engine!.persistState$.value === 'failed') {
        throw new Error('当前文档落盘失败（persistState=failed）');
      }
    },
  });
  sdk.storageStatus = new StorageStatusService(createBrowserStorageManager());
}

/** 资产维护链 idle 调度（只读/关闭维护不调度；双重闸门见 docs/02-data-and-storage/assets.md） */
function scheduleMaintenance(sdk: BoardSDK, config: IBoardConfig): void {
  if (config.assetMaintenance !== false && config.editable !== false) {
    const runMaintenance = (): void => {
      const engine = sdk.engine;
      if (sdk.disposed || !engine) return;
      if (config.editable === false || config.assetMaintenance === false) return;
      void runAssetMaintenance(sdk, engine, config.docId).catch((err) => {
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
