import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // app 双单元：纯函数 node 环境 + 组件 jsdom 单元（*.render.test.tsx）——互不拖环境成本
    projects: [
      'packages/core',
      {
        root: 'packages/app',
        test: {
          name: 'app',
          environment: 'node',
          include: ['src/**/*.{test,spec}.ts'],
        },
      },
      {
        root: 'packages/app',
        test: {
          name: 'app-dom',
          environment: 'jsdom',
          include: ['src/__tests__/*.render.test.tsx'],
        },
      },
    ],
    rootDir: '.',
    // coverage 仅由根 `pnpm test:coverage` 按需启用；日常 `pnpm test` 不付插桩成本。
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      // 只统计核心 SDK 与画布 UI 胶水层 TS/TSX
      include: [
        'packages/core/src/**/*.ts',
        'packages/app/src/store/**/*.ts',
        'packages/app/src/a11y/**/*.ts',
        'packages/app/src/components/**/*.ts',
        'packages/app/src/components/**/*.tsx',
        'packages/app/src/treeAddLayout.ts',
      ],
      exclude: ['**/__tests__/**', '**/*.test.*', '**/index.ts', '**/*.md'],
      // 阈值随实测上调：floor((实测 - 1.5) * 10) / 10，且不低于上一门槛；
      // 只在 coverage 启用时生效；CI 也跑 pnpm test:coverage（.github/workflows/ci.yml）。
      thresholds: {
        statements: 74.8,
        branches: 68.2,
        lines: 77.1,
        functions: 67.0,
      },
    },
  },
});
