import { z } from 'zod';

type AnyZodObject = z.ZodObject<z.ZodRawShape>;

/** 每个 schema 一份键集签名 → pick 结果。WeakMap 键是 schema 实例，天然按控件隔离 */
const pickCache = new WeakMap<AnyZodObject, Map<string, AnyZodObject>>();

const KEY_SEP = '\u0000';

/**
 * `schema.pick` 缓存（docs/03-render-and-interaction/performance.md）：zod 4 的 pick 会克隆 ZodObject，JIT fastpath
 * 按实例惰性编译；热路径每次 update 都新建实例等于每次重新编译。签名取排序后的
 * 键集——命中结果与调用历史无关，同一键集的任意顺序共享同一个实例。
 */
export function pickSchemaCached(schema: AnyZodObject, keys: readonly string[]): AnyZodObject {
  const sorted = [...keys].sort();
  const signature = sorted.join(KEY_SEP);
  let bySignature = pickCache.get(schema);
  if (!bySignature) {
    bySignature = new Map();
    pickCache.set(schema, bySignature);
  }
  const cached = bySignature.get(signature);
  if (cached) return cached;
  const picked = schema.pick(
    Object.fromEntries(sorted.map((k) => [k, true])) as Record<string, true>,
  ) as AnyZodObject;
  bySignature.set(signature, picked);
  return picked;
}

/**
 * 缓存实例的 shape 是排序键序，parse 输出也会按该序。`DataProcessor.update` 逐键
 * `yData.set`，新键的 Y.Map 插入序可观察——多键 patch 按原 patch 键序回排，
 * 保持改动前语义。单键热路径由调用方跳过，不产生额外分配。
 */
export function reorderParsedByKeys(
  parsed: Record<string, unknown>,
  keys: readonly string[],
): Record<string, unknown> {
  if (keys.length <= 1) return parsed;
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    if (Object.prototype.hasOwnProperty.call(parsed, k)) out[k] = parsed[k];
  }
  for (const k of Object.keys(parsed)) {
    if (!Object.prototype.hasOwnProperty.call(out, k)) out[k] = parsed[k];
  }
  return out;
}
