#!/usr/bin/env node
/* global process, console */
/**
 * 仓库卫生检查（AGENTS: 文档迭代与仓库卫生）。
 *
 * 入口只负责编排；规则与扫描器在 scripts/lib/hygiene/：
 * - fileRules：路径/隐私/文档历史规则
 * - rules/commentRanges：日期与测试标题规则、注释范围
 * - dateRule/testTitleRule：两个扫描器
 * - localRules：.hygiene.local.json
 * - selfTest：每次运行先自检
 *
 * 用法：node scripts/check-hygiene.mjs [--staged]
 * 默认扫描 git 跟踪的全部文件；--staged 只扫描暂存内容（pre-commit 用）。
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  deniedPaths,
  docsRules,
  FILE_EXEMPTIONS,
  genericRules,
  isCacheScratch,
} from './lib/hygiene/fileRules.mjs';
import { countTraceDates } from './lib/hygiene/dateRule.mjs';
import { countTestTitleTraces } from './lib/hygiene/testTitleRule.mjs';
import { countCommentProcessTraces } from './lib/hygiene/processRule.mjs';
import { loadLocalRules } from './lib/hygiene/localRules.mjs';
import { runSelfTest } from './lib/hygiene/selfTest.mjs';

const ROOT = process.cwd();
const STAGED = process.argv.includes('--staged');
const MAX_TEXT_BYTES = 2 * 1024 * 1024;

function git(args) {
  return execFileSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
}

function isGitRepo() {
  try {
    return git(['rev-parse', '--is-inside-work-tree']).trim() === 'true';
  } catch {
    return false;
  }
}

function listFiles() {
  const out = STAGED
    ? git(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'])
    : git(['ls-files', '-z']);
  return out.split('\0').filter(Boolean);
}

function readText(file) {
  try {
    const text = STAGED ? git(['show', `:${file}`]) : readFileSync(resolve(ROOT, file), 'utf8');
    if (text.length > MAX_TEXT_BYTES || text.includes('\0')) return null;
    return text;
  } catch {
    return null;
  }
}

function main() {
  runSelfTest();
  if (process.argv.includes('--self-test')) return;
  if (!isGitRepo()) {
    console.log('[hygiene] 非 git 仓库，跳过');
    return;
  }

  const local = loadLocalRules(ROOT);
  const escapeRe = (p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const localContentRules = local.patterns.map((p) => ({
    re: new RegExp(escapeRe(p), 'i'),
    reason: '命中本地拒绝词',
  }));
  const localPathRules = local.paths.map((p) => ({
    re: new RegExp(escapeRe(p), 'i'),
    reason: '命中本地拒绝路径',
  }));
  const localScopedRules = local.scoped.map((entry) => ({
    prefix: entry.path,
    rules: entry.patterns
      .filter((p) => typeof p === 'string' && p.length > 0)
      .map((p) => ({ re: new RegExp(escapeRe(p), 'i'), reason: '命中本地拒绝词' })),
  }));

  const findings = [];
  const traceFindings = [];
  const titleFindings = [];
  const processFindings = [];
  const seen = new Set();
  const add = (file, reason) => {
    const key = `${file}\0${reason}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ file, reason });
  };

  for (const file of listFiles()) {
    // 扫描器/规则模块自身包含规则字面量，跳过内容扫描以免自匹配。
    if (file === 'scripts/check-hygiene.mjs' || file.startsWith('scripts/lib/hygiene/')) continue;
    if (STAGED && isCacheScratch(file)) {
      add(file, '.cache 一次性脚本/扫描产物不入库');
    }
    for (const rule of [...deniedPaths, ...localPathRules]) {
      if (rule.re.test(file)) add(file, rule.reason);
    }
    const text = readText(file);
    if (text === null) continue;
    for (const hit of countTraceDates(file, text)) traceFindings.push({ file, ...hit });
    for (const hit of countTestTitleTraces(file, text)) titleFindings.push({ file, ...hit });
    for (const hit of countCommentProcessTraces(file, text)) processFindings.push({ file, ...hit });
    const isDoc = file.startsWith('docs/') || file === 'AGENTS.md';
    const scopedRules = localScopedRules
      .filter((s) => file.startsWith(s.prefix))
      .flatMap((s) => s.rules);
    const rules = [
      ...genericRules,
      ...localContentRules,
      ...scopedRules,
      ...(isDoc ? docsRules : []),
    ];
    const exempt = FILE_EXEMPTIONS.get(file) ?? new Set();
    for (const rule of rules) {
      if (exempt.has(rule.reason)) continue;
      if (rule.re.test(text)) add(file, rule.reason);
    }
  }

  if (
    findings.length === 0 &&
    traceFindings.length === 0 &&
    titleFindings.length === 0 &&
    processFindings.length === 0
  ) {
    console.log(`[hygiene] OK (${STAGED ? 'staged' : 'tracked'} files)`);
    return;
  }

  if (findings.length > 0) {
    console.error('[hygiene] 发现需要处理的仓库卫生问题：');
    for (const { file, reason } of findings) {
      console.error(`  - ${file}: ${reason}`);
    }
    console.error(
      '[hygiene] 本机文档/代理文件请移到本机忽略目录；docs 请改写为当前事实，不写历史。',
    );
  }
  if (traceFindings.length > 0) {
    console.error('[hygiene] 发现日期痕迹（注释/文档只写当前事实）：');
    for (const { file, line, snippet } of traceFindings) {
      console.error(`  - ${file}:${line}: ${snippet}`);
    }
    console.error('[hygiene] 删除日期；格式样例放 docs/20-project-file.md 或 specs/。');
  }
  if (titleFindings.length > 0) {
    console.error('[hygiene] 测试标题含日期/批次/轮次/审查痕迹：');
    for (const { file, line, snippet } of titleFindings) {
      console.error(`  - ${file}:${line}: ${snippet}`);
    }
    console.error('[hygiene] 测试标题只描述行为与断言；过程信息写入 specs/ 或 git 提交信息。');
  }
  if (processFindings.length > 0) {
    console.error('[hygiene] 注释含批次/过程编号或残句：');
    for (const { file, line, snippet } of processFindings) {
      console.error(`  - ${file}:${line}: ${snippet}`);
    }
    console.error('[hygiene] 保留“为什么”，删掉批次/轮次与孤立括号。');
  }
  process.exitCode = 1;
}

main();
