import { describe, expect, it } from 'vitest';
import {
  CANVAS_FONT_HAND,
  CANVAS_FONT_MONO,
  CANVAS_FONT_SANS,
  FONT_FAMILY_KEYS,
  resolveFontFamily,
} from '../../common/font';
import { ShapeSchema, StickySchema, TextSchema } from '../../types/widget';

describe('画布字体单一源', () => {
  it('三档字体栈与缺省 sans', () => {
    expect(FONT_FAMILY_KEYS).toEqual(['sans', 'mono', 'hand']);
    expect(resolveFontFamily()).toBe(CANVAS_FONT_SANS);
    expect(resolveFontFamily('sans')).toBe(CANVAS_FONT_SANS);
    expect(resolveFontFamily('mono')).toBe(CANVAS_FONT_MONO);
    expect(resolveFontFamily('hand')).toBe(CANVAS_FONT_HAND);
  });

  it('TypoFields：三值/undefined 接受，非法值拒绝，旧输入无键', () => {
    const base = { id: 'w1', zOrder: 'a0' };
    for (const Schema of [TextSchema, StickySchema, ShapeSchema] as const) {
      const extra =
        Schema === TextSchema
          ? { text: '<p>x</p>' }
          : Schema === StickySchema
            ? { text: '' }
            : { text: '', shapeType: 'rect' };
      const type = Schema === TextSchema ? 'TEXT' : Schema === StickySchema ? 'STICKY' : 'SHAPE';
      const absent = Schema.parse({ ...base, ...extra, type });
      expect('fontFamily' in absent).toBe(false);
      expect(Schema.parse({ ...base, ...extra, type, fontFamily: 'mono' }).fontFamily).toBe('mono');
      expect(Schema.safeParse({ ...base, ...extra, type, fontFamily: 'serif' }).success).toBe(
        false,
      );
    }
  });
});
