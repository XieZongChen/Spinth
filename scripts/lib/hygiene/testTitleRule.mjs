import ts from 'typescript';
import { TITLE_TRACE_RULES } from './rules.mjs';

export function countTestTitleTraces(file, text) {
  if (!/\.(?:test|spec)\.tsx?$/.test(file)) return [];
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  let sf;
  try {
    sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  } catch {
    return [];
  }
  const hits = [];
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const e = node.expression;
      const name = ts.isIdentifier(e)
        ? e.text
        : ts.isPropertyAccessExpression(e)
          ? e.name.text
          : '';
      if (name === 'describe' || name === 'it' || name === 'test') {
        const arg = node.arguments[0];
        if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) {
          const title = arg.text;
          if (TITLE_TRACE_RULES.some((re) => re.test(title))) {
            const { line } = sf.getLineAndCharacterOfPosition(arg.getStart(sf));
            hits.push({ line: line + 1, snippet: title.slice(0, 200) });
          }
        }
      }
    }
    node.forEachChild(visit);
  };
  visit(sf);
  return hits;
}
