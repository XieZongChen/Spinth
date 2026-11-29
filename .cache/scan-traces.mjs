import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import ts from 'typescript';

const root = process.cwd();
const files = execSync('git ls-files', { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)
  .filter((f) => {
    if (f === 'AGENTS.md' || f.startsWith('specs/')) return false;
    if (f === 'docs/20-project-file.md') return false;
    if (f.startsWith('packages/') || f.startsWith('scripts/') || f.startsWith('.github/')) return true;
    if (f.startsWith('docs/')) return f.endsWith('.md');
    if (!f.includes('/')) {
      return /\.(?:ts|tsx|js|mjs|json|yml|yaml|css|html)$/.test(f) || /^\.(?:prettierignore|gitignore|npmrc|nvmrc|editorconfig)$/.test(f) || f === 'pnpm-workspace.yaml';
    }
    return false;
  });

const PATTERNS = [
  ['date', /\b20\d{2}-(?:0[1-9]|1[0-2])(?:-[0-3]\d)?\b/g],
  ['batch', /(?:Batch\s*\d+(?:\.\d+)?|批次\s*[一二三四五六七八九十\d]+|第[一二三四五六七八九十\d]+批(?:次)?|批\s*\d+(?:\.\d+)?|批刀)/g],
  ['round', /(?:第\s*[一二三四五六七八九十\d]+\s*轮|[一二三四五六七八九十\d]+\s*轮(?:审查|复审|返工|收口)?)/g],
  ['review', /(?:复审|返工|审查|评审|审计补测|揪出|实锤|DoD|\bnit\b|P[0-3]-\d+|S\d+|🟡-?\d*)/g],
  ['phase', /Phase\s*\d+(?:\.\d+)*/g],
  ['prompt', /prompt\s*§\d+/g],
];

function commentRanges(file, text) {
  const ext = path.extname(file);
  if (file.startsWith('docs/')) return [[0, text.length]];
  if (ext === '.ts' || ext === '.tsx' || ext === '.js' || ext === '.mjs' || ext === '.json') {
    const kind = ext === '.tsx' ? ts.ScriptKind.TSX : ext === '.json' ? ts.ScriptKind.JSON : ext === '.ts' ? ts.ScriptKind.TS : ts.ScriptKind.JS;
    let scanner;
    try { scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, text, undefined, kind); } catch { return []; }
    const ranges = [];
    let tok = scanner.scan();
    while (tok !== ts.SyntaxKind.EndOfFileToken) {
      if (tok === ts.SyntaxKind.SingleLineCommentTrivia || tok === ts.SyntaxKind.MultiLineCommentTrivia) {
        ranges.push([scanner.getTokenPos(), scanner.getTextPos()]);
      }
      tok = scanner.scan();
    }
    return ranges;
  }
  if (ext === '.css') {
    const ranges = [];
    for (const m of text.matchAll(/\/\*[\s\S]*?\*\//g)) ranges.push([m.index, m.index + m[0].length]);
    return ranges;
  }
  if (ext === '.html') {
    const ranges = [];
    for (const m of text.matchAll(/<!--[\s\S]*?-->/g)) ranges.push([m.index, m.index + m[0].length]);
    return ranges;
  }
  if (ext === '.yml' || ext === '.yaml' || file.startsWith('.') || ext === '') {
    const ranges = [];
    let off = 0;
    for (const line of text.split('\n')) {
      const hash = line.indexOf('#');
      if (hash >= 0) ranges.push([off + hash, off + line.length]);
      off += line.length + 1;
    }
    return ranges;
  }
  return [];
}

const inRange = (pos, ranges) => {
  let lo = 0, hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [s, e] = ranges[mid];
    if (pos < s) hi = mid - 1;
    else if (pos >= e) lo = mid + 1;
    else return true;
  }
  return false;
};

const hits = [];
for (const file of files) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  const ranges = commentRanges(file, text);
  if (!ranges.length) continue;
  const lines = text.split('\n');
  const lineStarts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') lineStarts.push(i + 1);
  const lineOf = (pos) => {
    let lo = 0, hi = lineStarts.length - 1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (lineStarts[mid] <= pos) lo = mid + 1; else hi = mid - 1; }
    return hi;
  };
  for (const [kind, re] of PATTERNS) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const pos = m.index ?? 0;
      if (!inRange(pos, ranges)) continue;
      hits.push({ file, line: lineOf(pos) + 1, kind, match: m[0], text: lines[lineOf(pos)]?.trim().slice(0, 240) ?? '' });
    }
  }
}

fs.writeFileSync('.cache/traces.tsv', hits.map((h) => [h.file, h.line, h.kind, h.match, h.text].join('\t')).join('\n') + '\n');
const counts = {};
for (const h of hits) counts[h.kind] = (counts[h.kind] ?? 0) + 1;
console.log('files scanned', files.length, 'hits', hits.length, counts);
const fileCounts = {};
for (const h of hits) fileCounts[h.file] = (fileCounts[h.file] ?? 0) + 1;
console.log('top files');
for (const [f, n] of Object.entries(fileCounts).sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(n, f);
