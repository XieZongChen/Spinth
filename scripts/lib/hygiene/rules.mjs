/** 日期/测试标题规则与扫描范围（hygiene 拆分） */
export const DATE_RE = /\b20\d{2}-(?:0[1-9]|1[0-2])(?:-[0-3]\d)?\b/g;
export const TRACE_EXEMPT_RE = /^docs\/(?:20-|02-data-and-storage\/)project-file\.md$/;

export function isTraceScoped(file) {
  if (file.startsWith('specs/') || TRACE_EXEMPT_RE.test(file)) return false;
  if (file === 'AGENTS.md' || file.startsWith('docs/')) return true;
  if (file.startsWith('packages/') || file.startsWith('scripts/') || file.startsWith('.github/'))
    return true;
  if (!file.includes('/')) {
    return (
      /\.(?:ts|tsx|js|mjs|json|yml|yaml|css|html)$/.test(file) ||
      /^\.(?:prettierignore|gitignore|npmrc|nvmrc|editorconfig)$/.test(file) ||
      file === 'pnpm-workspace.yaml'
    );
  }
  return false;
}

/** 测试标题过程痕迹：只查 describe/it/test 的首个字符串参数 */
export const TITLE_TRACE_RULES = [
  /\b20\d{2}-(?:0[1-9]|1[0-2])(?:-[0-3]\d)?\b/,
  /Batch\s*\d+/,
  /批次/,
  /第[一二三四五六七八九十\d]+\s*轮/,
  /[一二三四五六七八九十\d]+\s*轮\s*(?:审查|复审|返工|拍板)/,
  /\d+\s*轮\s*[🟠🟡🔴]/u,
  /复审|返工|揪出|实锤|审计补测/,
  /\bREVIEW\b/i,
  /三分批/,
  /批次\s*[A-Z0-9]/,
  /(?<![单首每多第])批\s*[A-Z]/,
  /(?<![单首每多第一二三四五六七八九十两0-9])批\s*\d+(?:\.\d+)?/,
  /（\s*·|·\s*）/,
];
