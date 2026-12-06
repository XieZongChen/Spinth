import { describe, expect, it } from 'vitest';
import {
  COMPARTMENT_MIN_H,
  COMPARTMENT_MIN_W,
  HEADER_PAD_Y,
  HEADER_TEXT_H,
  SECTION_LINE_H,
  SECTION_PAD_Y,
  STEREOTYPE_H,
  autoHeightTarget,
  constrainCompartmentResize,
  hitCompartmentPart,
  layoutCompartment,
  parseEntityRow,
  sectionClipRect,
} from '../../../widgets/compartment/compartmentLayout';

const baseData = {
  variant: 'class' as const,
  header: 'User',
  sections: ['- id', '+ save()'],
};

describe('parseEntityRow（docs/04-widgets-and-diagrams/uml-class-and-er.md）', () => {
  it('PK / FK / PK,FK / FK,PK 大小写不敏感，后接空白', () => {
    expect(parseEntityRow('PK id uuid')).toEqual({ badges: ['PK'], name: 'id', typeText: 'uuid' });
    expect(parseEntityRow('fk user_id uuid')).toEqual({
      badges: ['FK'],
      name: 'user_id',
      typeText: 'uuid',
    });
    expect(parseEntityRow('PK,FK id uuid')).toEqual({
      badges: ['PK', 'FK'],
      name: 'id',
      typeText: 'uuid',
    });
    expect(parseEntityRow('FK,PK id uuid')).toEqual({
      badges: ['PK', 'FK'],
      name: 'id',
      typeText: 'uuid',
    });
  });

  it('冒号优先；无冒号按连续空白拆；无类型单列；无徽标', () => {
    expect(parseEntityRow('email: varchar')).toEqual({
      badges: [],
      name: 'email',
      typeText: 'varchar',
    });
    expect(parseEntityRow('email varchar(255) not null')).toEqual({
      badges: [],
      name: 'email',
      typeText: 'varchar(255) not null',
    });
    expect(parseEntityRow('name:')).toEqual({ badges: [], name: 'name', typeText: '' });
    expect(parseEntityRow('id')).toEqual({ badges: [], name: 'id', typeText: '' });
  });

  it('空行占位；PK 后无内容', () => {
    expect(parseEntityRow('')).toEqual({ badges: [], name: '', typeText: '' });
    expect(parseEntityRow('PK')).toEqual({ badges: ['PK'], name: '', typeText: '' });
  });
});

describe('layoutCompartment（docs/04-widgets-and-diagrams/uml-class-and-er.md）', () => {
  it('无构造型：头 32、两栏自然 26、余量给最后一栏、contentHeight 84', () => {
    const l = layoutCompartment(baseData, 200, 132);
    expect(l.headerRect).toEqual({ x: 0, y: 0, width: 200, height: 32 });
    expect(l.headerTextRect).toEqual({ x: 8, y: HEADER_PAD_Y, width: 184, height: HEADER_TEXT_H });
    expect(l.stereotypeRect).toBeNull();
    expect(l.sectionRects).toEqual([
      { x: 0, y: 32, width: 200, height: 26 },
      { x: 0, y: 58, width: 200, height: 26 + 48 },
    ]);
    expect(l.dividerYs).toEqual([32, 58]);
    expect(l.contentHeight).toBe(84);
    expect(autoHeightTarget(baseData, 200)).toBe(84);
  });

  it('有构造型：头 48、栏从 48 起；多行按行数撑高', () => {
    const l = layoutCompartment(
      { ...baseData, stereotype: 'interface', sections: ['- a\n- b', '+ save()'] },
      200,
      0,
    );
    expect(l.headerRect.height).toBe(48);
    expect(l.stereotypeRect).toEqual({ x: 0, y: HEADER_PAD_Y, width: 200, height: STEREOTYPE_H });
    expect(l.headerTextRect.y).toBe(HEADER_PAD_Y + STEREOTYPE_H);
    expect(l.sectionRects[0]!.height).toBe(2 * SECTION_LINE_H + SECTION_PAD_Y * 2);
    expect(l.sectionRects[1]!.y).toBe(48 + l.sectionRects[0]!.height);
    expect(l.contentHeight).toBe(48 + l.sectionRects[0]!.height + l.sectionRects[1]!.height);
  });

  it('外部高度小于内容：sectionRects 保留自然高（不吞栏）', () => {
    const l = layoutCompartment(baseData, 200, 40);
    expect(l.sectionRects).toHaveLength(2);
    expect(l.sectionRects[0]!.height).toBe(26);
    expect(l.contentHeight).toBe(84);
  });
});

describe('sectionClipRect（class 文字裁剪）', () => {
  it('正常/外框更矮/栏高于外框', () => {
    expect(sectionClipRect({ x: 0, y: 32, width: 200, height: 80 }, 200, 200)).toEqual({
      x: 0,
      y: 32,
      width: 200,
      height: 80,
    });
    expect(sectionClipRect({ x: 0, y: 32, width: 200, height: 80 }, 200, 60)).toEqual({
      x: 0,
      y: 32,
      width: 200,
      height: 28,
    });
    expect(sectionClipRect({ x: 0, y: 80, width: 200, height: 80 }, 200, 60).height).toBe(0);
  });
});

describe('hitCompartmentPart / constrainCompartmentResize', () => {
  const layout = layoutCompartment(baseData, 200, 132);

  it('标题 / 第 0 栏 / 第 1 栏 / 框外', () => {
    expect(hitCompartmentPart({ x: 10, y: 10 }, layout)).toBe('header');
    expect(hitCompartmentPart({ x: 10, y: 40 }, layout)).toEqual({ section: 0 });
    expect(hitCompartmentPart({ x: 10, y: 70 }, layout)).toEqual({ section: 1 });
    expect(hitCompartmentPart({ x: 10, y: 120 }, layout)).toEqual({ section: 1 });
    expect(hitCompartmentPart({ x: 10, y: -1 }, layout)).toBeNull();
    expect(hitCompartmentPart({ x: 10, y: 200 }, layout)).toBeNull();
  });

  it('缩放钳到 140×72；west/north 同步移动 x/y', () => {
    const start = { x: 0, y: 0, width: 200, height: 132 };
    expect(constrainCompartmentResize(start, { x: 0, y: 0, width: 100, height: 50 }, 'se')).toEqual(
      {
        x: 0,
        y: 0,
        width: COMPARTMENT_MIN_W,
        height: COMPARTMENT_MIN_H,
      },
    );
    expect(
      constrainCompartmentResize(start, { x: 50, y: 50, width: 100, height: 50 }, 'nw'),
    ).toEqual({
      x: 60,
      y: 60,
      width: COMPARTMENT_MIN_W,
      height: COMPARTMENT_MIN_H,
    });
  });
});
