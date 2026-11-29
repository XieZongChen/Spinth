import fs from 'node:fs';
import { execFileSync, execSync } from 'node:child_process';
import ts from 'typescript';

const files = execSync('git diff --name-only', { encoding: 'utf8' }).split('\n').filter(Boolean);
const code = files.filter((f) => /\.(?:ts|tsx|js|mjs)$/.test(f));
const kindOf = (f) => f.endsWith('.tsx') ? ts.ScriptKind.TSX : f.endsWith('.ts') ? ts.ScriptKind.TS : ts.ScriptKind.JS;
const printer = ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed });
const norm = (s) => s.replace(/\s+/g, ' ').trim();

let bad = 0;
for (const f of code) {
  const oldText = execFileSync('git', ['show', 'HEAD:' + f], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const newText = fs.readFileSync(f, 'utf8');
  const oldSf = ts.createSourceFile(f, oldText, ts.ScriptTarget.Latest, true, kindOf(f));
  const newSf = ts.createSourceFile(f, newText, ts.ScriptTarget.Latest, true, kindOf(f));
  const a = norm(printer.printFile(oldSf));
  const b = norm(printer.printFile(newSf));
  if (a !== b) {
    bad++;
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    console.log('MISMATCH', f, 'at', i);
    console.log(' old:', JSON.stringify(a.slice(Math.max(0, i - 80), i + 120)));
    console.log(' new:', JSON.stringify(b.slice(Math.max(0, i - 80), i + 120)));
  }
}
console.log('code files checked', code.length, 'mismatches', bad);
