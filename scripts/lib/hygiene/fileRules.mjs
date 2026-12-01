/** 路径/隐私/文档历史规则（hygiene 拆分；行为与原单文件逐字一致） */
export const deniedPaths = [
  { re: /(^|\/)HANDOFF[^/]*$/i, reason: '本机文档不入库' },
  { re: /(^|\/)[^/]*handoff[^/]*$/i, reason: '本机文档不入库' },
  { re: /(^|\/)\.env(\.local)?$/i, reason: '.env 不入库' },
];

export const genericRules = [
  {
    re: /(?:^|[\s"'`=([{<])\/(?:Users|home)\/[^/\s]+/m,
    reason: '本机绝对路径',
  },
  { re: /[A-Za-z]:\\Users\\/i, reason: '本机绝对路径（Windows）' },
  {
    re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/,
    reason: '邮箱地址',
  },
  {
    re: /(?:ghp_|github_pat_|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/,
    reason: '疑似密钥/私钥',
  },
];

/** 逐文件豁免（按 reason 精确匹配） */
export const FILE_EXEMPTIONS = new Map([['THIRD_PARTY_NOTICES.md', new Set(['邮箱地址'])]]);

/** 一次性脚本/扫描产物目录（staged 模式也拦截） */
export const isCacheScratch = (file) => file.startsWith('.cache/');

export const docsRules = [
  {
    re: /^\s*#{1,6}\s*(?:\d+[.、]\s*)?(?:变更记录|更新记录|历史记录|验收记录|实施记录)(?:\s|$|[（(：:])/m,
    reason: '文档不写历史/验收流水账',
  },
  { re: /\bPR[1-9][0-9]?\b/, reason: '文档不写 PR 编号' },
  {
    re: /已(?:实现|修复|完成|上线|冻结)（20\d{2}-/,
    reason: '文档不写带日期的历史状态',
  },
  { re: /\bcommit\s+[0-9a-f]{7,40}\b/i, reason: '文档不写提交哈希' },
];
