/**
 * BoardSDK 销毁入口（docs/01-architecture/overview.md）：
 * 1. 编辑会话先收口（flush 尾字）+ 取消 idle 富文本预取；
 * 2. LifetimeScope 按创建逆序（LIFO）释放全部已托管服务与横切订阅；
 * 3. 清空辅助槽位并复位初始化标志。
 */
import type { IBoardTeardownHost } from '../api/boardHost';

export function disposeBoard(host: IBoardTeardownHost): void {
  // 幂等：Board.tsx StrictMode 双挂载会双调 dispose
  if (host.disposed) return;
  host.disposed = true;

  // 1. 编辑会话先收口（flush 尾字——先于服务释放，避免 detach 依赖已拆组件）
  host.services?.editingService?.exitActive();
  host.cancelRichEditorPrefetch?.();
  host.cancelRichEditorPrefetch = null;

  // 2. 统一按创建逆序释放全部服务与横切订阅
  host.scope.dispose();

  // 3. 清空服务包、非服务辅助槽位与生命周期标志
  host.services = null;
  host.viewportPersist = null;
  host.initialized = false;
}
