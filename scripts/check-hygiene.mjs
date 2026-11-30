#!/usr/bin/env node
/* global process, console */
/**
 * 仓库卫生检查（AGENTS: 文档迭代与仓库卫生）。
 *
 * 拦截三类问题：
 * 1. 本机文档被跟踪：HANDOFF*、*handoff*、本地代理目录等；
 * 2. 本机隐私：绝对 home 路径、邮箱、疑似密钥——对**所有**跟踪文件生效（含 specs/）；
 *    本地拒绝词可写 .hygiene.local.json，denyPatternsIn 支持按路径前缀生效；
 * 3. 文档历史记录：变更/历史/验收记录章节、PR 编号、带日期的“已实现/已修复”叙事、
 *    commit 哈希。docs 只写当前事实，历史由 git 提交信息承载。
 *
 * 用法：node scripts/check-hygiene.mjs [--staged]
 * 默认扫描 git 跟踪的全部文件；--staged 只扫描暂存内容（pre-commit 用）。
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';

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

const deniedPaths = [
  { re: /(^|\/)HANDOFF[^/]*$/i, reason: '本机文档不入库' },
  { re: /(^|\/)[^/]*handoff[^/]*$/i, reason: '本机文档不入库' },
  { re: /(^|\/)\.env(\.local)?$/i, reason: '.env 不入库' },
];

const genericRules = [
  {
    re: /(?:^|[\s"'`=([{<])\/(?:Users|home)\/[^/\s]+/m,
    reason: '本机绝对路径',
  },
  { re: /[A-Za-z]:\\Users\\/i, reason: '本机绝对路径（Windows）' },
  {
    re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/,
    reason: '邮箱地址',
  },
  {
    re: /(?:ghp_|github_pat_|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/,
    reason: '疑似密钥/私钥',
  },
];

/**
 * 逐文件豁免（按 reason 精确匹配，不放宽整类规则）：
 * THIRD_PARTY_NOTICES.md 由脚本生成，必须逐字保留上游版权行，其中含上游作者
 * 公开邮箱——与本机隐私无关；同文件的其他规则（本机路径/密钥/拒绝词）照常生效。
 */
const FILE_EXEMPTIONS = new Map([['THIRD_PARTY_NOTICES.md', new Set(['邮箱地址'])]]);

const docsRules = [
  {
    re: /^\s*#{1,6}\s*(?:\d+[.、]\s*)?(?:变更记录|更新记录|历史记录|验收记录|实施记录)(?:\s|$|[（(：:])/m,
    reason: '文档不写历史/验收流水账',
  },
  { re: /\bPR[1-9][0-9]?\b/, reason: '文档不写 PR 编号' },
  {
    re: /已(?:实现|修复|完成|上线|冻结)（20\d{2}-/,
    reason: '文档不写带日期的历史状态',
  },
  { re: /\bcommit\s+[0-9a-f]{7,40}\b/i, reason: '文档不写提交哈希' },
];

function loadLocalRules() {
  const path = resolve(ROOT, '.hygiene.local.json');
  if (!existsSync(path)) return { patterns: [], paths: [], scoped: [] };
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8'));
    return {
      patterns: Array.isArray(raw.denyPatterns)
        ? raw.denyPatterns.filter((v) => typeof v === 'string' && v.length > 0)
        : [],
      paths: Array.isArray(raw.denyPaths)
        ? raw.denyPaths.filter((v) => typeof v === 'string' && v.length > 0)
        : [],
      // 按路径前缀生效的本地拒绝词（如 specs/ 的参考项目名）——只在本机，
      // 名称本身不入库
      scoped: Array.isArray(raw.denyPatternsIn)
        ? raw.denyPatternsIn.filter(
            (e) =>
              e && typeof e.path === 'string' && e.path.length > 0 && Array.isArray(e.patterns),
          )
        : [],
    };
  } catch {
    console.warn('[hygiene] .hygiene.local.json 解析失败，忽略本地拒绝词');
    return { patterns: [], paths: [], scoped: [] };
  }
}

/**
 * 日期痕迹规则（docs/15 + AGENTS：注释与 docs 只写当前事实）：
 * 完整日期与「只到月」都拦；月份 01-12 校验避免误伤 2019-2026 年份区间。
 * 代码/配置只看注释行（测试标题、时间戳夹具是数据，不是过程痕迹）；docs 全文。
 * docs/20 的 manifest 示例 createdAt 是格式样例，按路径精确豁免。
 */
const DATE_RE = /\b20\d{2}-(?:0[1-9]|1[0-2])(?:-[0-3]\d)?\b/g;
const TRACE_EXEMPT = new Set(['docs/20-project-file.md']);

function isTraceScoped(file) {
  if (file === 'AGENTS.md' || file.startsWith('specs/') || TRACE_EXEMPT.has(file)) return false;
  if (file.startsWith('docs/')) return true;
  if (file.startsWith('packages/') || file.startsWith('scripts/') || file.startsWith('.github/'))
    return true;
  if (!file.includes('/')) {
    return (
      /\.(?:ts|tsx|js|mjs|json|yml|yaml|css|html)$/.test(file) ||
      /^\.(?:prettierignore|gitignore|npmrc|nvmrc|editorconfig)$/.test(file) ||
      file === 'pnpm-workspace.yaml'
    );
  }
  return false;
}

/** TS/JS/JSON 用 AST 注释范围；CSS/HTML/YAML 用词法范围；packages 的 md 走全文 */
function commentRanges(file, text) {
  if (/\.(?:ts|tsx|js|mjs|json)$/.test(file)) {
    const kind = file.endsWith('.tsx')
      ? ts.ScriptKind.TSX
      : file.endsWith('.ts')
        ? ts.ScriptKind.TS
        : file.endsWith('.json')
          ? ts.ScriptKind.JSON
          : ts.ScriptKind.JS;
    try {
      const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
      const map = new Map();
      const add = (ranges) => {
        for (const r of ranges ?? []) map.set(r.pos, r);
      };
      const visit = (node) => {
        add(ts.getLeadingCommentRanges(text, node.pos));
        add(ts.getTrailingCommentRanges(text, node.end));
        node.forEachChild(visit);
      };
      visit(sf);
      add(ts.getLeadingCommentRanges(text, sf.endOfFileToken.pos));
      add(ts.getTrailingCommentRanges(text, sf.endOfFileToken.end));
      return [...map.values()].map((r) => [r.pos, r.end]);
    } catch {
      return [];
    }
  }
  if (file.endsWith('.css')) {
    return [...text.matchAll(/\/\*[\s\S]*?\*\//g)].map((m) => [m.index, m.index + m[0].length]);
  }
  if (file.endsWith('.html')) {
    return [...text.matchAll(/<!--[\s\S]*?-->/g)].map((m) => [m.index, m.index + m[0].length]);
  }
  if (/\.(?:yml|yaml)$/.test(file) || file.startsWith('.') || !file.includes('.')) {
    const out = [];
    let off = 0;
    for (const line of text.split('\n')) {
      const hash = line.indexOf('#');
      if (hash >= 0) out.push([off + hash, off + line.length]);
      off += line.length + 1;
    }
    return out;
  }
  return [];
}

function countTraceDates(file, text) {
  if (!isTraceScoped(file)) return [];
  const ranges =
    file.endsWith('.md') || file.startsWith('docs/')
      ? [[0, text.length]]
      : commentRanges(file, text);
  if (ranges.length === 0) return [];
  const lines = text.split('\n');
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  const lineOf = (pos) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (starts[mid] <= pos) lo = mid + 1;
      else hi = mid - 1;
    }
    return hi;
  };
  const hits = new Map();
  for (const [start, end] of ranges) {
    const slice = text.slice(start, end);
    for (const m of slice.matchAll(DATE_RE)) {
      const line = lineOf(start + (m.index ?? 0)) + 1;
      if (!hits.has(line)) hits.set(line, (lines[line - 1] ?? '').trim().slice(0, 200));
    }
  }
  return [...hits.entries()].map(([line, snippet]) => ({ line, snippet }));
}

/** 测试标题过程痕迹（add-on）：只查 describe/it/test 的首个字符串参数，夹具字符串不拦 */
const TITLE_TRACE_RULES = [
  /\b20\d{2}-(?:0[1-9]|1[0-2])(?:-[0-3]\d)?\b/,
  /Batch\s*\d+/,
  /批次/,
  /第[一二三四五六七八九十\d]+\s*轮/,
  /[一二三四五六七八九十\d]+\s*轮\s*(?:审查|复审|返工|拍板)/,
  /\d+\s*轮\s*[🟠🟡🔴]/u,
  /复审|返工|揪出|实锤|审计补测/,
  /\bREVIEW\b/i,
];

function countTestTitleTraces(file, text) {
  if (!/\.(?:test|spec)\.tsx?$/.test(file)) return [];
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  let sf;
  try {
    sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  } catch {
    return [];
  }
  const hits = [];
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const e = node.expression;
      const name = ts.isIdentifier(e)
        ? e.text
        : ts.isPropertyAccessExpression(e)
          ? e.name.text
          : '';
      if (name === 'describe' || name === 'it' || name === 'test') {
        const arg = node.arguments[0];
        if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) {
          const title = arg.text;
          if (TITLE_TRACE_RULES.some((re) => re.test(title))) {
            const { line } = sf.getLineAndCharacterOfPosition(arg.getStart(sf));
            hits.push({ line: line + 1, snippet: title.slice(0, 200) });
          }
        }
      }
    }
    node.forEachChild(visit);
  };
  visit(sf);
  return hits;
}

/** 每次运行先自检：正/负夹具，防止规则被静默改坏 */
function runSelfTest() {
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

function main() {
  runSelfTest();
  if (process.argv.includes('--self-test')) return;
  if (!isGitRepo()) {
    console.log('[hygiene] 非 git 仓库，跳过');
    return;
  }

  const local = loadLocalRules();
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
  const seen = new Set();
  const add = (file, reason) => {
    const key = `${file}\0${reason}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ file, reason });
  };

  for (const file of listFiles()) {
    // 扫描器自身包含规则字面量，跳过内容扫描以免自匹配。
    if (file === 'scripts/check-hygiene.mjs') continue;
    for (const rule of [...deniedPaths, ...localPathRules]) {
      if (rule.re.test(file)) add(file, rule.reason);
    }
    const text = readText(file);
    if (text === null) continue;
    for (const hit of countTraceDates(file, text)) traceFindings.push({ file, ...hit });
    for (const hit of countTestTitleTraces(file, text)) titleFindings.push({ file, ...hit });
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

  if (findings.length === 0 && traceFindings.length === 0 && titleFindings.length === 0) {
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
  process.exitCode = 1;
}

main();
