import { DATE_RE, isTraceScoped } from './rules.mjs';
import { commentRanges } from './commentRanges.mjs';

export function countTraceDates(file, text) {
  if (!isTraceScoped(file)) return [];
  const ranges =
    file.endsWith('.md') || file.startsWith('docs/')
      ? [[0, text.length]]
      : commentRanges(file, text);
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
    for (const m of slice.matchAll(DATE_RE)) {
      const line = lineOf(start + (m.index ?? 0)) + 1;
      if (!hits.has(line)) hits.set(line, (lines[line - 1] ?? '').trim().slice(0, 200));
    }
  }
  return [...hits.entries()].map(([line, snippet]) => ({ line, snippet }));
}
