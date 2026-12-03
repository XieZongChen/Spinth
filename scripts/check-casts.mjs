#!/usr/bin/env node
/* global process, console */
/**
 * as unknown as 棘轮：只允许下降，不允许回升。扫描非测试源码，按文件计数。
 * 用法：node scripts/check-casts.mjs [--self-test]
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const MAX_PATH = path.join(ROOT, 'scripts/ratchets.json');
const DIRS = ['packages/core/src', 'packages/react/src', 'packages/app/src'];
const PATTERN = /as unknown as/g;

function included(file) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (!rel.startsWith('packages/')) return false;
  if (!/\.(?:ts|tsx)$/.test(rel)) return false;
  const parts = rel.split('/');
  if (parts.includes('__tests__') || parts.includes('e2e')) return false;
  if (/\.(?:test|spec)\./.test(rel)) return false;
  return true;
}

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walk(full, out);
    else if (included(full)) out.push(full);
  }
  return out;
}

function count(text) {
  return (text.match(PATTERN) ?? []).length;
}

function verdict(actual, max) {
  if (actual > max) return 'over';
  if (actual < max) return 'under';
  return 'equal';
}

function selfTest() {
  const cases = [
    ['x as unknown as number', 1],
    ['as unknown as A, as unknown as B', 2],
    ['as unknown', 0],
    ['as unknown as', 1],
  ];
  for (const [text, expected] of cases) {
    if (count(text) !== expected) throw new Error(`self-test count: ${text}`);
  }
  if (!included(path.join(ROOT, 'packages/core/src/base/baseModel.ts'))) {
    throw new Error('self-test include: baseModel');
  }
  if (included(path.join(ROOT, 'packages/core/src/__tests__/x.test.ts'))) {
    throw new Error('self-test exclude: test');
  }
  if (included(path.join(ROOT, 'packages/app/e2e/x.ts'))) {
    throw new Error('self-test exclude: e2e');
  }
  if (verdict(2, 1) !== 'over' || verdict(1, 2) !== 'under' || verdict(1, 1) !== 'equal') {
    throw new Error('self-test verdict');
  }
  console.log('[casts] self-test OK（计数/路径/棘轮 4 组）');
}

function main() {
  selfTest();
  if (process.argv.includes('--self-test')) return;
  const max = JSON.parse(fs.readFileSync(MAX_PATH, 'utf8')).asUnknownAsMax;
  if (!Number.isInteger(max) || max < 0) {
    console.error('[casts] ratchets.json 的 asUnknownAsMax 必须是非负整数');
    process.exit(1);
  }
  const counts = new Map();
  let total = 0;
  for (const dir of DIRS) {
    for (const file of walk(path.join(ROOT, dir))) {
      const n = count(fs.readFileSync(file, 'utf8'));
      if (n > 0) {
        counts.set(path.relative(ROOT, file).split(path.sep).join('/'), n);
        total += n;
      }
    }
  }
  const result = verdict(total, max);
  if (result === 'over') {
    console.error(`[casts] as unknown as 数量回升：${total} > ${max}`);
    for (const [file, n] of [...counts].sort((a, b) => b[1] - a[1])) {
      console.error(`  - ${file}: ${n}`);
    }
    process.exit(1);
  }
  if (result === 'under') {
    console.log(`[casts] OK：${total} < 上限 ${max}；可下调上限至 ${total}`);
  } else {
    console.log(`[casts] OK：${total} / ${max}`);
  }
}

main();
