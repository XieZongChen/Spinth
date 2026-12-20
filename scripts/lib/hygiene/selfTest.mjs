/* global process, console */
import {
  countCommentProcessTraces,
  countTestTitleTraces,
  countTraceDates,
  isCacheScratch,
} from './scanners.mjs';

/** 每次运行先自检：正/负夹具，防止规则被静默改坏 */
export function runSelfTest() {
  const cases = [
    ['packages/x.ts', '// 2026-10-17 修复', 1],
    ['packages/x.ts', '/* 2026-09 */', 1],
    ['packages/x.ts', 'const s = "2026-10-17";', 0],
    ['packages/x.test.ts', "it('x 2026-10-17', () => {});", 0],
    ['.github/workflows/ci.yml', '# 2026-10-17', 1],
    ['docs/01-architecture/roadmap.md', '2026-11 决策 B', 1],
    ['docs/02-data-and-storage/project-file.md', '2026-10-17', 0],
    ['specs/x.md', '2026-10-17', 0],
    ['AGENTS.md', '2026-10-17', 1],
    ['docs/01-architecture/roadmap.md', '2019-2026 年间', 0],
    ['docs/01-architecture/roadmap.md', '2026-13', 0],
  ];
  for (const [file, text, expected] of cases) {
    const got = countTraceDates(file, text).length;
    if (got !== expected) {
      console.error('[hygiene] self-test 失败：', file, text, '期望', expected, '实得', got);
      process.exit(1);
    }
  }
  const titleCases = [
    ['packages/core/src/__tests__/x.test.ts', "describe('写聚合（docs/02 §6）', () => {});", 0],
    ['packages/core/src/__tests__/x.test.ts', "describe('批次1：line 工具', () => {});", 1],
    ['packages/app/e2e/x.spec.ts', "test('Q-19（批次 4）ActionBar', async () => {});", 1],
    ['packages/core/src/__tests__/x.test.ts', "it('默认 ELBOWED（2026-09 拍板）', () => {});", 1],
    ['packages/core/src/__tests__/x.test.ts', "it('还原（32 轮 🟠 行为锁）', () => {});", 1],
    ['packages/core/src/__tests__/x.test.ts', "it('历史（复审 #2）', () => {});", 1],
    ['packages/core/src/__tests__/x.test.ts', "it('docs/17 批 1', () => {});", 1],
    ['packages/core/src/__tests__/x.test.ts', "it('批 3 契约', () => {});", 1],
    ['packages/core/src/__tests__/x.test.ts', "it('批次 B W3', () => {});", 1],
  ];
  for (const [file, text, expected] of titleCases) {
    const got = countTestTitleTraces(file, text).length;
    if (got !== expected) {
      console.error('[hygiene] title self-test 失败：', file, text, '期望', expected, '实得', got);
      process.exit(1);
    }
  }
  const processCases = [
    ['packages/x.ts', '// （· app.ts 三分批 B）', 1],
    ['packages/x.ts', '// 批 A', 1],
    ['packages/x.ts', '// 批次 B W3', 1],
    ['packages/x.ts', '// docs/17 批 1', 1],
    ['packages/x.ts', '// 批 3 契约', 1],
    ['packages/x.ts', '// overview.md Step 4', 1],
    ['packages/x.ts', '// Batch 4 壳层', 1],
    ['packages/x.ts', '// 自 app.ts 迁出', 1],
    ['packages/x.ts', '// 单批 64 行', 0],
    ['packages/x.ts', '// 首批 13 图标', 0],
    ['packages/x.ts', '// 粘贴批次', 0],
    ['packages/x.ts', '// 批量删除', 0],
    ['packages/x.ts', '// 第二批 1200', 0],
  ];
  for (const [file, text, expected] of processCases) {
    const got = countCommentProcessTraces(file, text).length;
    if (got !== expected) {
      console.error(
        '[hygiene] process self-test 失败：',
        file,
        text,
        '期望',
        expected,
        '实得',
        got,
      );
      process.exit(1);
    }
  }
  if (!isCacheScratch('.cache/x.mjs') || isCacheScratch('packages/x.ts')) {
    console.error('[hygiene] cache self-test 失败');
    process.exit(1);
  }
  console.log('[hygiene] self-test OK（日期 11 + 标题 9 + 过程 13 + cache 2）');
}
