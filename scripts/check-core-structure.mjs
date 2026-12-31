#!/usr/bin/env node
/* global process, console */
/**
 * Core 源码结构与命名门禁。
 *
 * 扫描 packages/core/src 下非测试 .ts 文件（位于 __tests__/ 或文件名含 .test./.spec. 的视为测试）：
 *   1. 顶层子目录白名单：types / common / base / traits / platform / widgets / tools / board / mermaid / __tests__，顶层文件不限；
 *   2. traits/ 下文件名必须匹配 ^[a-z][a-zA-Z0-9]*Trait\.ts$，traits/ 之外禁止 *Trait.ts；
 *   3. 文件名禁用 Controller / Manager / Coordinator / Arbiter / Router 后缀，且禁止导出以 Controller / Manager / Coordinator 结尾的 class；
 *   4. *Ops.ts 禁止 class 声明，仅保留无状态纯函数与常量；
 *   5. widgets/ 根目录无散落 .ts，且每个 widgets/<slice>/ 根目录具备 *Model.ts / *Vm.ts / *Service.ts 三件套（非递归，忽略测试文件）；
 *   6. 禁止裸命名 mind.ts / org.ts。
 *
 * 遍历（collectTree）与扫描（checkTree）分离：自检把虚拟文件树直接喂给规则。
 * 每次运行先跑内置正负夹具自检（--self-test 只跑自检并逐条打印），自检不过直接退出 1。
 * 纯 node stdlib，零外部依赖。退出码：0 通过；1 发现违规或自检失败。
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const CORE_SRC = 'packages/core/src';
const CORE_ABS = path.join(ROOT, CORE_SRC);

const TOP_LEVEL_DIR_LIST = [
  'types',
  'common',
  'base',
  'traits',
  'platform',
  'widgets',
  'tools',
  'board',
  'mermaid',
  '__tests__',
];
const TOP_LEVEL_DIRS = new Set(TOP_LEVEL_DIR_LIST);
const TRAIT_FILE_RE = /^[a-z][a-zA-Z0-9]*Trait\.ts$/;
const ROLE_FILE_RE = /(?:Controller|Manager|Coordinator|Arbiter|Router)\.ts$/;
const ROLE_CLASS_RE = /(?:Controller|Manager|Coordinator)$/;
const BARE_DIAGRAM_FILES = new Set(['mind.ts', 'org.ts']);
const WIDGET_ROLES = [
  { label: '*Model.ts', re: /^.+Model\.ts$/ },
  { label: '*Vm.ts', re: /^.+Vm\.ts$/ },
  { label: '*Service.ts', re: /^.+Service\.ts$/ },
];
const EXPR_KEYWORDS = new Set(
  'return typeof instanceof in of new delete void throw case do else yield await extends'.split(
    ' ',
  ),
);

const RULES = [
  {
    id: 'top-level-dirs',
    title: '顶层子目录白名单',
    hint: `顶层子目录仅允许 ${TOP_LEVEL_DIR_LIST.join(' / ')}；顶层入口文件不受限`,
  },
  {
    id: 'trait-naming',
    title: 'traits 文件命名',
    hint: 'traits/ 下文件统一小驼峰 *Trait.ts；其他目录禁止 *Trait.ts',
  },
  {
    id: 'role-naming',
    title: '角色后缀与导出 class 命名',
    hint: '常驻服务统一 *Service.ts；文件名禁用 Controller/Manager/Coordinator/Arbiter/Router，导出 class 名禁用 Controller/Manager/Coordinator',
  },
  {
    id: 'ops-pure',
    title: '*Ops.ts 无 class 声明',
    hint: '*Ops.ts 只放无状态纯函数与常量；有状态服务改用 *Service.ts',
  },
  {
    id: 'widgets-shape',
    title: 'widgets 切片三件套与根目录洁净',
    hint: 'widgets/ 根目录不放 .ts；每个 widgets/<slice>/ 根目录须同时具备 *Model.ts、*Vm.ts、*Service.ts',
  },
  {
    id: 'bare-diagram-names',
    title: '禁止裸 mind.ts / org.ts',
    hint: '裸 mind.ts / org.ts 改为带职责后缀（如 mindConnector.ts / orgLayout.ts）',
  },
];
const RULE_INDEX = new Map(RULES.map((rule, index) => [rule.id, index]));

function isTestFile(rel) {
  const base = path.posix.basename(rel);
  return /(^|\/)__tests__\//.test(rel) || /\.(?:test|spec)\./.test(base);
}

function isSourceTs(rel) {
  return rel.endsWith('.ts') && !isTestFile(rel);
}

/**
 * 把注释、字符串、模板字面量内容与正则字面量替换为空格（保留长度与换行），
 * 只留下代码 token，避免注释或字面量里的 class / export 触发误报。
 */
function stripNonCode(text) {
  const out = text.split('');
  let i = 0;

  const blank = (start, end) => {
    for (let k = start; k < end && k < out.length; k++) {
      if (out[k] !== '\n' && out[k] !== '\r') out[k] = ' ';
    }
  };

  const canStartRegex = () => {
    let k = i - 1;
    while (k >= 0 && /\s/.test(out[k])) k--;
    if (k < 0) return true;
    if ('=(:,![?&|;{+-*%^~<>'.includes(out[k])) return true;
    let start = k;
    while (start >= 0 && /[\w$]/.test(out[start])) start--;
    return EXPR_KEYWORDS.has(out.slice(start + 1, k + 1).join(''));
  };

  const scanLineComment = () => {
    const start = i;
    while (i < text.length && text[i] !== '\n' && text[i] !== '\r') i++;
    blank(start, i);
  };

  const scanBlockComment = () => {
    const start = i;
    i += 2;
    while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++;
    i = Math.min(text.length, i + 2);
    blank(start, i);
  };

  const scanString = (quote) => {
    const start = i;
    i++;
    while (i < text.length) {
      const ch = text[i];
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === quote) {
        i++;
        break;
      }
      if (ch === '\n' || ch === '\r') break;
      i++;
    }
    blank(start, i);
  };

  const scanRegex = () => {
    const start = i;
    i++;
    let inClass = false;
    while (i < text.length) {
      const ch = text[i];
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === '\n' || ch === '\r') break;
      if (ch === '[') inClass = true;
      else if (ch === ']') inClass = false;
      else if (ch === '/' && !inClass) {
        i++;
        break;
      }
      i++;
    }
    while (i < text.length && /[a-z]/i.test(text[i])) i++;
    blank(start, i);
  };

  const scanTemplate = () => {
    let chunkStart = i;
    i++;
    while (i < text.length && text[i] !== '`') {
      if (text[i] === '\\') {
        i += 2;
        continue;
      }
      if (text[i] === '$' && text[i + 1] === '{') {
        blank(chunkStart, i + 2);
        i += 2;
        scanCode(true);
        chunkStart = i;
        continue;
      }
      i++;
    }
    i = Math.min(text.length, i + 1);
    blank(chunkStart, i);
  };

  function scanCode(stopAtBrace) {
    let depth = 0;
    while (i < text.length) {
      const ch = text[i];
      if (ch === '/' && text[i + 1] === '/') {
        scanLineComment();
        continue;
      }
      if (ch === '/' && text[i + 1] === '*') {
        scanBlockComment();
        continue;
      }
      if (ch === '"' || ch === "'") {
        scanString(ch);
        continue;
      }
      if (ch === '`') {
        scanTemplate();
        continue;
      }
      if (ch === '/' && canStartRegex()) {
        scanRegex();
        continue;
      }
      if (ch === '{') depth++;
      else if (ch === '}') {
        if (stopAtBrace && depth === 0) {
          blank(i, i + 1);
          i++;
          return;
        }
        depth--;
      }
      i++;
    }
  }

  scanCode(false);
  return out.join('');
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let k = 0; k < index; k++) {
    if (text[k] === '\n') line++;
  }
  return line;
}

function findClassDeclarations(code) {
  const declarations = [];
  const re = /\bclass(?:\s+extends\b|\s+([A-Za-z_$][\w$]*))|\bclass\s*\{/g;
  for (const m of code.matchAll(re)) {
    declarations.push({ name: m[1] ?? null, index: m.index ?? 0 });
  }
  return declarations;
}

/** 导出的 class 名命中禁用后缀：覆盖 export class / export abstract class / export default class 及 export 绑定 */
function findExportedBannedClasses(code) {
  const hits = [];
  const reported = new Set();
  const addHit = (name, index) => {
    if (!ROLE_CLASS_RE.test(name) || reported.has(name)) return;
    reported.add(name);
    hits.push({ name, index });
  };
  const inlineRe = /\bexport\s+(?:(?:default|declare|abstract)\s+)*class\s+([A-Za-z_$][\w$]*)/g;
  for (const m of code.matchAll(inlineRe)) {
    if (ROLE_CLASS_RE.test(m[1])) addHit(m[1], m.index ?? 0);
  }
  const declared = new Map();
  for (const decl of findClassDeclarations(code)) {
    if (decl.name && !declared.has(decl.name)) declared.set(decl.name, decl.index);
  }
  for (const m of code.matchAll(/\bexport\s*\{([^}]*)\}/g)) {
    for (const rawSpec of m[1].split(',')) {
      const local =
        rawSpec
          .trim()
          .replace(/^type\s+/, '')
          .split(/\s+as\s+/)[0]
          ?.trim() ?? '';
      if (/^[A-Za-z_$][\w$]*$/.test(local) && declared.has(local)) {
        addHit(local, m.index ?? 0);
      }
    }
  }
  for (const m of code.matchAll(/\bexport\s+default\s+([A-Za-z_$][\w$]*)\b/g)) {
    if (declared.has(m[1])) addHit(m[1], m.index ?? 0);
  }
  return hits;
}

function violation(rule, rel, message, extra = {}) {
  return { rule, rel, message, ...extra };
}

function checkTopLevelDirs(tree) {
  const topDirs = new Set(tree.dirs.map((dir) => dir.split('/')[0]).filter(Boolean));
  return [...topDirs]
    .filter((top) => !TOP_LEVEL_DIRS.has(top))
    .sort()
    .map((top) =>
      violation(
        'top-level-dirs',
        top,
        `顶层子目录「${top}」不在白名单（仅允许 ${TOP_LEVEL_DIR_LIST.join(' / ')}）`,
        { dir: true },
      ),
    );
}

function checkTraitNames(sourceFiles) {
  const out = [];
  for (const rel of sourceFiles) {
    const base = path.posix.basename(rel);
    if (rel.startsWith('traits/')) {
      if (!TRAIT_FILE_RE.test(base)) {
        out.push(
          violation('trait-naming', rel, 'traits/ 下文件名须匹配 ^[a-z][a-zA-Z0-9]*Trait\\.ts$'),
        );
      }
    } else if (base.endsWith('Trait.ts')) {
      out.push(
        violation('trait-naming', rel, 'traits/ 之外禁止使用 *Trait.ts；横向能力统一归入 traits/'),
      );
    }
  }
  return out;
}

function checkRoleNames(sourceFiles, stripped) {
  const out = [];
  for (const rel of sourceFiles) {
    if (ROLE_FILE_RE.test(path.posix.basename(rel))) {
      out.push(
        violation(
          'role-naming',
          rel,
          '文件名禁用 Controller / Manager / Coordinator / Arbiter / Router 后缀；常驻服务统一 *Service.ts',
        ),
      );
    }
    const code = stripped.get(rel) ?? '';
    for (const hit of findExportedBannedClasses(code)) {
      out.push(
        violation(
          'role-naming',
          rel,
          `禁止导出以 Controller / Manager / Coordinator 结尾的 class「${hit.name}」`,
          { line: lineNumberAt(code, hit.index) },
        ),
      );
    }
  }
  return out;
}

function checkOpsPure(sourceFiles, stripped) {
  const out = [];
  for (const rel of sourceFiles) {
    if (!path.posix.basename(rel).endsWith('Ops.ts')) continue;
    const code = stripped.get(rel) ?? '';
    for (const decl of findClassDeclarations(code)) {
      out.push(
        violation(
          'ops-pure',
          rel,
          `*Ops.ts 禁止声明 class${decl.name ? `「${decl.name}」` : ''}；只保留无状态纯函数与常量`,
          { line: lineNumberAt(code, decl.index) },
        ),
      );
    }
  }
  return out;
}

function checkWidgetShape(tree, sourceFiles) {
  const out = [];
  const rootFiles = new Map();
  for (const rel of sourceFiles) {
    const dir = path.posix.dirname(rel);
    const base = path.posix.basename(rel);
    if (dir === 'widgets') {
      out.push(
        violation(
          'widgets-shape',
          rel,
          'widgets/ 根目录禁止散落 .ts 文件；控件归入 widgets/<slice>/，非控件工具归入 tools/',
        ),
      );
      continue;
    }
    if (!rootFiles.has(dir)) rootFiles.set(dir, []);
    rootFiles.get(dir).push(base);
  }
  const slices = new Set();
  for (const dir of tree.dirs) {
    if (!dir.startsWith('widgets/')) continue;
    const rest = dir.slice('widgets/'.length);
    if (rest && !rest.includes('/') && rest !== '__tests__') slices.add(rest);
  }
  for (const slice of [...slices].sort()) {
    const root = `widgets/${slice}`;
    const names = rootFiles.get(root) ?? [];
    const missing = WIDGET_ROLES.filter((role) => !names.some((name) => role.re.test(name)));
    if (missing.length === 0) continue;
    out.push(
      violation(
        'widgets-shape',
        root,
        `widgets/${slice}/ 根目录缺少三件套：${missing.map((role) => role.label).join('、')}（根目录非递归，忽略测试文件）`,
        { dir: true },
      ),
    );
  }
  return out;
}

function checkBareDiagramNames(sourceFiles) {
  return sourceFiles
    .filter((rel) => BARE_DIAGRAM_FILES.has(path.posix.basename(rel)))
    .map((rel) =>
      violation(
        'bare-diagram-names',
        rel,
        '禁止裸命名 mind.ts / org.ts；改为带职责后缀的文件名（如 mindConnector.ts / orgLayout.ts）',
      ),
    );
}

function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function normalizeTree(tree) {
  const files = [...new Set(tree.files ?? [])].sort();
  const dirs = new Set();
  for (const dir of tree.dirs ?? []) {
    if (dir && dir !== '.' && dir !== '/') dirs.add(dir);
  }
  for (const file of files) {
    let dir = path.posix.dirname(file);
    while (dir && dir !== '.' && dir !== '/') {
      dirs.add(dir);
      dir = path.posix.dirname(dir);
    }
  }
  const texts = tree.texts instanceof Map ? tree.texts : new Map(Object.entries(tree.texts ?? {}));
  return { files, dirs: [...dirs].sort(), texts };
}

/** 纯扫描入口：接收虚拟文件树（路径相对 packages/core/src），不触碰文件系统 */
function checkTree(rawTree) {
  const tree = normalizeTree(rawTree);
  const sourceFiles = tree.files.filter(isSourceTs);
  const stripped = new Map(
    sourceFiles.map((rel) => [rel, stripNonCode(tree.texts.get(rel) ?? '')]),
  );
  const violations = [
    ...checkTopLevelDirs(tree),
    ...checkTraitNames(sourceFiles),
    ...checkRoleNames(sourceFiles, stripped),
    ...checkOpsPure(sourceFiles, stripped),
    ...checkWidgetShape(tree, sourceFiles),
    ...checkBareDiagramNames(sourceFiles),
  ].sort(
    (a, b) =>
      RULE_INDEX.get(a.rule) - RULE_INDEX.get(b.rule) ||
      compareText(a.rel, b.rel) ||
      (a.line ?? 0) - (b.line ?? 0) ||
      compareText(a.message, b.message),
  );
  const ruleCounts = new Map(RULES.map((rule) => [rule.id, 0]));
  for (const v of violations) ruleCounts.set(v.rule, (ruleCounts.get(v.rule) ?? 0) + 1);
  return { violations, scannedFiles: sourceFiles.length, ruleCounts };
}

function toCoreRel(abs) {
  return path.relative(CORE_ABS, abs).split(path.sep).join('/');
}

/** 文件系统遍历入口：只负责收集真实文件树与文本，规则全部在 checkTree 中 */
function collectTree() {
  const files = [];
  const dirs = [];
  function walk(absDir) {
    const relDir = toCoreRel(absDir);
    if (relDir) dirs.push(relDir);
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const abs = path.join(absDir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else if (entry.isFile()) files.push(toCoreRel(abs));
    }
  }
  walk(CORE_ABS);
  files.sort();
  dirs.sort();
  const texts = new Map();
  for (const rel of files) {
    if (isSourceTs(rel)) texts.set(rel, fs.readFileSync(path.join(CORE_ABS, rel), 'utf8'));
  }
  return { files, dirs, texts };
}

function fixtureTree(files = {}, extraDirs = []) {
  return { files: Object.keys(files), dirs: extraDirs, texts: new Map(Object.entries(files)) };
}

const hit = (rule, rel, extra = {}) => ({ rule, rel, ...extra });
const hits = (rule, rels) => rels.map((rel) => hit(rule, rel));
const trio = (slice, prefix = slice) => ({
  [`widgets/${slice}/${prefix}Model.ts`]: 'export class X {}',
  [`widgets/${slice}/${prefix}Vm.ts`]: 'export class X {}',
  [`widgets/${slice}/${prefix}Service.ts`]: 'export class X {}',
});

/** 夹具：每条规则至少一正一负，并覆盖近邻不误报、测试文件豁免与虚拟文件列表 */
const FIXTURES = [
  {
    rule: 'top-level-dirs',
    kind: 'positive',
    name: '未知顶层子目录（含空目录）',
    files: { 'legacy/foo.ts': 'export const x = 1;' },
    dirs: ['sandbox'],
    expect: hits('top-level-dirs', ['legacy', 'sandbox']),
  },
  {
    rule: 'top-level-dirs',
    kind: 'negative',
    name: '白名单目录与顶层文件均允许',
    files: {
      'index.ts': 'export const version = 1;',
      'createBoard.ts': 'export const createBoard = () => ({});',
      'types/widget.ts': 'export interface IWidget {}',
      'common/math.ts': 'export const add = (a: number, b: number) => a + b;',
      'base/disposable.ts': 'export class Disposable {}',
      'traits/styleableTrait.ts': 'export const isHollowFill = () => true;',
      'platform/hover/hoverService.ts': 'export class HoverService {}',
      'platform/foo/bar/baz.ts': 'export const nested = 1;',
      ...trio('shape'),
      'tools/eraser/eraserService.ts': 'export class EraserService {}',
      'board/boardSdk.ts': 'export class BoardSDK {}',
      'mermaid/mermaidError.ts': 'export class MermaidError extends Error {}',
      '__tests__/foo.ts': 'export class AnythingController {}',
    },
    expect: [],
  },
  {
    rule: 'trait-naming',
    kind: 'positive',
    name: 'traits/ 下非 *Trait.ts 与不合规前缀',
    files: {
      'traits/foo.ts': 'export const x = 1;',
      'traits/FooTrait.ts': 'export const y = 1;',
      'traits/foo_barTrait.ts': 'export const z = 1;',
    },
    expect: hits('trait-naming', ['traits/foo.ts', 'traits/FooTrait.ts', 'traits/foo_barTrait.ts']),
  },
  {
    rule: 'trait-naming',
    kind: 'positive',
    name: 'traits/ 之外出现 *Trait.ts',
    files: {
      'common/FooTrait.ts': 'export const x = 1;',
      'fooTrait.ts': 'export const y = 1;',
      'platform/foo/barTrait.ts': 'export const z = 1;',
    },
    expect: hits('trait-naming', ['common/FooTrait.ts', 'fooTrait.ts', 'platform/foo/barTrait.ts']),
  },
  {
    rule: 'trait-naming',
    kind: 'negative',
    name: '合规 *Trait.ts、近邻命名与测试文件豁免',
    files: {
      'traits/fooBarTrait.ts': 'export const x = 1;',
      'traits/foo2Trait.ts': 'export const y = 1;',
      'traits/README.md': '# traits',
      'common/fooTraits.ts': 'export const a = 1;',
      'common/fooTraitHelper.ts': 'export const b = 1;',
      'traits/foo.test.ts': 'export const c = 1;',
      'traits/__tests__/foo.ts': 'export const d = 1;',
      'common/FooTrait.test.ts': 'export const e = 1;',
      '__tests__/FooTrait.ts': 'export const f = 1;',
    },
    expect: [],
  },
  {
    rule: 'role-naming',
    kind: 'positive',
    name: '文件名命中五类禁用后缀',
    files: {
      'platform/hover/hoverController.ts': 'export const h = 1;',
      'platform/spatial/spatialIndexManager.ts': 'export const s = 1;',
      'platform/selector/selectionCoordinator.ts': 'export const c = 1;',
      'platform/interaction/gestureArbiter.ts': 'export const a = 1;',
      'platform/interaction/editRouter.ts': 'export const r = 1;',
    },
    expect: hits('role-naming', [
      'platform/hover/hoverController.ts',
      'platform/spatial/spatialIndexManager.ts',
      'platform/selector/selectionCoordinator.ts',
      'platform/interaction/gestureArbiter.ts',
      'platform/interaction/editRouter.ts',
    ]),
  },
  {
    rule: 'role-naming',
    kind: 'positive',
    name: '导出 class 的多种写法命中禁用后缀',
    files: {
      'platform/hover/hoverService.ts': 'export class HoverController extends Disposable {}',
      'platform/spatial/spatialIndexService.ts': 'export abstract class SpatialManager {}',
      'platform/selector/selectorService.ts': 'export default class SelectionCoordinator {}',
      'platform/interaction/gestureArbiterService.ts':
        'export default abstract class GestureController {}',
      'platform/interaction/editRouterService.ts': 'export declare class EditManager {}',
    },
    expect: [
      hit('role-naming', 'platform/hover/hoverService.ts', { line: 1 }),
      hit('role-naming', 'platform/spatial/spatialIndexService.ts', { line: 1 }),
      hit('role-naming', 'platform/selector/selectorService.ts', { line: 1 }),
      hit('role-naming', 'platform/interaction/gestureArbiterService.ts', { line: 1 }),
      hit('role-naming', 'platform/interaction/editRouterService.ts', { line: 1 }),
    ],
  },
  {
    rule: 'role-naming',
    kind: 'positive',
    name: '非内联导出的禁用 class 名',
    files: {
      'platform/hover/hoverService.ts': 'class HoverController {}\nexport { HoverController };',
      'platform/spatial/spatialIndexService.ts':
        'class SpatialManager {}\nexport default SpatialManager;',
    },
    expect: [
      hit('role-naming', 'platform/hover/hoverService.ts', { line: 2 }),
      hit('role-naming', 'platform/spatial/spatialIndexService.ts', { line: 2 }),
    ],
  },
  {
    rule: 'role-naming',
    kind: 'negative',
    name: '近邻后缀、字符串/注释/正则与测试文件不误报',
    files: {
      'platform/foo/fooControllerFactory.ts': 'export class FooControllerFactory {}',
      'platform/foo/fooService.ts':
        'export class FooService {}\nexport class FooRouterService {}\nexport abstract class BaseManagerService {}',
      'platform/foo/fooRouterService.ts': 'export const router = 1;',
      'platform/foo/fooArbiterService.ts': 'export const arbiter = 1;',
      'platform/foo/managementUtils.ts': 'export class ManagementHelper {}',
      'platform/foo/notes.ts':
        '// export class CommentController {}\nexport const note = "export class StringManager {}";\nexport const tpl = `export class TplCoordinator {}`;\nexport const re = /export class RegexController/;',
      'platform/foo/fooController.test.ts': 'export class FakeController {}',
      'platform/__tests__/FooManager.ts': 'export class FakeManager {}',
    },
    expect: [],
  },
  {
    rule: 'ops-pure',
    kind: 'positive',
    name: 'Ops 文件导出 class 与内部 class 声明',
    files: {
      'platform/layer/layerOps.ts': 'export class LayerOps {\n  value = 1;\n}\n',
      'platform/layer/orderOps.ts':
        'const helper = 1;\nclass InternalOrder {\n  run() {}\n}\nexport { InternalOrder };\n',
    },
    expect: [
      hit('ops-pure', 'platform/layer/layerOps.ts', { line: 1, includes: ['LayerOps'] }),
      hit('ops-pure', 'platform/layer/orderOps.ts', { line: 2, includes: ['InternalOrder'] }),
    ],
  },
  {
    rule: 'ops-pure',
    kind: 'negative',
    name: 'Ops 纯函数、注释/字符串/模板/正则与测试文件不误报',
    files: {
      'platform/layer/layerOps.ts':
        'export const reorder = (ids: readonly string[]): string[] => [...ids].sort();\nexport function contains(ids: readonly string[], id: string): boolean {\n  return ids.includes(id);\n}\nexport const EMPTY_ORDER: readonly string[] = [];',
      'tools/eraser/eraserOps.ts':
        'export const clamp = (n: number, max: number): number => Math.min(n, max);',
      'platform/layer/safeOps.ts': [
        '// export class CommentController {}',
        '/* class BlockManager extends Disposable {} */',
        'export const note = "export class StringController {}";',
        'export const tpl = `export class TemplateManager {}`;',
        'export const re = /class RegexCoordinator\\s+\\{/;',
        'export const className = "not-a-class";',
        'export const keyed = { class: "literal-key" };',
        'export const pick = (o: { class?: string }): string | undefined => o.class;',
      ].join('\n'),
      '__tests__/fakeOps.ts': 'export class FakeOps {}',
      'platform/layer/layerOps.test.ts': 'export class TestOps {}',
      'platform/__tests__/layerOps.ts': 'export class NestedOps {}',
    },
    expect: [],
  },
  {
    rule: 'widgets-shape',
    kind: 'positive',
    name: 'widgets/ 根目录散落 .ts',
    files: {
      'widgets/README.md': '# widgets',
      'widgets/legacyHelper.ts': 'export const helper = 1;',
      'widgets/another.ts': 'export const another = 1;',
    },
    expect: hits('widgets-shape', ['widgets/legacyHelper.ts', 'widgets/another.ts']),
  },
  {
    rule: 'widgets-shape',
    kind: 'positive',
    name: '三件套缺失（部分缺失、仅 README、仅嵌套、忽略测试文件）',
    files: {
      'widgets/bpmn/bpmnService.ts': 'export class BpmnService {}',
      'widgets/bpmn/__tests__/bpmnModel.ts': 'export class BpmnModel {}',
      'widgets/bpmn/__tests__/bpmnVm.ts': 'export class BpmnVm {}',
      'widgets/empty/README.md': '# empty slice',
      'widgets/empty/__tests__/emptyService.ts': 'export class EmptyService {}',
      'widgets/tree/service/treeService.ts': 'export class TreeService {}',
      'widgets/tree/model/treeMapModel.ts': 'export class TreeMapModel {}',
      'widgets/tree/vm/treeMapVm.ts': 'export class TreeMapVm {}',
    },
    expect: [
      hit('widgets-shape', 'widgets/bpmn', { includes: ['*Model.ts', '*Vm.ts'] }),
      hit('widgets-shape', 'widgets/empty', {
        includes: ['*Model.ts', '*Vm.ts', '*Service.ts'],
      }),
      hit('widgets-shape', 'widgets/tree', {
        includes: ['*Model.ts', '*Vm.ts', '*Service.ts'],
      }),
    ],
  },
  {
    rule: 'widgets-shape',
    kind: 'negative',
    name: '三件套齐全，允许附加文件、测试与 __tests__',
    files: {
      'widgets/README.md': '# widgets',
      ...trio('shape'),
      'widgets/shape/shapeActionBar.ts': 'export const items = [];',
      'widgets/shape/shapeGeometry.ts': 'export const area = (w: number, h: number) => w * h;',
      'widgets/shape/shape.test.ts': 'export const testOnly = 1;',
      'widgets/shape/__tests__/shapeModel.ts': 'export class FakeModel {}',
      ...trio('sequence', 'lifeline'),
      'widgets/sequence/lifelineActionBar.ts': 'export const items = [];',
      'widgets/sequence/activationModel.ts': 'export class ActivationModel {}',
      'widgets/sequence/activationVm.ts': 'export class ActivationVm {}',
      'widgets/sequence/activationService.ts': 'export class ActivationService {}',
      'widgets/sequence/sequenceService.ts': 'export class SequenceService {}',
      'widgets/__tests__/shared.ts': 'export class SharedTestHelper {}',
    },
    expect: [],
  },
  {
    rule: 'bare-diagram-names',
    kind: 'positive',
    name: '裸 mind.ts / org.ts（含 tree 子目录与普通目录）',
    files: {
      'common/mind.ts': 'export const mind = 1;',
      'platform/layout/org.ts': 'export const org = 1;',
      ...trio('tree'),
      'widgets/tree/connector/mind.ts': 'export const connector = 1;',
      'widgets/tree/nav/org.ts': 'export const nav = 1;',
    },
    expect: hits('bare-diagram-names', [
      'common/mind.ts',
      'platform/layout/org.ts',
      'widgets/tree/connector/mind.ts',
      'widgets/tree/nav/org.ts',
    ]),
  },
  {
    rule: 'bare-diagram-names',
    kind: 'negative',
    name: '带职责后缀近邻与 __tests__ / .test. / .spec. 豁免',
    files: {
      'common/mindMap.ts': 'export const mindMap = 1;',
      'common/orgChart.ts': 'export const orgChart = 1;',
      ...trio('tree'),
      'widgets/tree/connector/mindConnector.ts': 'export const connector = 1;',
      'widgets/tree/layout/orgLayout.ts': 'export const layout = 1;',
      '__tests__/mind.ts': 'export const testMind = 1;',
      '__tests__/org.ts': 'export const testOrg = 1;',
      'common/__tests__/mind.ts': 'export const testNestedMind = 1;',
      'common/mind.test.ts': 'export const testCase = 1;',
      'common/org.spec.ts': 'export const specCase = 1;',
    },
    expect: [],
  },
];

function matchesExpectation(actual, expected) {
  if (actual.rule !== expected.rule || actual.rel !== expected.rel) return false;
  if (expected.line !== undefined && actual.line !== expected.line) return false;
  return (expected.includes ?? []).every((part) => actual.message.includes(part));
}

function describeExpectation(expected) {
  const line = expected.line === undefined ? '' : `:${expected.line}`;
  const includes = expected.includes ? `（含 ${expected.includes.join('、')}）` : '';
  return `${expected.rule}@${expected.rel}${line}${includes}`;
}

function describeViolation(v) {
  const line = v.line === undefined ? '' : `:${v.line}`;
  return `${v.rule}@${v.rel}${line}（${v.message}）`;
}

function runSelfTest(verbose) {
  const failures = [];
  const coverage = new Map(RULES.map((rule) => [rule.id, { positive: 0, negative: 0 }]));
  for (const fixture of FIXTURES) {
    const counts = coverage.get(fixture.rule);
    if (counts) counts[fixture.kind] += 1;
    const actual = checkTree(fixtureTree(fixture.files, fixture.dirs)).violations;
    const unmatched = [...actual];
    const missing = [];
    for (const expected of fixture.expect) {
      const index = unmatched.findIndex((v) => matchesExpectation(v, expected));
      if (index >= 0) unmatched.splice(index, 1);
      else missing.push(expected);
    }
    const ok = missing.length === 0 && unmatched.length === 0;
    const title = RULE_INDEX.get(fixture.rule) + 1;
    const kind = fixture.kind === 'positive' ? '正夹具' : '负夹具';
    const label = `规则 ${title} · ${kind}：${fixture.name}`;
    if (verbose) console.log(`  ${ok ? '✓' : '✗'} ${label}`);
    if (!ok) {
      const expectedText = fixture.expect.map(describeExpectation).join('；') || '[]';
      const actualText = actual.map(describeViolation).join('；') || '[]';
      const detail = `${label}（期望 [${expectedText}]，实际 [${actualText}]）`;
      if (verbose) console.log(`      ${detail}`);
      failures.push(detail);
    }
  }
  for (const rule of RULES) {
    const counts = coverage.get(rule.id);
    const title = RULE_INDEX.get(rule.id) + 1;
    if (!counts || counts.positive === 0) failures.push(`规则 ${title} ${rule.title} 缺少正夹具`);
    if (!counts || counts.negative === 0) failures.push(`规则 ${title} ${rule.title} 缺少负夹具`);
  }
  return failures;
}

function formatLocation(v) {
  const rel = `${CORE_SRC}/${v.rel}`;
  if (v.dir) return `${rel}/`;
  return v.line === undefined ? rel : `${rel}:${v.line}`;
}

function runFullScan() {
  const { violations, scannedFiles, ruleCounts } = checkTree(collectTree());
  if (violations.length === 0) {
    console.log(
      `[core-structure] OK（扫描 ${scannedFiles} 个非测试 .ts 文件，${RULES.length} 条规则，自检 ${FIXTURES.length} 条夹具通过）`,
    );
    return;
  }
  console.error(
    `[core-structure] 发现 ${violations.length} 处结构违规（扫描 ${scannedFiles} 个非测试 .ts 文件，${RULES.length} 条规则）：`,
  );
  RULES.forEach((rule, index) => {
    const items = violations.filter((v) => v.rule === rule.id);
    if (items.length === 0) return;
    console.error(`  规则 ${index + 1} · ${rule.title}（${items.length} 处）`);
    for (const v of items) console.error(`    - ${formatLocation(v)}：${v.message}`);
    console.error(`    指引：${rule.hint}`);
  });
  const stats = RULES.map((rule, index) => `规则${index + 1}=${ruleCounts.get(rule.id)}`).join(
    '，',
  );
  console.error(`  合计 ${violations.length} 处违规；按规则统计：${stats}`);
  console.error('  修正后重跑 node scripts/check-core-structure.mjs');
  process.exitCode = 1;
}

const selfTestOnly = process.argv.includes('--self-test');
if (selfTestOnly) {
  console.log(`[core-structure] 自检 ${FIXTURES.length} 条夹具（${RULES.length} 条规则）：`);
}
const selfFailures = runSelfTest(selfTestOnly);
if (selfFailures.length > 0) {
  console.error(`[core-structure] 自检失败 ${selfFailures.length} 条（护栏规则失去区分能力）：`);
  for (const failure of selfFailures) console.error(`  - ${failure}`);
  process.exitCode = 1;
} else if (selfTestOnly) {
  console.log(`[core-structure] 自检 OK（${FIXTURES.length} 条夹具，${RULES.length} 条规则）`);
} else {
  runFullScan();
}
