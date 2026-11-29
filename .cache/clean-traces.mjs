import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import ts from 'typescript';

const root = process.cwd();
const apply = process.argv.includes('--apply');
const files = execSync('git ls-files', { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)
  .filter((f) => {
    if (f === 'AGENTS.md' || f.startsWith('specs/') || f.startsWith('docs/')) return false;
    if (f === 'docs/20-project-file.md') return false;
    if (f.startsWith('packages/') || f.startsWith('scripts/') || f.startsWith('.github/')) return true;
    if (!f.includes('/')) {
      return /\.(?:ts|tsx|js|mjs|json|yml|yaml|css|html)$/.test(f) || /^\.(?:prettierignore|gitignore|npmrc|nvmrc|editorconfig)$/.test(f) || f === 'pnpm-workspace.yaml';
    }
    return false;
  });

function ranges(file, text) {
  const ext = path.extname(file);
  if (ext === '.ts' || ext === '.tsx' || ext === '.js' || ext === '.mjs' || ext === '.json') {
    const kind = ext === '.tsx' ? ts.ScriptKind.TSX : ext === '.json' ? ts.ScriptKind.JSON : ext === '.ts' ? ts.ScriptKind.TS : ts.ScriptKind.JS;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
    const map = new Map();
    const add = (rs) => {
      for (const r of rs ?? []) map.set(r.pos, r);
    };
    const visit = (n) => {
      add(ts.getLeadingCommentRanges(text, n.pos));
      add(ts.getTrailingCommentRanges(text, n.end));
      n.forEachChild(visit);
    };
    visit(sf);
    add(ts.getLeadingCommentRanges(text, sf.endOfFileToken.pos));
    add(ts.getTrailingCommentRanges(text, sf.endOfFileToken.end));
    return [...map.values()].map((r) => [r.pos, r.end]).sort((a, b) => a[0] - b[0]);
  }
  if (ext === '.css') {
    return [...text.matchAll(/\/\*[\s\S]*?\*\//g)].map((m) => [m.index, m.index + m[0].length]);
  }
  if (ext === '.html') {
    return [...text.matchAll(/<!--[\s\S]*?-->/g)].map((m) => [m.index, m.index + m[0].length]);
  }
  if (ext === '.yml' || ext === '.yaml' || ext === '' || file.startsWith('.')) {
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

const RULES = [
  [/\b20\d{2}-(?:0[1-9]|1[0-2])(?:-[0-3]\d)?\s*(?:外部)?审查/g, ''],
  [/\b20\d{2}-(?:0[1-9]|1[0-2])(?:-[0-3]\d)?\s*(?:复审|评审|审计补测|用户实测|实测)/g, ''],
  [/\b20\d{2}-(?:0[1-9]|1[0-2])(?:-[0-3]\d)?\s*(?:四点|产品|二次|三次)?拍板/g, '拍板'],
  [/\b20\d{2}-(?:0[1-9]|1[0-2])(?:-[0-3]\d)?\s*([A-Z])(?=\s*[：:])/g, '决策 $1'],
  [/\b20\d{2}-(?:0[1-9]|1[0-2])(?:-[0-3]\d)?/g, ''],
  [/Batch\s*\d+(?:\.\d+)?(?:\s*[·:：]\s*[\d.]+(?:\/[\d.]+)*)?\s*/g, ''],
  [/(?:第)?[一二三四五六七八九十]+期\s*/g, ''],
  [/批次\s*(?:[A-Za-z]\s*)?(?:[A-Za-z]\d+|[一二三四五六七八九十\d]+)\s*/g, ''],
  [/第[一二三四五六七八九十\d]+批(?:次)?\s*/g, ''],
  [/(?<![单每])批\s*\d+(?:\.\d+)?\s*/g, ''],
  [/第[一二三四五六七八九十\d]+刀\s*[一二三四五六七八九十\d]*\s*/g, ''],
  [/批刀\s*[一二三四五六七八九十\d]+\s*/g, ''],
  [/批刀\s*/g, ''],
  [/Phase\s*\d+(?:\.\d+)?[a-z]?(?:\s*[-–]\s*\d+(?:\.\d+)?[a-z]?)?\+?\s*/g, ''],
  [/prompt\s*§\d+(?:\.\d+)*\s*[，,]?\s*/g, ''],
  [/第[一二三四五六七八九十两\d]+\s*轮(?:审查|复审|返工|实测|收口|拍板)\s*[：:]?\s*/g, ''],
  [/[一二三四五六七八九十两\d]+\s*轮(?:审查|复审|返工)\s*/g, ''],
  [/([一二三四五六七八九十两\d]+)\s*轮(实测|收口|拍板)/g, '$2'],
  [/[一二三四五六七八九十两\d]+\s*轮\s*([🟠🟡🔴])/g, '$1'],
  [/(§[\d.]+)\s*[一二三四五六七八九十两\d]+\s*轮\s*[：:]?/g, '$1'],
];

const PUNCT = [
  [/（\s*[，,；;、:：\-—]*\s*）/g, ''],
  [/（\s*[，,；;、：:]/g, '（'],
  [/已于销账/g, '已销账'],
  [/[，,；;、]\s*）/g, '）'],
  [/([，,；;、])\s*[，,；;、]/g, '$1'],
  [/。\s*。/g, '。'],
  [/——\s*）/g, '）'],
  [/([（，、；])\s*[一二三四五六七八九十\d]+\s+(?=(?:拆出|收编|自本服务))/g, '$1'],
  [/——\s*[：:]/g, '——'],
  [/([，。；：、])\s+(?=[\u4e00-\u9fa5])/g, '$1'],
  [/（\s*——/g, '（'],
  [/[ \t]+([，,。；;：:）])/g, '$1'],
  [/（[ \t]+/g, '（'],
  [/([\u4e00-\u9fa5])\s{2,}([\u4e00-\u9fa5])/g, '$1$2'],
  [/[ \t]+、/g, '、'],
  [/、[ \t]+/g, '、'],
];

function cleanText(s) {
  for (const [re, to] of RULES) s = s.replace(re, to);
  for (const [re, to] of PUNCT) s = s.replace(re, to);
  return s;
}

const changed = [];
for (const file of files) {
  const full = path.join(root, file);
  const text = fs.readFileSync(full, 'utf8');
  const rs = ranges(file, text);
  if (!rs.length) continue;
  let out = text;
  for (let i = rs.length - 1; i >= 0; i--) {
    const [s, e] = rs[i];
    const raw = out.slice(s, e);
    let innerStart = 0, innerEnd = raw.length;
    if (raw.startsWith('//')) innerStart = 2;
    else if (raw.startsWith('/*')) { innerStart = 2; innerEnd = raw.endsWith('*/') ? raw.length - 2 : raw.length; }
    else if (raw.startsWith('#')) innerStart = 1;
    else if (raw.startsWith('<!--')) { innerStart = 4; innerEnd = raw.endsWith('-->') ? raw.length - 3 : raw.length; }
    const inner = raw.slice(innerStart, innerEnd);
    const next = cleanText(inner);
    if (next === inner) continue;
    out = out.slice(0, s + innerStart) + next + out.slice(s + innerEnd);
  }
  const before = text.split('\n');
  const after = out.split('\n');
  const kept = [];
  for (let i = 0; i < after.length; i++) {
    const line = after[i];
    const prev = before[i];
    const wasContent = prev !== undefined && /^\s*(?:\/\/|\*|#)\s*\S/.test(prev);
    const isEmptyComment = /^\s*(?:\/\/|\*|#)\s*$/.test(line);
    if (wasContent && isEmptyComment) continue;
    kept.push(line);
  }
  out = kept.join('\n');
  if (out !== text) {
    changed.push(file);
    if (apply) fs.writeFileSync(full, out);
  }
}
console.log(apply ? 'applied' : 'dry-run', 'changed files', changed.length);
for (const f of changed) console.log(f);
