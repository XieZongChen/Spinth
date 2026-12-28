#!/usr/bin/env node
/* global process, console */
/**
 * 架构护栏 AST 棘轮：只允许下降，不允许回升。
 * 1. horizontalTypeLiteralsMax：platform/ 与 board/（白名单外）值域中的控件类型字面量；
 * 2. postConstructHooksMax：board/assembly/ 中的构造后补线赋值（onXxx / *Probe|Delegate|Hook|Guard）。
 * 用法：node scripts/check-arch-ratchets.mjs [--self-test]
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const ROOT = path.resolve(import.meta.dirname, '..');
const RATCHETS_PATH = path.join(ROOT, 'scripts/ratchets.json');

const HORIZONTAL_DIRS = [
  'packages/core/src/traits',
  'packages/core/src/platform',
  'packages/core/src/board',
];
const ASSEMBLY_DIRS = ['packages/core/src/board/assembly'];

const HORIZONTAL_EXCLUDED_PREFIXES = [
  'packages/core/src/board/templates/',
  'packages/core/src/board/dev/',
];
const HORIZONTAL_EXCLUDED_FILES = new Set([
  'packages/core/src/board/api/boardMermaid.ts',
  'packages/core/src/board/assembly/widgetRuntime.ts',
]);

export const WIDGET_TYPE_LITERALS = [
  'SHAPE',
  'TEXT',
  'STICKY',
  'LINE',
  'PEN',
  'IMAGE',
  'SYMBOL',
  'FRAME',
  'LIFELINE',
  'ACTIVATION',
  'COMPARTMENT',
  'MIND_MAP',
  'ORG_CHART',
];
const WIDGET_TYPE_SET = new Set(WIDGET_TYPE_LITERALS);
const POST_CONSTRUCT_HOOK_RE = /^(on[A-Z]\w*|\w*(Probe|Delegate|Hook|Guard))$/;

function toRel(file) {
  return path.relative(ROOT, file).split(path.sep).join('/');
}

function isCoreSourceTs(rel) {
  if (!rel.endsWith('.ts')) return false;
  const parts = rel.split('/');
  if (parts.includes('__tests__') || parts.includes('e2e')) return false;
  if (/\.(?:test|spec)\./.test(rel)) return false;
  return true;
}

function includedHorizontal(file) {
  const rel = toRel(file);
  if (!isCoreSourceTs(rel)) return false;
  if (
    !rel.startsWith('packages/core/src/traits/') &&
    !rel.startsWith('packages/core/src/platform/') &&
    !rel.startsWith('packages/core/src/board/')
  ) {
    return false;
  }
  if (HORIZONTAL_EXCLUDED_FILES.has(rel)) return false;
  if (HORIZONTAL_EXCLUDED_PREFIXES.some((p) => rel.startsWith(p))) return false;
  return true;
}

function includedAssembly(file) {
  const rel = toRel(file);
  if (!isCoreSourceTs(rel)) return false;
  return rel.startsWith('packages/core/src/board/assembly/');
}

function walk(dir, filter, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walk(full, filter, out);
    else if (filter(full)) out.push(full);
  }
  return out;
}

function countHorizontalTypeLiterals(text, fileName = 'sample.ts') {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  let total = 0;
  function visit(node) {
    if (ts.isTypeNode(node)) return;
    if (ts.isStringLiteral(node) && WIDGET_TYPE_SET.has(node.text)) {
      total++;
      return;
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return total;
}

function countPostConstructHooks(text, fileName = 'sample.ts') {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  let total = 0;
  function visit(node) {
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(node.left) &&
      POST_CONSTRUCT_HOOK_RE.test(node.left.name.text)
    ) {
      total++;
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return total;
}

function verdict(actual, max) {
  if (actual > max) return 'over';
  if (actual < max) return 'under';
  return 'equal';
}

function selfTest() {
  const literalCases = [
    ["const t = 'SHAPE'; if (t === 'LINE') {}", 2],
    ["type T = 'SHAPE' | 'LINE'; const x = a as 'TEXT';", 0],
    ["const s = new Set(['STICKY', 'FRAME', 'OTHER']);", 2],
    ["// 'SHAPE'\nconst msg = 'not a SHAPE';", 0],
  ];
  for (const [code, expected] of literalCases) {
    if (countHorizontalTypeLiterals(code) !== expected) {
      throw new Error(`self-test horizontal literals: ${code}`);
    }
  }

  const hookCases = [
    ['selector.onActivate = () => {};', 1],
    ['lineService.editingProbe = fn; selector.treeDragDelegate = svc;', 2],
    ['selector.lineGestureHook = fn; svc.editGuard = g;', 2],
    ['const x = selector.onActivate; if (a.onActivate === b) {}', 0],
    ['sdk.selector = selector; sdk.gridSnap = gridSnap;', 0],
  ];
  for (const [code, expected] of hookCases) {
    if (countPostConstructHooks(code) !== expected) {
      throw new Error(`self-test post-construct hooks: ${code}`);
    }
  }

  if (!includedHorizontal(path.join(ROOT, 'packages/core/src/traits/styleableTrait.ts'))) {
    throw new Error('self-test include horizontal: traits');
  }
  if (!includedHorizontal(path.join(ROOT, 'packages/core/src/platform/selector/selectorVm.ts'))) {
    throw new Error('self-test include horizontal: platform');
  }
  if (!includedHorizontal(path.join(ROOT, 'packages/core/src/board/api/multiSelectActionBar.ts'))) {
    throw new Error('self-test include horizontal: board');
  }
  for (const excluded of [
    'packages/core/src/board/templates/flowchart.ts',
    'packages/core/src/board/dev/debug.ts',
    'packages/core/src/board/api/boardMermaid.ts',
    'packages/core/src/board/assembly/widgetRuntime.ts',
    'packages/core/src/platform/__tests__/a.test.ts',
  ]) {
    if (includedHorizontal(path.join(ROOT, excluded))) {
      throw new Error(`self-test exclude horizontal: ${excluded}`);
    }
  }
  if (
    !includedAssembly(path.join(ROOT, 'packages/core/src/board/assembly/boardAssemblyTools.ts'))
  ) {
    throw new Error('self-test include assembly');
  }
  if (includedAssembly(path.join(ROOT, 'packages/core/src/board/api/boardCommands.ts'))) {
    throw new Error('self-test exclude assembly');
  }
  if (verdict(2, 1) !== 'over' || verdict(1, 2) !== 'under' || verdict(1, 1) !== 'equal') {
    throw new Error('self-test verdict');
  }
  console.log('[arch-ratchets] self-test OK（字面量/补线/路径/棘轮 4 组）');
}

function scan(dirs, filter, counter) {
  const counts = new Map();
  let total = 0;
  for (const dir of dirs) {
    for (const file of walk(path.join(ROOT, dir), filter)) {
      const n = counter(fs.readFileSync(file, 'utf8'), file);
      if (n > 0) {
        counts.set(toRel(file), n);
        total += n;
      }
    }
  }
  return { total, counts };
}

function checkRatchet(label, key, max, { total, counts }) {
  if (!Number.isInteger(max) || max < 0) {
    console.error(`[arch-ratchets] ratchets.json 的 ${key} 必须是非负整数`);
    return false;
  }
  const result = verdict(total, max);
  if (result === 'over') {
    console.error(`[arch-ratchets] ${label}数量回升：${total} > ${max}`);
    for (const [file, n] of [...counts].sort((a, b) => b[1] - a[1])) {
      console.error(`  - ${file}: ${n}`);
    }
    return false;
  }
  if (result === 'under') {
    console.log(`[arch-ratchets] ${label} OK：${total} < 上限 ${max}；可下调 ${key} 至 ${total}`);
  } else {
    console.log(`[arch-ratchets] ${label} OK：${total} / ${max}`);
  }
  return true;
}

function main() {
  selfTest();
  if (process.argv.includes('--self-test')) return;
  const ratchets = JSON.parse(fs.readFileSync(RATCHETS_PATH, 'utf8'));
  const okHorizontal = checkRatchet(
    '横向类型字面量',
    'horizontalTypeLiteralsMax',
    ratchets.horizontalTypeLiteralsMax,
    scan(HORIZONTAL_DIRS, includedHorizontal, countHorizontalTypeLiterals),
  );
  const okHooks = checkRatchet(
    '组合根构造后补线',
    'postConstructHooksMax',
    ratchets.postConstructHooksMax,
    scan(ASSEMBLY_DIRS, includedAssembly, countPostConstructHooks),
  );
  if (!okHorizontal || !okHooks) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  main();
}
