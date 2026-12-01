/* global console */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function loadLocalRules(root) {
  const path = resolve(root, '.hygiene.local.json');
  if (!existsSync(path)) return { patterns: [], paths: [], scoped: [] };
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8'));
    return {
      patterns: Array.isArray(raw.denyPatterns)
        ? raw.denyPatterns.filter((v) => typeof v === 'string' && v.length > 0)
        : [],
      paths: Array.isArray(raw.denyPaths)
        ? raw.denyPaths.filter((v) => typeof v === 'string' && v.length > 0)
        : [],
      scoped: Array.isArray(raw.denyPatternsIn)
        ? raw.denyPatternsIn.filter(
            (e) =>
              e && typeof e.path === 'string' && e.path.length > 0 && Array.isArray(e.patterns),
          )
        : [],
    };
  } catch {
    console.warn('[hygiene] .hygiene.local.json 解析失败，忽略本地拒绝词');
    return { patterns: [], paths: [], scoped: [] };
  }
}
