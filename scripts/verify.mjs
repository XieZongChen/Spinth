#!/usr/bin/env node
/* global process, console */
/**
 * 三阶段门禁编排：阶段间串行，阶段内并发（--serial 时阶段内也串行）。
 * 每个子项缓冲 stdout/stderr；成功只打印摘要，失败打印完整输出并停止后续阶段。
 *
 * 模式（docs/06-engineering/testing-and-visual.md §3）：
 * - 默认：全量门禁（与 CI 同口径）；
 * - `--incremental -- <files...>`：按改动范围收窄（pre-push 使用）；
 * - `--since[=<ref>]`：相对 ref（默认上游分支）的已提交 + 未提交改动走增量（`pnpm verify:fast`）。
 * 增量判定见 scripts/lib/change-scope.mjs；命中依赖/配置/门禁改动时自动回退全量。
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { planGate, selfTest } from './lib/change-scope.mjs';

const ROOT = process.cwd();
const ARGV = process.argv.slice(2);
const SERIAL = ARGV.includes('--serial');
const startedAt = performance.now();

if (ARGV.includes('--self-test')) {
  selfTest();
  process.exit(0);
}

const node = (name, script, ...args) => ({ name, cmd: process.execPath, args: [script, ...args] });
const pnpm = (name, ...args) => ({ name, cmd: 'pnpm', args });

/** 与改动范围无关、均为亚秒～秒级的仓库级静态检查：增量模式也全量跑 */
const CHEAP_STATIC = [
  pnpm('hygiene', 'hygiene'),
  node('font-units', 'scripts/check-font-units.mjs'),
  node('core-structure', 'scripts/check-core-structure.mjs'),
  node('doc-refs', 'scripts/check-doc-refs.mjs'),
  pnpm('licenses', 'license:check'),
  node('notices', 'scripts/gen-third-party-notices.mjs', '--check'),
  node('symbols', 'scripts/build-symbol-glyphs.mjs', '--check'),
  node('visual-baselines', 'scripts/check-visual-baselines.mjs'),
  node('casts', 'scripts/check-casts.mjs'),
  node('arch-ratchets', 'scripts/check-arch-ratchets.mjs'),
];
// lint / typecheck 走本地缓存（eslint --cache、tsc --incremental），结果与无缓存等价
const LINT = pnpm('lint', 'lint');
const TYPECHECK = pnpm('typecheck', 'typecheck');
const BUILD = pnpm('build', 'build');
const PRETTIER = [
  'exec',
  'prettier',
  '--check',
  '--cache',
  '--cache-strategy',
  'content',
  '--cache-location',
  '.cache/prettier/.prettiercache',
];

function fullStages() {
  return [
    {
      title: '阶段 1：静态快检',
      tasks: [...CHEAP_STATIC, pnpm('prettier', ...PRETTIER, '.')],
    },
    {
      title: '阶段 2：静态分析与单测',
      // 根 vitest 一次跑全部 projects（含 app-dom）；`pnpm -r test` 会漏掉无 test 脚本的 app 包
      tasks: [LINT, TYPECHECK, pnpm('tests', 'test')],
    },
    { title: '阶段 3：构建与产物门禁', tasks: [BUILD] },
  ];
}

function incrementalStages(plan) {
  const prettier =
    plan.existing.length > 0
      ? [pnpm('prettier', ...PRETTIER, '--ignore-unknown', ...plan.existing)]
      : [];
  // 沿模块依赖图只跑受影响的测试；无源文件改动时跳过。
  // 显式开启 --isolate --fileParallelism：避开 Vitest 5 在 `vitest related` 下
  // `jsdom → node` 同 worker 切换时跳过 setupFiles 的缺陷，且增量文件数少，耗时仍短于 typecheck
  const tests =
    plan.testTargets.length > 0
      ? [
          pnpm(
            'tests(related)',
            'exec',
            'vitest',
            'related',
            '--run',
            '--isolate',
            '--fileParallelism',
            '--passWithNoTests',
            ...plan.testTargets,
          ),
        ]
      : [];
  return [
    { title: '阶段 1：静态快检', tasks: [...CHEAP_STATIC, ...prettier] },
    { title: '阶段 2：静态分析与单测', tasks: [LINT, TYPECHECK, ...tests] },
    ...(plan.needBuild ? [{ title: '阶段 3：构建与产物门禁', tasks: [BUILD] }] : []),
  ];
}

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
}

/** --since：相对 ref 的已提交改动 + 工作区未提交/未跟踪改动；拿不到基线返回 null */
function filesSince(ref) {
  try {
    const base =
      ref ?? git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'])[0];
    if (!base) return null;
    return [
      ...new Set([
        ...git(['diff', '--name-only', `${base}...HEAD`]),
        ...git(['diff', '--name-only', 'HEAD']),
        ...git(['ls-files', '--others', '--exclude-standard']),
      ]),
    ];
  } catch {
    return null;
  }
}

/** undefined = 全量；null = 无法确定基线；数组 = 改动文件 */
function resolveChangedFiles() {
  if (ARGV.includes('--incremental')) {
    const sep = ARGV.indexOf('--');
    return sep >= 0 ? ARGV.slice(sep + 1) : [];
  }
  const since = ARGV.find((a) => a === '--since' || a.startsWith('--since='));
  if (!since) return undefined;
  return filesSince(since.includes('=') ? since.slice('--since='.length) : undefined);
}

function selectStages() {
  const files = resolveChangedFiles();
  if (files === undefined) return fullStages();
  if (files === null) {
    console.log('[verify] 无法确定改动基线，回退全量门禁');
    return fullStages();
  }
  const plan = planGate(files, (f) => existsSync(resolve(ROOT, f)));
  if (plan.mode === 'full') {
    console.log(`[verify] 增量判定回退全量：${plan.reason}`);
    return fullStages();
  }
  console.log(
    `[verify] 增量门禁：${files.length} 个改动文件，related 单测入口 ${plan.testTargets.length} 个，` +
      `构建${plan.needBuild ? '执行' : '跳过（仅测试/文档改动）'}`,
  );
  return incrementalStages(plan);
}

const stages = selectStages();

function runTask(task) {
  return new Promise((resolve) => {
    const start = performance.now();
    const child = spawn(task.cmd, task.args, {
      cwd: ROOT,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    let settled = false;
    const finish = (code, signal, error) => {
      if (settled) return;
      settled = true;
      resolve({
        name: task.name,
        ok: code === 0 && !signal && !error,
        code,
        signal,
        error,
        stdout,
        stderr,
        ms: performance.now() - start,
      });
    };
    child.on('error', (err) => finish(null, null, err));
    child.on('close', (code, signal) => finish(code, signal, null));
  });
}

async function runStage(stage, index) {
  const stageStart = performance.now();
  const results = [];
  if (SERIAL) {
    for (const task of stage.tasks) results.push(await runTask(task));
  } else {
    results.push(...(await Promise.all(stage.tasks.map((task) => runTask(task)))));
  }
  for (const r of results) {
    const status = r.ok ? 'PASS' : 'FAIL';
    console.log(`[${status}] ${r.name} (${(r.ms / 1000).toFixed(2)}s)`);
  }
  const failed = results.filter((r) => !r.ok);
  if (failed.length > 0) {
    console.error(`\n[verify] ${stage.title}失败（${failed.length} 项）`);
    for (const r of failed) {
      console.error(`\n===== ${r.name} stdout =====`);
      console.error(r.stdout || '(empty)');
      console.error(`===== ${r.name} stderr =====`);
      console.error(r.stderr || '(empty)');
      if (r.error) console.error(String(r.error));
      if (r.signal) console.error(`signal: ${r.signal}`);
      if (r.code !== null) console.error(`exit: ${r.code}`);
    }
    console.error(
      `\n[verify] 阶段 ${index + 1} 用时 ${((performance.now() - stageStart) / 1000).toFixed(2)}s`,
    );
    return false;
  }
  console.log(
    `[verify] ${stage.title}通过，用时 ${((performance.now() - stageStart) / 1000).toFixed(2)}s`,
  );
  return true;
}

let ok = true;
for (let i = 0; i < stages.length; i++) {
  ok = await runStage(stages[i], i);
  if (!ok) break;
}

const total = (performance.now() - startedAt) / 1000;
console.log(`[verify] ${ok ? '全部通过' : '失败'}，总耗时 ${total.toFixed(2)}s`);
if (!ok) process.exitCode = 1;
