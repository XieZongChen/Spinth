import type { IBoardConfig } from '../api/boardConfig';
import type { BoardSDK } from '../boardSdk';
import type { IBoardServices } from '../api/boardHost';
import { assembleCore, type ICoreServices } from './boardAssemblyCore';
import { assembleInteraction, type IInteractionServices } from './boardAssemblyInteraction';
import { assembleTools, type IToolServices } from './boardAssemblyTools';
import { createDocFromSnapshot } from '../../platform/dataEngine/dbProviderService';
import {
  ASSET_MAINTENANCE_DELAY_MS,
  runAssetMaintenance,
  type IAssetMaintenanceHost,
} from '../../platform/asset/assetMigration';
import { ProjectFileService } from '../../platform/projectFile/projectFileService';
import {
  StorageStatusService,
  createBrowserStorageManager,
} from '../../platform/storage/storageStatusService';
import { SPINTH_VERSION } from '../../version';
import { scheduleRichEditorPrefetchFor } from '../../platform/textEngine/richTextKernelLoader';
import { attachViewportPersistence } from '../../platform/viewport/viewportPersist';

/** 阶段 5 装配产出的非空项目门面与存储状态服务包 */
export interface IProjectServices {
  readonly projectFile: ProjectFileService;
  readonly storageStatus: StorageStatusService;
}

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
  const project = assembleProject(sdk, core, config);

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
  const interaction = assembleInteraction(sdk, core, config);
  // 10. 工具与外围服务（contextMenu 先于 keyboard；tree 先于 awareness）
  const tools = assembleTools(sdk, core, interaction, config);

  // 11. 原子汇聚四阶段服务包并置初始化完成
  sdk.services = mergeBoardServices(core, project, interaction, tools);
  sdk.initialized = true;

  // 存储持久化申请（docs/02-data-and-storage/data-engine.md）：启动 refresh 一次，未持久化才申请 persist；
  // 失败不抛、不阻塞初始化
  void project.storageStatus.initialize().catch(() => {});

  // 12. 资产维护链 idle 调度（只读/关闭维护不调度；双重闸门见 docs/02-data-and-storage/assets.md）
  scheduleMaintenance(sdk, core, config);

  // 13. 富文本内核 idle 预取（docs/03-render-and-interaction/text-and-editing.md）：只看 editable
  sdk.cancelRichEditorPrefetch = scheduleRichEditorPrefetchFor(config);
}

/** 四阶段服务包按 IBoardServices 字段单源汇聚（含协同懒加载字段的当前值） */
export function mergeBoardServices(
  core: ICoreServices,
  project: IProjectServices,
  interaction: IInteractionServices,
  tools: IToolServices,
): IBoardServices {
  return {
    viewport: core.viewport,
    edgeScroll: interaction.edgeScroll,
    gridSnap: interaction.gridSnap,
    engine: core.engine,
    vmEngine: core.vmEngine,
    rectEditor: interaction.rectEditor,
    history: interaction.history,
    selector: interaction.selector,
    hover: interaction.hover,
    shapeService: interaction.shapeService,
    symbolService: interaction.symbolService,
    frame: interaction.frame,
    compartment: interaction.compartment,
    uml: tools.uml,
    bpmn: tools.bpmn,
    sequence: tools.sequence,
    lifeline: tools.lifeline,
    cascade: tools.cascade,
    refLine: interaction.refLine,
    layer: interaction.layer,
    group: interaction.group,
    textService: interaction.textService,
    editingService: interaction.editingService,
    editRouter: interaction.editRouter,
    gestureArbiter: interaction.gestureArbiter,
    interactionState: interaction.interactionState,
    lineService: interaction.lineService,
    lineAnchorFollow: interaction.lineAnchorFollow,
    penService: tools.penService,
    eraserService: tools.eraserService,
    stickyService: tools.stickyService,
    treeService: tools.treeService,
    contextMenu: tools.contextMenu,
    keyboard: tools.keyboard,
    clipboard: tools.clipboard,
    duplicate: tools.duplicate,
    culling: interaction.culling,
    network: tools.network,
    storageStatus: project.storageStatus,
    projectFile: project.projectFile,
    assetStore: core.assetStore,
    imageTextures: core.imageTextures,
    imageService: tools.imageService,
    textRender: core.textRender,
    spatial: core.spatial,
    awareness: tools.awareness,
    awarenessVm: tools.awarenessVm,
    styleBrush: tools.styleBrush,
  };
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
export function assembleProject(
  sdk: BoardSDK,
  core: ICoreServices,
  config: IBoardConfig,
): IProjectServices {
  const { engine, assetStore } = core;
  const projectFile = sdk.scope.own(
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
  return { projectFile, storageStatus };
}

/** 资产维护链 idle 调度（只读/关闭维护不调度；双重闸门见 docs/02-data-and-storage/assets.md） */
function scheduleMaintenance(sdk: BoardSDK, core: ICoreServices, config: IBoardConfig): void {
  if (config.assetMaintenance === false || config.editable === false) return;
  const maintenanceHost: IAssetMaintenanceHost = {
    assetStore: core.assetStore,
    get disposed() {
      return sdk.disposed;
    },
    outputs: sdk.outputs,
    get lastAssetMaintenance() {
      return sdk.lastAssetMaintenance;
    },
    set lastAssetMaintenance(stats) {
      sdk.lastAssetMaintenance = stats;
    },
  };
  const runMaintenance = (): void => {
    if (sdk.disposed) return;
    void runAssetMaintenance(maintenanceHost, core.engine, config.docId).catch((err) => {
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
