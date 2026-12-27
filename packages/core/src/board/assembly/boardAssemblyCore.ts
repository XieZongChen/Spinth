import type { Token } from '../../platform/registry/serviceRegistry';
import type { IBaseModel, IBaseWidgetVm } from '../../types';
import { Tokens } from './tokens';
import { WIDGET_RUNTIME } from './widgetRuntime';
import { ViewportService } from '../../platform/viewport/viewportService';
import { DataEngineService } from '../../platform/dataEngine/dataEngineService';
import { VmEngineService } from '../../platform/vmEngine/vmEngineService';
import { TextRenderService } from '../../platform/textEngine/textRenderService';
import { ImageVm } from '../../widgets/image/imageVm';
import { ImageTextureService, browserImageCodec } from '../../platform/asset/imageTextureService';
import { SpatialIndex } from '../../platform/spatial/spatialIndex';
import { AssetStoreService, assetIdOf, isAssetSrc } from '../../platform/asset/assetStoreService';
import type { BoardSDK } from '../boardSdk';

/** 阶段 1 装配产出的非空核心服务包（供后续装配阶段强类型消费，避免 sdk.xxx! 断言） */
export interface ICoreServices {
  readonly engine: DataEngineService;
  readonly viewport: ViewportService;
  readonly assetStore: AssetStoreService;
  readonly imageTextures: ImageTextureService;
  readonly textRender: TextRenderService;
  readonly spatial: SpatialIndex;
  readonly vmEngine: VmEngineService;
}

/**
 * 装配阶段 1：同步构造（docs/01-architecture/conventions.md 顺序契约步骤 1）。
 * vmEngine 必须先于 engine.initialize 订阅，否则 IndexedDB/ws 恢复的数据事件
 * 在订阅前发出会被普通 Subject 丢失——刷新恢复失效。
 * 控件 Model/Vm 装配走注册表单循环：加新类型只需 WIDGET_REGISTRY（schema 域）
 * + widgetRuntime.ts 各加一项，此处零改动（docs/01-architecture/overview.md）。
 */
export function assembleCore(sdk: BoardSDK): ICoreServices {
  const modelTokens = new Map<string, Token<IBaseModel>>(
    Object.entries(WIDGET_RUNTIME).map(([t, e]) => [t, e.modelToken] as const),
  );
  const vmTokens = new Map<string, Token<IBaseWidgetVm>>(
    Object.entries(WIDGET_RUNTIME).map(([t, e]) => [t, e.vmToken] as const),
  );
  const engine = new DataEngineService(sdk.registry, modelTokens);
  const viewport = new ViewportService();
  // 资产层先于 engine.initialize 创建（P0 修复：onVmCreated$ 注入 resolver
  // 读的是 assetStore——初始化恢复的 IMAGE VM 创建于 engine.initialize
  // 期间，创建晚了全部错过注入 → 刷新后引用格式图永久灰框）
  const assetStore = new AssetStoreService();
  // 纹理缓存先于 engine.initialize 创建（恢复期创建的 IMAGE VM 经
  // onVmCreated$ 注入同一缓存——同图多实例共享一份纹理/一份 URL 计数）
  const imageTextures = new ImageTextureService(
    {
      open: async (src) => {
        if (!isAssetSrc(src)) return { url: src, release: () => {} };
        const id = assetIdOf(src);
        const url = await assetStore.objectURL(id);
        return url ? { url, release: () => assetStore.releaseObjectURL(id) } : null; // 资产行缺失 → missing 终态
      },
    },
    browserImageCodec,
    // pagehide 只清空闲条目（在租纹理被 sprite 引用，销毁会破 bfcache 恢复画面）；
    // Node 环境（单测）无 window，传 null = 不监听
    { lifecycle: typeof window !== 'undefined' ? window : null },
  );
  // 纹理服务先于 engine.initialize 注册（IndexedDB 恢复即建 Vm，构造时 resolve；
  // renderer 此刻尚不存在，snapshot 降级 Text 模式，viewport.initialize 后 attach 重评）
  const textRender = new TextRenderService(viewport);
  sdk.registry
    .registerSingleton(Tokens.DataProcessor, () => engine.processor)
    .registerSingleton(Tokens.TextRender, () => textRender)
    // FrameVm 命中环宽折算用（docs/04-widgets-and-diagrams/containers-and-frames.md）：vpScale 惰性解析
    .registerSingleton(Tokens.ViewportService, () => viewport);
  for (const entry of Object.values(WIDGET_RUNTIME)) {
    sdk.registry
      .register(entry.modelToken, entry.createModel)
      .register(entry.vmToken, entry.createVm);
  }

  const spatial = new SpatialIndex();
  const vmEngine = new VmEngineService(engine, sdk.registry, vmTokens, viewport, spatial);
  sdk.engine = engine;
  sdk.viewport = viewport;
  sdk.assetStore = assetStore;
  sdk.imageTextures = imageTextures;
  sdk.textRender = textRender;
  sdk.spatial = spatial;
  sdk.vmEngine = vmEngine;

  vmEngine.initialize();
  // 控件数据变化横切订阅（widgetsChanged$ 广播 + 节点几何变化 → 连线 reattach）。
  // 必须先于 engine.initialize 订阅：onVmCreated$ 是普通 Subject，IndexedDB 恢复的
  // 控件在第 2 步就创建完——订阅晚了会全部漏掉（拖拽松手后 ActionBar 不恢复、
  // 恢复图形拖动连线不跟随，与 vmEngine 先订同理）。
  // lineService 此时未建，可选链跳过（初始化完成后的变更才会触发 reattach）。
  vmEngine.onVmCreated$.subscribe((vm) => {
    // 同步注入先于首帧 render（render 在微任务批处理里）——晚了首帧拿不到
    // 端口，引用格式图永久占位。instanceof 直判（无循环依赖）取代旧双断言
    if (vm instanceof ImageVm) {
      vm.setImageTextures(imageTextures);
    }
    vm.onStateChanged$.subscribe(({ diff }) => {
      sdk.widgetsChanged$.next();
      // 线自身变化不触发 reattach（防自环）。切回 ELBOWED 的重路由也不在这里做：
      // vm diff 是微任务相，晚于切型事务的 stopCapturing——写入会裂成独立撤销项；
      // undo·redo 落回 ELBOWED 同样带 lineType diff，重路由会覆盖恢复出的历史
      // 路由并清空重做栈。由 updateSelectedStyle 在切型事务内同步触发
      if (vm.type === 'LINE') return;
      // shapeType 也改变轮廓锚点（菱形/胶囊等）——纳入重路由触发集
      const geomChanged = ['x', 'y', 'width', 'height', 'rotation', 'shapeType'].some(
        (k) => k in diff,
      );
      if (geomChanged) {
        // 本件几何变化后要重路由的锚定宿主（docs/04-widgets-and-diagrams/sequence-diagram.md 探针，缺省 =
        // 自身）。激活条（含 undo/redo 恢复出来的）→ 绑定的生命线：此时急切路径已把
        // 同一口径的 points 写进同一撤销项，这里恒同值零写——只兜「条先于宿主恢复」
        // 之外的批量路径（粘贴收尾事务里已重路由，同样零写）
        for (const host of vm.anchorFollowHosts?.() ?? [vm.id]) {
          const hostVm = host === vm.id ? vm : vmEngine.getVmById(host);
          if (hostVm) sdk.lineService?.reattach(host, hostVm.getHostGeom());
        }
      }
    });
  });
  textRender.initialize();

  return { engine, viewport, assetStore, imageTextures, textRender, spatial, vmEngine };
}
