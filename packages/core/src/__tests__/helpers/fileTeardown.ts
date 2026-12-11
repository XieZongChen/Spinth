import { afterAll, vi } from 'vitest';

/**
 * 测试文件级收尾（vitest setupFiles，每个测试文件执行一次）。
 *
 * 单测以 `isolate: false` 复用 worker：同一 worker 先后跑多个文件，模块与全局对象跨文件共享。
 * 文件内的 `vi.stubGlobal`（如 pixiNodeEnv 的 document 桩）与 `vi.spyOn` 若不还原，
 * 会污染后续文件（例：document 桩残留让“未初始化 board”断言读到伪 DOM）。
 *
 * 不用配置项 `unstubGlobals` / `restoreMocks`：它们在**每个用例前**还原，会抹掉
 * 文件顶层或 beforeAll 建立的桩；这里只在文件结束时还原，文件内语义与隔离模式一致。
 */
afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
