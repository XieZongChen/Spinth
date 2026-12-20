/**
 * BoardSDK 销毁序列唯一真源（docs/01-architecture/overview.md）。
 * 顺序即语义（按依赖逆序分三段）：
 * 1. 编辑会话先收口（flush 尾字）+ 取消 idle 预取；
 * 2. 外围订阅、工具与交互服务先于引擎释放（bpmn 先于 uml；滚屏/悬停/双击/复写/手势先于 selector）；
 * 3. 核心引擎与资产层收尾（vmEngine → imageTextures → assetStore.close → engine → viewport → gridSnap → registry）。
 */
import type { IBoardTeardownHost } from '../api/boardHost';

export function disposeBoard(host: IBoardTeardownHost): void {
  // 幂等：Board.tsx StrictMode 双挂载会双调 dispose——
  // disposed 标志一刀切（重复 dispose 各服务是未定义行为）
  if (host.disposed) return;
  host.disposed = true;

  // 1. 编辑会话先收口（flush 尾字——先于服务拆序，避免 detach 依赖已拆组件）
  host.editingService?.exitActive();
  host.cancelRichEditorPrefetch?.();
  host.cancelRichEditorPrefetch = null;

  // 2. 工具、外围服务与横切订阅（均早于核心引擎释放）
  host.gestureMoveDispose?.(); // 手势预览订阅先于 selector / rectEditor 释放
  host.gestureMoveDispose = null;
  host.viewportPersist?.dispose(); // 视口持久化尾帧刷盘与退订（先于 viewport 释放）
  host.viewportPersist = null;
  host.cullingForgetSub?.unsubscribe(); // 退订 engine.onModelRemoved$（先于 culling / engine）
  host.gridSnapPersistSub?.unsubscribe(); // 退订 gridSnap$（先于 gridSnap）
  host.bpmn?.dispose(); // BPMN 工具（包装 UML 探针，必须先于 uml 摘链）
  host.uml?.dispose();
  host.compartment?.dispose();
  host.projectFile?.dispose();
  host.storageStatus?.dispose();
  host.keyboard?.dispose();
  host.clipboard?.dispose();
  host.layer?.dispose();
  host.shapeService?.dispose();
  host.symbolService?.dispose();
  host.frame?.dispose(); // 必须早于 engine：摘 yDoc 批量事务监听 + 退订 onModelCreated$（永不 complete）
  host.lifeline?.dispose();
  host.sequence?.dispose();
  host.culling?.dispose();
  host.network?.dispose();
  host.awarenessVm?.dispose();
  host.awareness?.dispose();
  host.textRender?.dispose();
  host.rectEditor?.dispose();
  host.refLine?.dispose();
  host.textService?.dispose();
  host.editingService?.dispose();
  host.lineService?.dispose();
  host.penService?.dispose();
  host.eraserService?.dispose();
  host.stickyService?.dispose();
  host.imageService?.dispose();
  host.treeService?.dispose();
  host.contextMenu?.dispose();
  host.edgeScroll?.dispose(); // 滚屏 rAF 先于其上报方 selector 停止
  host.hover?.dispose(); // 悬停观察者先于 selector/viewport 释放
  host.selectorDblClick?.dispose(); // window dblclick 监听先于 selector 释放
  host.selectorDblClick = null;
  host.duplicate?.dispose(); // 选区订阅先于 selector 释放
  host.selector?.dispose();
  host.history?.dispose();

  // 3. 核心引擎、纹理租约与存储收尾
  host.vmEngine?.dispose(); // 只退订（不逐 VM dispose）——缓存销毁必须自洽
  host.imageTextures?.dispose(); // 无条件销毁全部缓存纹理 + 归还 URL 租约
  host.assetStore?.close(); // 晚于纹理租约归还（revoke 配对完整）
  host.engine?.dispose();
  host.viewport?.dispose(); // 最后销毁 renderer
  host.gridSnap?.dispose(); // 视图偏好服务（BehaviorSubject 终结）
  host.registry.dispose();
  host.initialized = false;
}
