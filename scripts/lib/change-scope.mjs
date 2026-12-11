/* global console */
/**
 * 增量门禁的改动范围判定（scripts/verify.mjs --incremental / --since 使用）。
 * 纯函数、无 IO：输入改动文件列表，输出本次增量门禁要跑什么。
 *
 * 判定原则（docs/06-engineering/testing-and-visual.md §3）：
 * - 改动会影响“哪些测试受影响”的推断本身（依赖、构建/测试配置、门禁脚本、setupFile）
 *   → 回退全量，宁可多跑；
 * - 单测用 `vitest related` 沿模块依赖图选择，只把 packages/ 下的源文件交给它；
 * - 只改测试/E2E/文档时跳过生产构建（产物不变）。
 */

/** 改动规模上限：超过即全量（大改动下增量选择收益小，且命令行过长） */
export const MAX_INCREMENTAL_FILES = 60;

/** 命中任一即回退全量门禁 */
export const FULL_GATE_TRIGGERS = [
  /(^|\/)package\.json$/,
  /^pnpm-(lock|workspace)\.yaml$/,
  /^\.npmrc$/,
  /(^|\/)(vitest|vite)\.config\.[cm]?[jt]s$/,
  /(^|\/)tsconfig[^/]*\.json$/,
  /^eslint\.config\.[cm]?js$/,
  /^\.prettier(rc[^/]*|ignore)$/,
  /^scripts\/(verify|pre-push-gate)\.mjs$/,
  /^scripts\/lib\/change-scope\.mjs$/,
  // setupFiles 不在测试的 import 图里，vitest related 追踪不到
  /\/__tests__\/helpers\/fileTeardown\.ts$/,
];

const TEST_ONLY = [/\/__tests__\//, /\.(test|spec)\.[cm]?[jt]sx?$/, /^packages\/app\/e2e\//];
const DOC = /\.md$/i;
const PACKAGE_SOURCE = /^packages\/[^/]+\/(src|e2e)\//;

/**
 * @param {string[]} files 改动文件（仓库相对路径，含已删除文件）
 * @param {(file: string) => boolean} exists 文件当前是否存在（已删除的文件不交给工具）
 * @returns {{ mode: 'full', reason: string } | {
 *   mode: 'incremental', existing: string[], testTargets: string[], needBuild: boolean }}
 */
export function planGate(files, exists) {
  if (files.length > MAX_INCREMENTAL_FILES) {
    return { mode: 'full', reason: `改动 ${files.length} 个文件，超过 ${MAX_INCREMENTAL_FILES}` };
  }
  const trigger = files.find((f) => FULL_GATE_TRIGGERS.some((re) => re.test(f)));
  if (trigger) return { mode: 'full', reason: `${trigger} 影响依赖/配置/门禁本身` };

  // 删除的源文件已不在依赖图里，无法反查曾依赖它的测试（含注册类副作用）
  const removed = files.find((f) => PACKAGE_SOURCE.test(f) && !DOC.test(f) && !exists(f));
  if (removed) return { mode: 'full', reason: `${removed} 已删除，无法沿依赖图反查` };

  const existing = files.filter(exists);
  const testTargets = existing.filter((f) => PACKAGE_SOURCE.test(f) && !DOC.test(f));
  const needBuild = files.some((f) => !DOC.test(f) && !TEST_ONLY.some((re) => re.test(f)));
  return { mode: 'incremental', existing, testTargets, needBuild };
}

export function selfTest() {
  const all = () => true;
  const cases = [
    [['packages/core/package.json'], 'full'],
    [['pnpm-lock.yaml'], 'full'],
    [['packages/core/vitest.config.ts'], 'full'],
    [['packages/react/tsconfig.json'], 'full'],
    [['packages/core/src/__tests__/helpers/fileTeardown.ts'], 'full'],
    [Array.from({ length: MAX_INCREMENTAL_FILES + 1 }, (_, i) => `docs/${i}.md`), 'full'],
    [['packages/core/src/common/geometry.ts'], 'incremental'],
  ];
  for (const [files, mode] of cases) {
    if (planGate(files, all).mode !== mode) throw new Error(`change-scope self-test: ${files[0]}`);
  }
  const src = planGate(['packages/core/src/a.ts', 'docs/x.md', 'scripts/check-casts.mjs'], all);
  if (src.mode !== 'incremental' || src.testTargets.join() !== 'packages/core/src/a.ts')
    throw new Error('change-scope self-test: testTargets');
  if (!src.needBuild) throw new Error('change-scope self-test: needBuild(src)');
  const testOnly = planGate(
    ['packages/core/src/__tests__/a.test.ts', 'packages/app/e2e/b.spec.ts', 'docs/x.md'],
    all,
  );
  if (testOnly.mode !== 'incremental' || testOnly.needBuild)
    throw new Error('change-scope self-test: needBuild(test-only)');
  if (planGate(['packages/core/src/gone.ts'], () => false).mode !== 'full')
    throw new Error('change-scope self-test: deleted source');
  const deletedDoc = planGate(['docs/gone.md'], () => false);
  if (deletedDoc.mode !== 'incremental' || deletedDoc.existing.length !== 0)
    throw new Error('change-scope self-test: deleted doc');
  console.log('[change-scope] self-test OK（全量触发 7 + 增量 4 组）');
}
