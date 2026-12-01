import { commentRanges } from './commentRanges.mjs';

/** 过程编号/残句（注释范围）：三分批、批次 A1、批 A/批 3、孤立括号 */
export const PROCESS_TRACE_RULES = [
  /三分批/,
  /批次\s*[A-Z0-9]/,
  /(?<![单首每多第])批\s*[A-Z]/,
  /(?<![单首每多第一二三四五六七八九十两0-9])批\s*\d+(?:\.\d+)?/,
  /（\s*·|·\s*）/,
  /（）|（\s*[，,]|[，,]\s*）/,
];

/** 注释范围扫描；docs/specs/AGENTS 不扫（由 docs 清理与自检覆盖，避免正常用语误报） */
export function countCommentProcessTraces(file, text) {
  if (file.startsWith('docs/') || file.startsWith('specs/') || file === 'AGENTS.md') return [];
  const ranges = commentRanges(file, text);
  if (ranges.length === 0) return [];
  const lines = text.split('\n');
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  const lineOf = (pos) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (starts[mid] <= pos) lo = mid + 1;
      else hi = mid - 1;
    }
    return hi;
  };
  const hits = new Map();
  for (const [start, end] of ranges) {
    const slice = text.slice(start, end);
    for (const re of PROCESS_TRACE_RULES) {
      for (const m of slice.matchAll(
        new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'),
      )) {
        const line = lineOf(start + (m.index ?? 0)) + 1;
        if (!hits.has(line)) hits.set(line, (lines[line - 1] ?? '').trim().slice(0, 200));
      }
    }
  }
  return [...hits.entries()].map(([line, snippet]) => ({ line, snippet }));
}
