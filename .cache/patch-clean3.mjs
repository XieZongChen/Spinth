import fs from 'node:fs';
let s = fs.readFileSync('.cache/clean-traces.mjs', 'utf8');
const start = s.indexOf('  if (ext === \'.ts\'');
const end = s.indexOf('  if (ext === \'.css\')');
const replacement = `  if (ext === '.ts' || ext === '.tsx' || ext === '.js' || ext === '.mjs' || ext === '.json') {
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
`;
s = s.slice(0, start) + replacement + s.slice(end);
fs.writeFileSync('.cache/clean-traces.mjs', s);
