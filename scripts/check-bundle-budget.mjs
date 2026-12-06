#!/usr/bin/env node
/* global process, console */
/** 首屏 JS 预算：dist/index.html 入口 + modulepreload 的 raw/gzip 和；默认只人工下调，4.6 功能增量按 docs/03-render-and-interaction/performance.md 口径人工上调 */
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(process.cwd(), process.argv[2] ?? 'packages/app/dist');
const htmlPath = join(dist, 'index.html');
const budgetPath = resolve(REPO, 'scripts/bundle-budget.json');

if (!existsSync(htmlPath)) {
  console.error('[bundle-budget] 缺少 dist/index.html，先构建');
  process.exit(1);
}
if (!existsSync(budgetPath)) {
  console.error('[bundle-budget] 缺少 scripts/bundle-budget.json');
  process.exit(1);
}

const html = readFileSync(htmlPath, 'utf8');
const attr = (tag, name) => (tag.match(new RegExp(`\\b${name}="([^"]*)"`)) ?? [])[1];
const refs = [];
for (const m of html.matchAll(/<(?:link|script)\b[^>]*>/g)) {
  const tag = m[0];
  if (/^<link\b/i.test(tag) && attr(tag, 'rel') === 'modulepreload') {
    const href = attr(tag, 'href');
    if (href) refs.push(href);
  }
  if (/^<script\b/i.test(tag) && attr(tag, 'type') === 'module') {
    const src = attr(tag, 'src');
    if (src) refs.push(src);
  }
}
const files = [...new Set(refs.map((u) => join(dist, u.replace(/^\/+/, ''))))];
if (files.length === 0) {
  console.error('[bundle-budget] index.html 没有入口 / modulepreload');
  process.exit(1);
}

let raw = 0;
let gzip = 0;
const rows = [];
for (const file of files) {
  const actual = existsSync(file) ? file : join(dist, 'assets', basename(file));
  const bytes = readFileSync(actual);
  const gz = gzipSync(bytes, { level: 9 }).length;
  raw += bytes.length;
  gzip += gz;
  rows.push({ name: basename(actual), raw: bytes.length, gzip: gz });
}

const budget = JSON.parse(readFileSync(budgetPath, 'utf8')).firstScreenGzipBytes;
if (typeof budget !== 'number') {
  console.error('[bundle-budget] 预算格式错误：firstScreenGzipBytes 必须是数字');
  process.exit(1);
}
for (const r of rows.sort((a, b) => b.gzip - a.gzip)) {
  console.log(`[bundle-budget] ${r.name}: raw ${r.raw} / gzip ${r.gzip}`);
}
console.log(`[bundle-budget] first screen raw ${raw} / gzip ${gzip} / budget ${budget}`);
if (gzip > budget) {
  console.error('[bundle-budget] 超出首屏 gzip 预算');
  process.exit(1);
}
