import { describe, expect, it } from 'vitest';
import { buildMultiSelectItems } from '../../board/api/multiSelectActionBar';
import type { IActionBarHost } from '../../board/api/boardHost';

function hostOf(
  models: Record<string, Record<string, unknown>>,
  groupDisabled = false,
): IActionBarHost {
  return {
    engine: {
      getModelById: (id: string) => (models[id] ? { toJSON: () => models[id] } : undefined),
    },
    group: { getGroupActionState: () => ({ id: 'group', disabled: groupDisabled }) },
  } as unknown as IActionBarHost;
}

const sticky = (id: string, color: string): Record<string, unknown> => ({ type: 'STICKY', color });
const shape = (id: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  type: 'SHAPE',
  color: '#e8f0fb',
  fill: 'solid',
  borderColor: '#1f2937',
  borderStyle: 'solid',
  borderWidth: 1,
  fontSize: 14,
  textColor: '#1f2937',
  ...extra,
});

describe('buildMultiSelectItems（公共样式交集）', () => {
  it('全 STICKY → 便签色，不出现边框/文字项', () => {
    const host = hostOf({ a: sticky('a', '#fff3b0'), b: sticky('b', '#fff3b0') });
    const items = buildMultiSelectItems(host, ['a', 'b'], 2);
    const color = items.find((i) => i.id === 'color')!;
    expect(color.label).toBe('便签色');
    expect(color.value).toBe('#fff3b0');
    expect(items.some((i) => i.id === 'borderColor')).toBe(false);
    expect(items.some((i) => i.id === 'fontSize')).toBe(true);
  });

  it('SHAPE + FRAME → 填充色含无填充、边框三项；SHAPE + TEXT 不出 color', () => {
    const host = hostOf({
      s: shape('s'),
      f: { type: 'FRAME', color: '#e8f0fb', fill: 'solid', borderColor: '#1f2937' },
    });
    const items = buildMultiSelectItems(host, ['s', 'f'], 2);
    const color = items.find((i) => i.id === 'color')!;
    expect(color.options?.some((o) => o.id === 'none')).toBe(true);
    expect(items.filter((i) => i.id.startsWith('border')).map((i) => i.id)).toEqual([
      'borderStyle',
      'borderColor',
      'borderWidth',
    ]);

    const mixed = buildMultiSelectItems(
      hostOf({ s: shape('s'), t: { type: 'TEXT', color: '#1f2937', fontSize: 14 } }),
      ['s', 't'],
      2,
    );
    expect(mixed.some((i) => i.id === 'color')).toBe(false);
    expect(mixed.find((i) => i.id === 'fontSize')?.value).toBe('14');
  });

  it('数值字段读取：fontSize/borderWidth 真实值，不同值 Mixed 空串', () => {
    const host = hostOf({
      a: shape('a', { fontSize: 24 }),
      b: shape('b', { fontSize: 24 }),
      c: shape('c', { fontSize: 12 }),
      d: shape('d', { borderWidth: 4 }),
      e: shape('e', { borderWidth: 4 }),
      f: shape('f', { borderWidth: 1 }),
    });
    expect(buildMultiSelectItems(host, ['a', 'b'], 2).find((i) => i.id === 'fontSize')?.value).toBe(
      '24',
    );
    expect(buildMultiSelectItems(host, ['a', 'c'], 2).find((i) => i.id === 'fontSize')?.value).toBe(
      '',
    );
    expect(
      buildMultiSelectItems(host, ['d', 'e'], 2).find((i) => i.id === 'borderWidth')?.value,
    ).toBe('4');
    expect(
      buildMultiSelectItems(host, ['d', 'f'], 2).find((i) => i.id === 'borderWidth')?.value,
    ).toBe('');
  });

  it('无填充优先于残留 color：全 none → none，实心+无填充 → Mixed', () => {
    const host = hostOf({
      n1: shape('n1', { fill: 'none', color: '#e8f0fb' }),
      n2: shape('n2', { fill: 'none', color: '#e8f0fb' }),
      solid: shape('solid'),
    });
    expect(buildMultiSelectItems(host, ['n1', 'n2'], 2).find((i) => i.id === 'color')?.value).toBe(
      'none',
    );
    expect(
      buildMultiSelectItems(host, ['n1', 'solid'], 2).find((i) => i.id === 'color')?.value,
    ).toBe('');
  });

  it('缺省字号回落控件真实默认：SHAPE+SHAPE 14、SHAPE+TEXT 与 SHAPE+STICKY 均 Mixed', () => {
    const host = hostOf({
      s: { type: 'SHAPE', color: '#e8f0fb', fill: 'solid' },
      s2: { type: 'SHAPE', color: '#d1fae5', fill: 'solid' },
      t: { type: 'TEXT', color: '#1f2937' },
      st: { type: 'STICKY', color: '#fff3b0' },
    });
    expect(
      buildMultiSelectItems(host, ['s', 's2'], 2).find((i) => i.id === 'fontSize')?.value,
    ).toBe('14');
    expect(buildMultiSelectItems(host, ['s', 't'], 2).find((i) => i.id === 'fontSize')?.value).toBe(
      '',
    );
    expect(
      buildMultiSelectItems(host, ['s', 'st'], 2).find((i) => i.id === 'fontSize')?.value,
    ).toBe('');
  });

  it('Mixed 公共值回空串；2 选分布禁用、1 参与体整项禁用', () => {
    const host = hostOf({ a: sticky('a', '#fff3b0'), b: sticky('b', '#ffd6e7') });
    const items = buildMultiSelectItems(host, ['a', 'b'], 2);
    expect(items.find((i) => i.id === 'color')?.value).toBe('');
    const align = items.find((i) => i.id === 'alignDistribute')!;
    expect(align.disabled).toBe(false);
    expect(align.options?.find((o) => o.id === 'dist-h')?.disabled).toBe(true);
    expect(align.options?.find((o) => o.id === 'align-left')?.disabled).toBe(false);

    const one = buildMultiSelectItems(host, ['a', 'b'], 1).find((i) => i.id === 'alignDistribute')!;
    expect(one.disabled).toBe(true);
  });

  it('LINE + PEN → 线条色，不出边框与文字项', () => {
    const host = hostOf({
      l: { type: 'LINE', color: '#1f2937' },
      p: { type: 'PEN', color: '#1f2937' },
    });
    const items = buildMultiSelectItems(host, ['l', 'p'], 2);
    expect(items.map((i) => i.id)).toEqual(['alignDistribute', 'group', 'color']);
    const color = items.find((i) => i.id === 'color')!;
    expect(color.label).toBe('线条色');
    expect(color.icon).toBe('connector');
    expect(color.value).toBe('#1f2937');
    expect(color.options?.some((o) => o.id === 'none')).toBe(false);
  });

  it('SHAPE + STICKY + FRAME（含便签）→ 填充色不含无填充、不出边框与文字项', () => {
    const host = hostOf({
      s: shape('s', { color: '#e8f0fb' }),
      st: sticky('st', '#fff3b0'),
      f: { type: 'FRAME', color: '#e8f0fb', fill: 'solid' },
    });
    const items = buildMultiSelectItems(host, ['s', 'st', 'f'], 3);
    expect(items.map((i) => i.id)).toEqual(['alignDistribute', 'group', 'color']);
    const color = items.find((i) => i.id === 'color')!;
    expect(color.label).toBe('填充色');
    expect(color.value).toBe('');
    expect(color.options?.some((o) => o.id === 'none')).toBe(false);
  });

  it('无公共样式组合（IMAGE + PEN）→ 仅出公共结构动作项', () => {
    const host = hostOf({
      img: { type: 'IMAGE' },
      p: { type: 'PEN', color: '#1f2937' },
    });
    const items = buildMultiSelectItems(host, ['img', 'p'], 2);
    expect(items.map((i) => i.id)).toEqual(['alignDistribute', 'group']);
  });
});
