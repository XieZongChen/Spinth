import {
  createDeferredSequenceLookup,
  createModelFactory,
  createVmFactory,
  type IDeferredSequenceLookup,
} from './widgetRuntime';
import { ViewportService } from '../../platform/viewport/viewportService';
import { createKeyedSubMap, type IDisposable } from '../../base/disposable';
import { DataEngineService } from '../../platform/dataEngine/dataEngineService';
import { VmEngineService } from '../../platform/vmEngine/vmEngineService';
import { TextRenderService } from '../../platform/textEngine/textRenderService';
import { ImageTextureService, browserImageCodec } from '../../platform/asset/imageTextureService';
import { SpatialIndexService } from '../../platform/spatial/spatialIndexService';
import { AssetStoreService, assetIdOf, isAssetSrc } from '../../platform/asset/assetStoreService';
import type { BoardSDK } from '../boardSdk';

/** 阶段 1 装配产出的非空核心服务包（供后续装配阶段强类型消费，避免 sdk.xxx! 断言） */
export interface ICoreServices {
  readonly engine: DataEngineService;
  readonly viewport: ViewportService;
  readonly assetStore: AssetStoreService;
  readonly imageTextures: ImageTextureService;
  readonly textRender: TextRenderService;
  readonly spatial: SpatialIndexService;
  readonly vmEngine: VmEngineService;
  readonly sequenceLookup: IDeferredSequenceLookup;
}

/** 登记服务所有权并写入 BoardSDK 对应槽位（避免漏托管或重复赋值） */
export function ownService<
  K extends keyof BoardSDK,
  T extends NonNullable<BoardSDK[K]> & IDisposable,
>(sdk: BoardSDK, key: K, svc: T): T {
  sdk[key] = sdk.scope.own(svc) as BoardSDK[K];
  return svc;
}

/**
 * 装配阶段 1：同步构造（docs/01-architecture/conventions.md 顺序契约步骤 1）。
 * vmEngine 必须先于 engine.initialize 订阅，否则 IndexedDB/ws 恢复的数据事件
 * 在订阅前发出会被普通 Subject 丢失——刷新恢复失效。
 * 控件 Model/Vm 装配走注册表单循环：加新类型只需 WIDGET_REGISTRY（schema 域）
 * + widgetRuntime.ts 各加一项，此处零改动（docs/01-architecture/overview.md）。
 */
export function assembleCore(sdk: BoardSDK): ICoreServices {
  // viewport 先于 engine 登记：LIFO 释放时 engine 先销毁，viewport（renderer）最后销毁
  const viewport = ownService(sdk, 'viewport', new ViewportService());
  const engine = ownService(sdk, 'engine', new DataEngineService(createModelFactory()));
  // 资产层先于 engine.initialize 创建（初始化恢复的 IMAGE VM 经 IWidgetVmContext 构造注入
  // 纹理缓存，其 source 端口读的是 assetStore）
  const assetStore = ownService(sdk, 'assetStore', new AssetStoreService());
  // 纹理缓存先于 engine.initialize 创建（恢复期创建的 IMAGE VM 构造期直注同一缓存——
  // 同图多实例共享一份纹理/一份 URL 计数；LIFO 下晚于 vmEngine、早于 assetStore.close 释放）
  const imageTextures = ownService(
    sdk,
    'imageTextures',
    new ImageTextureService(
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
    ),
  );
  // 纹理服务先于 engine.initialize 创建（renderer 此刻尚不存在，snapshot 降级 Text 模式，
  // viewport.initialize 后 attach 重评）
  const textRender = ownService(sdk, 'textRender', new TextRenderService(viewport));
  const sequenceLookup = createDeferredSequenceLookup();
  const vmFactory = createVmFactory({
    textRender,
    imageTextures,
    vpScale: () => viewport.vpScale$.value,
    sequence: sequenceLookup,
  });

  const spatial = ownService(sdk, 'spatial', new SpatialIndexService());
  const vmEngine = ownService(
    sdk,
    'vmEngine',
    new VmEngineService(engine, vmFactory, viewport, spatial),
  );

  vmEngine.initialize();
  // 控件数据变化横切广播（widgetsChanged$）：须先于 engine.initialize 订阅以覆盖恢复期存量，
  // 并在模型删除与画布销毁时退订内层 vm.onStateChanged$ 防泄漏
  const vmSubs = createKeyedSubMap();
  sdk.scope.add(
    vmEngine.onVmCreated$.subscribe((vm) =>
      vmSubs.set(
        vm.id,
        vm.onStateChanged$.subscribe(() => sdk.widgetsChanged$.next()),
      ),
    ),
    engine.onModelRemoved$.subscribe((ids) => vmSubs.deleteAll(ids)),
    vmSubs,
  );
  textRender.initialize();

  return {
    engine,
    viewport,
    assetStore,
    imageTextures,
    textRender,
    spatial,
    vmEngine,
    sequenceLookup,
  };
}
