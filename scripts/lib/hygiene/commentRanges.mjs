import ts from 'typescript';

/** TS/JS/JSON 用 AST 注释范围；CSS/HTML/YAML 用词法范围 */
export function commentRanges(file, text) {
  if (/\.(?:ts|tsx|js|mjs|json)$/.test(file)) {
    const kind = file.endsWith('.tsx')
      ? ts.ScriptKind.TSX
      : file.endsWith('.ts')
        ? ts.ScriptKind.TS
        : file.endsWith('.json')
          ? ts.ScriptKind.JSON
          : ts.ScriptKind.JS;
    try {
      const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
      const map = new Map();
      const add = (ranges) => {
        for (const r of ranges ?? []) map.set(r.pos, r);
      };
      const visit = (node) => {
        add(ts.getLeadingCommentRanges(text, node.pos));
        add(ts.getTrailingCommentRanges(text, node.end));
        node.forEachChild(visit);
      };
      visit(sf);
      add(ts.getLeadingCommentRanges(text, sf.endOfFileToken.pos));
      add(ts.getTrailingCommentRanges(text, sf.endOfFileToken.end));
      return [...map.values()].map((r) => [r.pos, r.end]);
    } catch {
      return [];
    }
  }
  if (file.endsWith('.css')) {
    return [...text.matchAll(/\/\*[\s\S]*?\*\//g)].map((m) => [m.index, m.index + m[0].length]);
  }
  if (file.endsWith('.html')) {
    return [...text.matchAll(/<!--[\s\S]*?-->/g)].map((m) => [m.index, m.index + m[0].length]);
  }
  if (/\.(?:yml|yaml)$/.test(file) || file.startsWith('.') || !file.includes('.')) {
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
