import { defineConfig } from 'vitest/config';

// 单测执行策略见 docs/06-engineering/testing-and-visual.md §2：
// - threads + isolate:false + fileParallelism:false：231 个文件在单个复用 worker 内顺序跑，
//   pixi/zod/yjs 只求值一次，且避免多 worker 在 node / jsdom 环境间反复重建
//   （实测单 worker ~7s，多 worker ~27s，逐文件隔离 ~70s）；
// - 文件级收尾（fileTeardown）在每个文件结束时还原全局桩/spy/计时器，防跨文件污染；
// - CI 追加 `--sequence.shuffle.files` 文件乱序（seed 打印在输出头部，`--sequence.seed=<seed>`
//   复现），持续拦截顺序依赖；本地保持确定顺序。
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.{test,spec}.ts'],
    setupFiles: ['src/__tests__/helpers/fileTeardown.ts'],
    pool: 'threads',
    isolate: false,
    fileParallelism: false,
    // 根 vitest.config 含其他并发项目，不同 maxWorkers 需独立 groupOrder（Vitest 5 约束）
    sequence: { groupOrder: 1 },
  },
});
