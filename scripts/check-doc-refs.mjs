#!/usr/bin/env node
/* global process, console */
/**
 * 文档锚点检查：
 * - 新路径：`docs/<domain>/<topic>.md`（可选 `§M(.K)` 标题校验）
 * - 迁移期兼容：`docs/NN §M(.K)` 与已归档 `specs/<name>.md` 经映射表指向目标域文档
 * - 进行中提案：`specs/<name>.md` 必须存在
 * 纯 node stdlib；--self-test 先跑正负夹具。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = process.cwd();
const NEW_DOC_REF = /docs\/([0-9]{2}-[a-z0-9-]+\/[a-z0-9-]+\.md)(?:\s*§\s*(\d+)(?:\.(\d+))?)?/gi;
const LEGACY_DOC_REF = /docs\/(\d{2})(?:-[a-z0-9-]+)?(?!\/)\s*§\s*(\d+)(?:\.(\d+))?/gi;
const SPEC_REF = /specs\/([A-Za-z0-9._-]+\.md)\b/g;

/** 迁移过渡映射：旧编号 -> 新分域设计文档（源码注释统一切换后移除） */
const LEGACY_DOC_MAP = new Map([
  ['00', 'docs/01-architecture/overview.md'],
  ['01', 'docs/01-architecture/conventions.md'],
  ['02', 'docs/02-data-and-storage/data-engine.md'],
  ['03', 'docs/03-render-and-interaction/render-engine.md'],
  ['04', 'docs/04-widgets-and-diagrams/widget-system.md'],
  ['05', 'docs/03-render-and-interaction/selection-and-transform.md'],
  ['06', 'docs/03-render-and-interaction/snapping-and-refline.md'],
  ['07', 'docs/03-render-and-interaction/text-and-editing.md'],
  ['08', 'docs/03-render-and-interaction/connectors-and-routing.md'],
  ['09', 'docs/03-render-and-interaction/clipboard-and-shortcuts.md'],
  ['10', 'docs/01-architecture/collaboration-boundary.md'],
  ['11', 'docs/04-widgets-and-diagrams/tree-diagrams.md'],
  ['12', 'docs/05-ui-and-platform/ui-layer.md'],
  ['13', 'docs/01-architecture/roadmap.md'],
  ['14', 'docs/03-render-and-interaction/selection-and-transform.md'],
  ['15', 'docs/06-engineering/testing-and-visual.md'],
  ['16', 'docs/03-render-and-interaction/performance.md'],
  ['17', 'docs/03-render-and-interaction/text-and-editing.md'],
  ['18', 'docs/03-render-and-interaction/selection-and-transform.md'],
  ['19', 'docs/02-data-and-storage/assets.md'],
  ['20', 'docs/02-data-and-storage/project-file.md'],
  ['21', 'docs/02-data-and-storage/multi-tab-and-readonly.md'],
  ['22', 'docs/04-widgets-and-diagrams/tree-diagrams.md'],
]);

/** 已归档 spec 过渡映射（源码注释统一切换后移除） */
const RETIRED_SPEC_MAP = new Map([
  ['bpmn.md', 'docs/04-widgets-and-diagrams/bpmn.md'],
  ['uml-er.md', 'docs/04-widgets-and-diagrams/uml-class-and-er.md'],
  ['pwa.md', 'docs/05-ui-and-platform/pwa-and-offline.md'],
  ['lazy-rich-editor.md', 'docs/03-render-and-interaction/performance.md'],
]);

function legacyDocsIndex() {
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

function validateText(text, legacyDocs) {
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
    const [, num, major, minor] = m;
    if (legacyDocs.has(num)) {
      const key = minor === undefined ? major : `${major}.${minor}`;
      if (!headings(legacyDocs.get(num)).has(key)) {
        errors.push(`docs/${num} §${key} 标题不存在`);
      }
      continue;
    }
    const mapped = LEGACY_DOC_MAP.get(num);
    if (!mapped || !existsSync(resolve(ROOT, mapped))) {
      errors.push(`docs/${num} 篇目不存在`);
    }
  }

  for (const m of text.matchAll(SPEC_REF)) {
    const name = m[1];
    if (existsSync(resolve(ROOT, 'specs', name))) continue;
    const mapped = RETIRED_SPEC_MAP.get(name);
    if (mapped && existsSync(resolve(ROOT, mapped))) continue;
    errors.push(`specs/${name} 文件不存在`);
  }

  return errors;
}

function selfTest() {
  const legacyDocs = legacyDocsIndex();
  const valid = validateText('docs/04 §2 specs/lazy-rich-editor.md', legacyDocs);
  const invalid = validateText(
    'docs/99-none/missing.md docs/99 §1 specs/__missing__.md',
    legacyDocs,
  );
  if (valid.length !== 0 || invalid.length !== 3) {
    console.error('[doc-refs] self-test 失败', { valid, invalid });
    process.exit(1);
  }
  console.log('[doc-refs] self-test OK（2 正 / 3 负）');
}

function main() {
  selfTest();
  if (process.argv.includes('--self-test')) return;
  const files = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((f) => f.startsWith('packages/') || f.startsWith('scripts/'));
  const legacyDocs = legacyDocsIndex();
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
    for (const err of validateText(text, legacyDocs)) errors.push(`${file}: ${err}`);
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
