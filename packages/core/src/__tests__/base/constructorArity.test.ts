import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const CORE_SRC = resolve(__dirname, '../..');
const MAX_CONSTRUCTOR_PARAMS = 5;

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === '__tests__') continue;
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      out.push(...collectSourceFiles(full));
    } else if (name.endsWith('.ts') && !name.endsWith('.test.ts') && !name.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('构造函数参数个数与 SelectorService 解环护栏', () => {
  it('core 非测试源码中所有类构造函数位置参数个数均 <= 5', () => {
    const violations: string[] = [];
    for (const file of collectSourceFiles(CORE_SRC)) {
      const content = readFileSync(file, 'utf8');
      const sf = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true);
      const rel = relative(CORE_SRC, file);
      const visit = (node: ts.Node, className: string): void => {
        if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
          const nextName = node.name?.text ?? '<anonymous>';
          ts.forEachChild(node, (child) => visit(child, nextName));
          return;
        }
        if (ts.isConstructorDeclaration(node) && node.parameters.length > MAX_CONSTRUCTOR_PARAMS) {
          violations.push(`${rel}:${className}(${node.parameters.length})`);
        }
        ts.forEachChild(node, (child) => visit(child, className));
      };
      visit(sf, '');
    }
    expect(violations).toEqual([]);
  });

  it('SelectorService 构造依赖不含服务惰性 getter（除业务开关谓词 gridSnapOn）', () => {
    const selectorFile = join(CORE_SRC, 'platform/selector/selectorService.ts');
    const content = readFileSync(selectorFile, 'utf8');
    const sf = ts.createSourceFile(selectorFile, content, ts.ScriptTarget.Latest, true);
    const allowedPredicates = new Set(['gridSnapOn']);
    const illegalFnProps: string[] = [];

    const checkMembers = (interfaceName: string, members: ts.NodeArray<ts.TypeElement>): void => {
      for (const m of members) {
        if (!ts.isPropertySignature(m) || !m.type) continue;
        const propName = ts.isIdentifier(m.name) ? m.name.text : m.name.getText(sf);
        const hasFnType = (t: ts.TypeNode): boolean => {
          if (ts.isFunctionTypeNode(t)) return true;
          if (ts.isUnionTypeNode(t) || ts.isIntersectionTypeNode(t)) {
            return t.types.some(hasFnType);
          }
          if (ts.isParenthesizedTypeNode(t)) return hasFnType(t.type);
          return false;
        };
        if (hasFnType(m.type) && !allowedPredicates.has(propName)) {
          illegalFnProps.push(`${interfaceName}.${propName}`);
        }
      }
    };

    for (const stmt of sf.statements) {
      if (
        ts.isInterfaceDeclaration(stmt) &&
        (stmt.name.text === 'ISelectorCore' || stmt.name.text === 'ISelectorDeps')
      ) {
        checkMembers(stmt.name.text, stmt.members);
      }
    }
    expect(illegalFnProps).toEqual([]);
  });
});
