import {
  createDeferredSequenceLookup,
  createModelFactory,
  createVmFactory,
  type IDeferredSequenceLookup,
} from './widgetRuntime';
import { ViewportService } from '../../platform/viewport/viewportService';
import type { IDisposable } from '../../base/disposable';
import { DataEngineService } from '../../platform/dataEngine/dataEngineService';
import { VmEngineService } from '../../platform/vmEngine/vmEngineService';
import { TextRenderService } from '../../platform/textEngine/textRenderService';
import { ImageTextureService, browserImageCodec } from '../../platform/asset/imageTextureService';
import { SpatialIndex } from '../../platform/spatial/spatialIndex';
import { AssetStoreService, assetIdOf, isAssetSrc } from '../../platform/asset/assetStoreService';
import { resolveAnchorFollowHosts } from '../../traits/anchorDelegateTrait';
import { isConnector } from '../../traits/connectorTrait';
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

  const spatial = ownService(sdk, 'spatial', new SpatialIndex());
  const vmEngine = ownService(
    sdk,
    'vmEngine',
    new VmEngineService(engine, vmFactory, viewport, spatial),
  );

  vmEngine.initialize();
  // 控件数据变化横切订阅（widgetsChanged$ 广播 + 节点几何变化 → 连线 reattach）。
  // 必须先于 engine.initialize 订阅：onVmCreated$ 是普通 Subject，IndexedDB 恢复的
  // 控件在第 2 步就创建完——订阅晚了会全部漏掉（拖拽松手后 ActionBar 不恢复、
  // 恢复图形拖动连线不跟随，与 vmEngine 先订同理）。
  // lineService 此时未建，可选链跳过（初始化完成后的变更才会触发 reattach）。
  sdk.scope.add(
    vmEngine.onVmCreated$.subscribe((vm) => {
      vm.onStateChanged$.subscribe(({ diff }) => {
        sdk.widgetsChanged$.next();
        // 线自身变化不触发 reattach（防自环）。切回 ELBOWED 的重路由也不在这里做：
        // vm diff 是微任务相，晚于切型事务的 stopCapturing——写入会裂成独立撤销项；
        // undo·redo 落回 ELBOWED 同样带 lineType diff，重路由会覆盖恢复出的历史
        // 路由并清空重做栈。由 updateSelectedStyle 在切型事务内同步触发
        if (isConnector(vm)) return;
        // shapeType 也改变轮廓锚点（菱形/胶囊等）——纳入重路由触发集
        const geomChanged = ['x', 'y', 'width', 'height', 'rotation', 'shapeType'].some(
          (k) => k in diff,
        );
        if (geomChanged) {
          // 本件几何变化后要重路由的锚定宿主（经 anchorDelegateTrait 解析，缺省 = 自身）
          for (const host of resolveAnchorFollowHosts(vm)) {
            const hostVm = host === vm.id ? vm : vmEngine.getVmById(host);
            if (hostVm) sdk.lineService?.reattach(host, hostVm.getHostGeom());
          }
        }
      });
    }),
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
