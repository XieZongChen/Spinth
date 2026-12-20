/* global console */
/**
 * 仓库卫生规则与扫描器单源（scripts/check-hygiene.mjs 只负责编排）。
 *
 * 合并自原 commentRanges/dateRule/fileRules/localRules/processRule/rules/testTitleRule
 * 七个微模块：范围计算、规则表、三个扫描器与本地规则加载同住一处，避免
 * 行号二分与扫描循环在多个文件里各写一遍。
 */
import ts from 'typescript';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** 路径/隐私/文档历史规则 */
export const deniedPaths = [
  { re: /(^|\/)HANDOFF[^/]*$/i, reason: '本机文档不入库' },
  { re: /(^|\/)[^/]*handoff[^/]*$/i, reason: '本机文档不入库' },
  { re: /(^|\/)\.env(\.local)?$/i, reason: '.env 不入库' },
];

export const genericRules = [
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

/** 逐文件豁免（按 reason 精确匹配） */
export const FILE_EXEMPTIONS = new Map([['THIRD_PARTY_NOTICES.md', new Set(['邮箱地址'])]]);

/** 一次性脚本/扫描产物目录（staged 模式也拦截） */
export const isCacheScratch = (file) => file.startsWith('.cache/');

export const docsRules = [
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

export const DATE_RE = /\b20\d{2}-(?:0[1-9]|1[0-2])(?:-[0-3]\d)?\b/g;
export const TRACE_EXEMPT = new Set(['docs/02-data-and-storage/project-file.md']);

export function isTraceScoped(file) {
  if (file.startsWith('specs/') || TRACE_EXEMPT.has(file)) return false;
  if (file === 'AGENTS.md' || file.startsWith('docs/')) return true;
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

/** TS/JS/JSON 用 AST 注释范围；CSS/HTML/YAML 用词法范围 */
export function commentRanges(file, text) {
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

/** 在一组文本范围内扫描多个正则；按行去重并返回首个命中行片段 */
function scanRanges(text, ranges, regexes) {
  if (ranges.length === 0 || regexes.length === 0) return [];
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
  const globals = regexes.map(
    (re) => new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`),
  );
  for (const [start, end] of ranges) {
    const slice = text.slice(start, end);
    for (const global of globals) {
      for (const m of slice.matchAll(global)) {
        const line = lineOf(start + (m.index ?? 0)) + 1;
        if (!hits.has(line)) hits.set(line, (lines[line - 1] ?? '').trim().slice(0, 200));
      }
    }
  }
  return [...hits.entries()].map(([line, snippet]) => ({ line, snippet }));
}

/** 过程编号/迁移叙事/残句（注释范围）：三分批、批次 A1、批 A/批 3、Step/Batch、迁入/迁出/随迁/迁移前、孤立括号 */
export const PROCESS_TRACE_RULES = [
  /三分批/,
  /批次\s*[A-Z0-9]/,
  /(?<![单首每多第])批\s*[A-Z]/,
  /(?<![单首每多第一二三四五六七八九十两0-9])批\s*\d+(?:\.\d+)?/,
  /\b(?:Step|Batch)\s*\d+\b/,
  /迁出|迁入|随迁|迁移前/,
  /（\s*·|·\s*）/,
  /（）|（\s*[，,]|[，,]\s*）/,
];

/** 测试标题过程痕迹：日期/Batch/轮次/审查词 + 过程规则公共尾部 */
export const TITLE_TRACE_RULES = [
  /\b20\d{2}-(?:0[1-9]|1[0-2])(?:-[0-3]\d)?\b/,
  /Batch\s*\d+/,
  /批次/,
  /第[一二三四五六七八九十\d]+\s*轮/,
  /[一二三四五六七八九十\d]+\s*轮\s*(?:审查|复审|返工|拍板)/,
  /\d+\s*轮\s*[🟠🟡🔴]/u,
  /复审|返工|揪出|实锤|审计补测/,
  /\bREVIEW\b/i,
  ...PROCESS_TRACE_RULES,
];

/** 日期痕迹（md/docs 全文；其余只扫注释范围） */
export function countTraceDates(file, text, ranges) {
  if (!isTraceScoped(file)) return [];
  const eff =
    file.endsWith('.md') || file.startsWith('docs/')
      ? [[0, text.length]]
      : (ranges ?? commentRanges(file, text));
  return scanRanges(text, eff, [DATE_RE]);
}

/** 注释过程痕迹；docs/specs/AGENTS 不扫（由 docs 清理与自检覆盖，避免正常用语误报） */
export function countCommentProcessTraces(file, text, ranges) {
  if (file.startsWith('docs/') || file.startsWith('specs/') || file === 'AGENTS.md') return [];
  return scanRanges(text, ranges ?? commentRanges(file, text), PROCESS_TRACE_RULES);
}

/** 测试标题过程痕迹：只查 describe/it/test 的首个字符串参数 */
export function countTestTitleTraces(file, text) {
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

/** 本地拒绝词（.hygiene.local.json；不存在/解析失败都安全降级） */
export function loadLocalRules(root) {
  const path = resolve(root, '.hygiene.local.json');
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
