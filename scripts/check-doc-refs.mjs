#!/usr/bin/env node
/* global process, console */
/**
 * 文档锚点检查：packages/ scripts/ 中的 docs/NN §M(.K) 与 specs/<name>.md 引用
 * 必须指向存在的篇目标题 / 文件。纯 node stdlib；--self-test 先跑正负夹具。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = process.cwd();
const DOC_REF = /docs\/(\d{2})(?:-[a-z0-9-]+)?\s*§\s*(\d+)(?:\.(\d+))?/gi;
const SPEC_REF = /specs\/([A-Za-z0-9._-]+\.md)\b/g;

function docsIndex() {
  const dir = resolve(ROOT, 'docs');
  const map = new Map();
  for (const name of readdirSync(dir)) {
    const m = name.match(/^(\d{2})-.+\.md$/);
    if (m) map.set(m[1], resolve(dir, name));
  }
  return map;
}

function headingSet(file) {
  const text = readFileSync(file, 'utf8');
  const out = new Set();
  for (const line of text.split('\n')) {
    const m = line.match(/^#{2,6}\s+(\d+)\.(\d+)\b/) ?? line.match(/^#{2,6}\s+(\d+)\.\s/);
    if (!m) continue;
    out.add(m[2] === undefined ? m[1] : `${m[1]}.${m[2]}`);
  }
  return out;
}

function validateText(text, docs) {
  const errors = [];
  const cache = new Map();
  const headings = (num) => {
    if (!cache.has(num)) cache.set(num, headingSet(docs.get(num)));
    return cache.get(num);
  };
  for (const m of text.matchAll(DOC_REF)) {
    const [, num, major, minor] = m;
    if (!docs.has(num)) {
      errors.push(`docs/${num} 篇目不存在`);
      continue;
    }
    const key = minor === undefined ? major : `${major}.${minor}`;
    if (!headings(num).has(key)) errors.push(`docs/${num} §${key} 标题不存在`);
  }
  for (const m of text.matchAll(SPEC_REF)) {
    if (!existsSync(resolve(ROOT, 'specs', m[1]))) errors.push(`specs/${m[1]} 文件不存在`);
  }
  return errors;
}

function selfTest() {
  const docs = docsIndex();
  const valid = validateText('docs/17 §3.1 docs/04 §8.5 specs/lazy-rich-editor.md', docs);
  const invalid = validateText('docs/08 §999 specs/__missing__.md', docs);
  if (valid.length !== 0 || invalid.length !== 2) {
    console.error('[doc-refs] self-test 失败', { valid, invalid });
    process.exit(1);
  }
  console.log('[doc-refs] self-test OK（2 正 / 2 负）');
}

function main() {
  selfTest();
  if (process.argv.includes('--self-test')) return;
  const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((f) => f.startsWith('packages/') || f.startsWith('scripts/'));
  const docs = docsIndex();
  const errors = [];
  const FIXTURE_FILES = new Set(['scripts/check-doc-refs.mjs', 'scripts/lib/hygiene/selfTest.mjs']);
  for (const file of files) {
    if (FIXTURE_FILES.has(file)) continue;
    let text;
    try {
      text = readFileSync(resolve(ROOT, file), 'utf8');
    } catch {
      continue;
    }
    if (text.includes('\0')) continue;
    for (const err of validateText(text, docs)) errors.push(`${file}: ${err}`);
  }
  if (errors.length === 0) {
    console.log('[doc-refs] OK');
    return;
  }
  console.error('[doc-refs] 失效引用：');
  for (const err of errors) console.error('  - ' + err);
  process.exitCode = 1;
}

main();
