import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { pickSchemaCached, reorderParsedByKeys } from '../base/schemaPickCache';

describe('schemaPickCache', () => {
  const schema = z.object({ a: z.string(), b: z.number() });

  it('同键集不同顺序命中同一实例', () => {
    expect(pickSchemaCached(schema, ['a', 'b'])).toBe(pickSchemaCached(schema, ['b', 'a']));
  });

  it('不同键集不串用', () => {
    const ab = pickSchemaCached(schema, ['a', 'b']);
    const a = pickSchemaCached(schema, ['a']);
    expect(a).not.toBe(ab);
    expect(Object.keys(a.shape)).toEqual(['a']);
    expect(Object.keys(ab.shape)).toEqual(['a', 'b']);
  });

  it('非法值仍抛错', () => {
    const picked = pickSchemaCached(schema, ['a']);
    expect(() => picked.parse({ a: 1 })).toThrow();
  });

  it('不同 schema 互不干扰', () => {
    const s1 = z.object({ a: z.string() });
    const s2 = z.object({ a: z.number() });
    const p1 = pickSchemaCached(s1, ['a']);
    const p2 = pickSchemaCached(s2, ['a']);
    expect(p1).not.toBe(p2);
    expect(p1.parse({ a: 'x' })).toEqual({ a: 'x' });
    expect(() => p2.parse({ a: 'x' })).toThrow();
  });

  it('多键 parse 输出按 patch 键序回排', () => {
    const picked = pickSchemaCached(schema, ['b', 'a']);
    const parsed = picked.parse({ a: 'x', b: 1 }) as Record<string, unknown>;
    expect(Object.keys(parsed)).toEqual(['a', 'b']); // 缓存实例的 shape 是排序键序
    expect(Object.keys(reorderParsedByKeys(parsed, ['b', 'a']))).toEqual(['b', 'a']);
  });
});
