#!/usr/bin/env node
/* global process, console */
/**
 * 三阶段门禁编排：阶段间串行，阶段内并发（--serial 时阶段内也串行）。
 * 每个子项缓冲 stdout/stderr；成功只打印摘要，失败打印完整输出并停止后续阶段。
 */
import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';

const ROOT = process.cwd();
const SERIAL = process.argv.includes('--serial');
const startedAt = performance.now();

const stages = [
  {
    title: '阶段 1：静态快检',
    tasks: [
      { name: 'hygiene', cmd: 'pnpm', args: ['hygiene'] },
      { name: 'font-units', cmd: process.execPath, args: ['scripts/check-font-units.mjs'] },
      { name: 'doc-refs', cmd: process.execPath, args: ['scripts/check-doc-refs.mjs'] },
      { name: 'prettier', cmd: 'pnpm', args: ['exec', 'prettier', '--check', '.'] },
      { name: 'licenses', cmd: 'pnpm', args: ['license:check'] },
      {
        name: 'notices',
        cmd: process.execPath,
        args: ['scripts/gen-third-party-notices.mjs', '--check'],
      },
      {
        name: 'symbols',
        cmd: process.execPath,
        args: ['scripts/build-symbol-glyphs.mjs', '--check'],
      },
      {
        name: 'visual-baselines',
        cmd: process.execPath,
        args: ['scripts/check-visual-baselines.mjs'],
      },
      { name: 'casts', cmd: process.execPath, args: ['scripts/check-casts.mjs'] },
    ],
  },
  {
    title: '阶段 2：静态分析与单测',
    tasks: [
      { name: 'lint', cmd: 'pnpm', args: ['lint'] },
      { name: 'typecheck', cmd: 'pnpm', args: ['typecheck'] },
      // 根 vitest 一次跑全部 projects（含 app-dom）；`pnpm -r test` 会漏掉无 test 脚本的 app 包
      { name: 'tests', cmd: 'pnpm', args: ['test'] },
    ],
  },
  {
    title: '阶段 3：构建与产物门禁',
    tasks: [{ name: 'build', cmd: 'pnpm', args: ['build'] }],
  },
];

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
