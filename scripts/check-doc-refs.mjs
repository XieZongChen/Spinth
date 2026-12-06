#!/usr/bin/env node
/* global process, console */
/**
 * 文档锚点检查：
 * - `docs/<domain>/<topic>.md`（可选 `§M(.K)` 标题校验）必须存在
 * - 拒绝已废止的扁平旧编号 `docs/NN` 引用
 * - `specs/<name>.md` 必须存在
 * 纯 node stdlib；--self-test 先跑正负夹具。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = process.cwd();
const NEW_DOC_REF =
  /(?<![A-Za-z0-9_/-])docs\/([0-9]{2}-[a-z0-9-]+\/[a-z0-9-]+\.md)(?:\s*§\s*(\d+)(?:\.(\d+))?)?/gi;
const LEGACY_DOC_REF = /(?<![A-Za-z0-9_/-])docs\/(\d{2})(?:-[a-z0-9-]+)?(?!\/)(?![a-z0-9-]*\/)/gi;
const SPEC_REF = /(?<![A-Za-z0-9_/-])specs\/([A-Za-z0-9._-]+\.md)\b/g;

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

function validateText(text) {
  const errors = [];
  const cache = new Map();
  const headings = (file) => {
    if (!cache.has(file)) cache.set(file, headingSet(file));
    return cache.get(file);
  };

  for (const m of text.matchAll(NEW_DOC_REF)) {
    const [, rel, major, minor] = m;
    const abs = resolve(ROOT, 'docs', rel);
    if (!existsSync(abs)) {
      errors.push(`docs/${rel} 文件不存在`);
      continue;
    }
    if (major !== undefined) {
      const key = minor === undefined ? major : `${major}.${minor}`;
      if (!headings(abs).has(key)) errors.push(`docs/${rel} §${key} 标题不存在`);
    }
  }

  for (const m of text.matchAll(LEGACY_DOC_REF)) {
    errors.push(`旧扁平文档路径 docs/${m[1]} 已废止，请改用 docs/<domain>/<topic>.md`);
  }

  for (const m of text.matchAll(SPEC_REF)) {
    const name = m[1];
    if (!existsSync(resolve(ROOT, 'specs', name))) {
      errors.push(`specs/${name} 文件不存在`);
    }
  }

  return errors;
}

function selfTest() {
  const valid = validateText(
    'docs/01-architecture/overview.md §2 docs/04-widgets-and-diagrams/widget-system.md specs/README.md',
  );
  const invalid = validateText(
    'docs/99-none/missing.md docs/01-architecture/overview.md §999 docs/05 §4 specs/__missing__.md',
  );
  if (valid.length !== 0 || invalid.length !== 4) {
    console.error('[doc-refs] self-test 失败', { valid, invalid });
    process.exit(1);
  }
  console.log('[doc-refs] self-test OK（3 正 / 4 负）');
}

function main() {
  selfTest();
  if (process.argv.includes('--self-test')) return;
  const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((f) => f.startsWith('packages/') || f.startsWith('scripts/'));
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
    for (const err of validateText(text)) errors.push(`${file}: ${err}`);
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
