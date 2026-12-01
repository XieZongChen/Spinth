/* global process, console */
import { countTraceDates } from './dateRule.mjs';
import { countTestTitleTraces } from './testTitleRule.mjs';

/** 每次运行先自检：正/负夹具，防止规则被静默改坏 */
export function runSelfTest() {
  const cases = [
    ['packages/x.ts', '// 2026-10-17 修复', 1],
    ['packages/x.ts', '/* 2026-09 */', 1],
    ['packages/x.ts', 'const s = "2026-10-17";', 0],
    ['packages/x.test.ts', "it('x 2026-10-17', () => {});", 0],
    ['.github/workflows/ci.yml', '# 2026-10-17', 1],
    ['docs/13-roadmap.md', '2026-11 决策 B', 1],
    ['docs/20-project-file.md', '2026-10-17', 0],
    ['specs/x.md', '2026-10-17', 0],
    ['AGENTS.md', '2026-10-17', 0],
    ['docs/13-roadmap.md', '2019-2026 年间', 0],
    ['docs/13-roadmap.md', '2026-13', 0],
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
  ];
  for (const [file, text, expected] of titleCases) {
    const got = countTestTitleTraces(file, text).length;
    if (got !== expected) {
      console.error('[hygiene] title self-test 失败：', file, text, '期望', expected, '实得', got);
      process.exit(1);
    }
  }
  console.log('[hygiene] self-test OK（日期规则 11 例 + 测试标题规则 6 例）');
}
