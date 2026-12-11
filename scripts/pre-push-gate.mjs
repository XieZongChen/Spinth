#!/usr/bin/env node
/* global process, console */
/**
 * pre-push 门禁分发器：
 * - 若本次推送的全部改动均为 Markdown 文档（*.md），仅跑文档快检
 *   （hygiene + doc-refs + prettier），跳过 lint / typecheck / 单测 / 构建；
 * - 若包含非文档改动，把改动文件交给 `scripts/verify.mjs --incremental`：相关单测（vitest related）+
 *   缓存化 lint/typecheck + 按需构建；依赖/配置/门禁脚本改动由 change-scope 回退全量；
 * - 新建远端分支无法确定基线时，回退完整 `pnpm verify`。
 * 全量、乱序与覆盖率门禁由 CI 兜底（docs/06-engineering/testing-and-visual.md §3）。
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = process.cwd();
const ZERO_SHA = '0000000000000000000000000000000000000000';

/** 解析 pre-push stdin 行；返回本次推送覆盖的改动文件列表，null 表示需回退全量门禁 */
export function collectPushedFiles(stdinText, diffFilesFn) {
  const lines = stdinText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return null;

  const files = new Set();
  let sawActivePush = false;
  for (const line of lines) {
    const [, localSha, , remoteSha] = line.split(/\s+/);
    if (!localSha || !remoteSha) return null;
    if (localSha === ZERO_SHA) continue; // 删除远端分支
    sawActivePush = true;
    if (remoteSha === ZERO_SHA) return null; // 新分支无远端基线，保守走全量
    const changed = diffFilesFn(remoteSha, localSha);
    if (changed === null) return null;
    for (const file of changed) files.add(file);
  }
  if (!sawActivePush) return [];
  return [...files];
}

export function isDocsOnly(files) {
  return Array.isArray(files) && files.length > 0 && files.every((f) => /\.md$/i.test(f));
}

function diffFiles(remoteSha, localSha) {
  try {
    const out = execFileSync('git', ['diff', '--name-only', `${remoteSha}..${localSha}`], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    return out.split('\n').filter(Boolean);
  } catch {
    return null;
  }
}

function runCommand(cmd, args) {
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  return res.status ?? 1;
}

function selfTest() {
  const onlyDocs = collectPushedFiles('refs/heads/main aaa refs/heads/main bbb\n', () => [
    'docs/README.md',
    'AGENTS.md',
  ]);
  const mixed = collectPushedFiles('refs/heads/main aaa refs/heads/main bbb\n', () => [
    'docs/README.md',
    'scripts/verify.mjs',
  ]);
  const newBranch = collectPushedFiles(`refs/heads/feat aaa refs/heads/feat ${ZERO_SHA}\n`, () => [
    'docs/README.md',
  ]);
  const delBranch = collectPushedFiles(`refs/heads/old ${ZERO_SHA} refs/heads/old bbb\n`, () => []);
  if (
    !isDocsOnly(onlyDocs) ||
    isDocsOnly(mixed) ||
    newBranch !== null ||
    !Array.isArray(delBranch) ||
    delBranch.length !== 0
  ) {
    console.error('[pre-push] self-test 失败', { onlyDocs, mixed, newBranch, delBranch });
    process.exit(1);
  }
  console.log('[pre-push] self-test OK');
}

function main() {
  if (process.argv.includes('--self-test')) {
    selfTest();
    return;
  }
  const stdinText = process.stdin.isTTY ? '' : readFileSync(0, 'utf8');
  const files = collectPushedFiles(stdinText, diffFiles);

  if (Array.isArray(files) && files.length === 0) {
    console.log('[pre-push] 无代码或文档变更，跳过门禁');
    return;
  }

  if (isDocsOnly(files)) {
    const existing = files.filter((f) => existsSync(resolve(ROOT, f)));
    console.log(`[pre-push] 纯文档推送（${files.length} 个 .md 文件），运行文档快检`);
    const checks = [
      ['pnpm', ['hygiene']],
      [process.execPath, ['scripts/check-doc-refs.mjs']],
      ...(existing.length > 0 ? [['pnpm', ['exec', 'prettier', '--check', ...existing]]] : []),
    ];
    for (const [cmd, args] of checks) {
      const code = runCommand(cmd, args);
      if (code !== 0) process.exit(code);
    }
    console.log('[pre-push] 文档快检通过');
    return;
  }

  const code = Array.isArray(files)
    ? runCommand(process.execPath, ['scripts/verify.mjs', '--incremental', '--', ...files])
    : runCommand('pnpm', ['verify']);
  if (code !== 0) process.exit(code);
}

main();
