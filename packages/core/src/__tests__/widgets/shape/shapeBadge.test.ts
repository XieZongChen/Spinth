import { Graphics } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { ShapeBadgeSchema, ShapeSchema } from '../../../types';
import { drawShapeBadge, shapeBadgeGeometry } from '../../../widgets/shape/shapeBadge';
import { updateSelectedStyle } from '../../../board/commands/styleCommands';
import { buildActionBarSchema } from '../../../board/api/boardActionBar';
import type { IActionBarHost } from '../../../board/api/boardHost';
import { createBoardStyleHost } from '../../helpers/boardHostStub';

/** 任务 / 子流程角标（docs/04-widgets-and-diagrams/bpmn.md）：几何坐标、小框早退、schema 迁移、
 *  命令转写与 ActionBar 条件展示。 */

describe('shapeBadgeGeometry：三种角标几何', () => {
  it('bpmn-user：左上 (8,8) 14×14，头圆 + 肩弧', () => {
    const g = shapeBadgeGeometry('bpmn-user', 120, 80)!;
    expect(g.box).toEqual({ x: 8, y: 8, width: 14, height: 14 });
    expect(g.head).toBeDefined();
    expect(g.head!.cx).toBeCloseTo(15, 6);
    expect(g.head!.cy).toBeCloseTo(13.2, 6);
    expect(g.head!.r).toBeCloseTo(3.1, 6);
    expect(g.shoulder!.from.x).toBeCloseTo(10.2, 6);
    expect(g.shoulder!.from.y).toBeCloseTo(21.2, 6);
    expect(g.shoulder!.control.x).toBeCloseTo(15, 6);
    expect(g.shoulder!.control.y).toBeCloseTo(14.8, 6);
    expect(g.shoulder!.to.x).toBeCloseTo(19.8, 6);
    expect(g.hub).toBeUndefined();
    expect(g.teeth).toBeUndefined();
  });

  it('bpmn-service：左上 (8,8) 14×14，中心圆 + 6 齿短线', () => {
    const g = shapeBadgeGeometry('bpmn-service', 120, 80)!;
    expect(g.box).toEqual({ x: 8, y: 8, width: 14, height: 14 });
    expect(g.hub!.cx).toBeCloseTo(15, 6);
    expect(g.hub!.cy).toBeCloseTo(15, 6);
    expect(g.hub!.r).toBeCloseTo(3.8, 6);
    expect(g.teeth).toHaveLength(6);
    // 第一齿朝上：内端紧贴圆环 y=11.2、外端 y=8.5（14×14 区域内）
    expect(g.teeth![0]!.from.x).toBeCloseTo(15, 6);
    expect(g.teeth![0]!.from.y).toBeCloseTo(11.2, 6);
    expect(g.teeth![0]!.to.y).toBeCloseTo(8.5, 6);
    for (const t of g.teeth!) {
      for (const p of [t.from, t.to]) {
        expect(p.x).toBeGreaterThanOrEqual(8 - 1e-9);
        expect(p.x).toBeLessThanOrEqual(22 + 1e-9);
        expect(p.y).toBeGreaterThanOrEqual(8 - 1e-9);
        expect(p.y).toBeLessThanOrEqual(22 + 1e-9);
      }
    }
  });

  it('bpmn-subprocess：底部居中 (width/2-7, height-18) 方框 + 居中十字', () => {
    const g = shapeBadgeGeometry('bpmn-subprocess', 120, 80)!;
    expect(g.box).toEqual({ x: 53, y: 62, width: 14, height: 14, radius: 2 });
    expect(g.plus).toHaveLength(2);
    expect(g.plus![0]!.from).toEqual({ x: 56, y: 69 });
    expect(g.plus![0]!.to).toEqual({ x: 64, y: 69 });
    expect(g.plus![1]!.from).toEqual({ x: 60, y: 65 });
    expect(g.plus![1]!.to).toEqual({ x: 60, y: 73 });
    expect(g.head).toBeUndefined();
    expect(g.hub).toBeUndefined();
  });
});

describe('shapeBadgeGeometry：小框早退', () => {
  it('宽 < 48 或高 < 36 不画；48×36 恰好可画', () => {
    expect(shapeBadgeGeometry('bpmn-user', 47, 80)).toBeNull();
    expect(shapeBadgeGeometry('bpmn-service', 80, 35)).toBeNull();
    expect(shapeBadgeGeometry('bpmn-subprocess', 48, 36)).not.toBeNull();
  });

  it('drawShapeBadge 早退时零绘制；可画时只 stroke 不 fill', () => {
    const small = new Graphics();
    const smallStroke = vi.spyOn(small, 'stroke');
    drawShapeBadge(small, 'bpmn-user', 47, 80, 0x333333);
    expect(smallStroke).not.toHaveBeenCalled();

    for (const badge of ['bpmn-user', 'bpmn-service', 'bpmn-subprocess'] as const) {
      const g = new Graphics();
      const stroke = vi.spyOn(g, 'stroke');
      const fill = vi.spyOn(g, 'fill');
      drawShapeBadge(g, badge, 120, 80, 0x333333);
      expect(stroke, badge).toHaveBeenCalled();
      expect(fill, badge).not.toHaveBeenCalled();
    }
  });
});

describe('ShapeSchema.badge：显式值 / 旧文档零迁移', () => {
  const base = { id: 's1', type: 'SHAPE' as const, zOrder: 'a', shapeType: 'round-rect' as const };

  it('三值放行，选项顺序固定', () => {
    expect(ShapeBadgeSchema.options).toEqual(['bpmn-user', 'bpmn-service', 'bpmn-subprocess']);
    for (const badge of ShapeBadgeSchema.options) {
      expect(ShapeSchema.parse({ ...base, badge }).badge).toBe(badge);
    }
  });

  it('旧文档无 badge 键（optional 无 default，无幻影字段）', () => {
    const parsed = ShapeSchema.parse(base);
    expect(parsed.badge).toBeUndefined();
    expect('badge' in parsed).toBe(false);
  });

  it('未知值拒绝', () => {
    expect(() => ShapeSchema.parse({ ...base, badge: 'bpmn-boundary' })).toThrow();
  });
});

describe('updateSelectedStyle：badge 哨兵转写', () => {
  function makeHost() {
    const model = { toJSON: () => ({}), update: vi.fn() };
    const host = createBoardStyleHost({
      selector: { selected$: { value: ['S1'] } },
      viewport: { editable$: { value: true } },
      engine: { transact: (fn: () => void) => fn(), getModelById: () => model },
      history: { stopCapturing: vi.fn() },
    });
    return { host, model };
  }

  it("badge:'none' → 写 undefined（键留存，读回缺省）", () => {
    const { host, model } = makeHost();
    updateSelectedStyle(host, { badge: 'none' });
    const patch = model.update.mock.calls[0]![0] as Record<string, unknown>;
    expect('badge' in patch).toBe(true);
    expect(patch.badge).toBeUndefined();
  });

  it('合法 badge 原样透传', () => {
    const { host, model } = makeHost();
    updateSelectedStyle(host, { badge: 'bpmn-service' });
    expect(model.update.mock.calls[0]![0]).toEqual({ badge: 'bpmn-service' });
  });
});

describe('SHAPE ActionBar：任务标记仅已有 badge 的 round-rect', () => {
  function makeBarHost(data: Record<string, unknown>) {
    return {
      selector: { selected$: { value: ['w1'] } },
      vmEngine: { getVmById: () => ({ id: 'w1', type: 'SHAPE' }) },
      engine: { getModelById: () => ({ toJSON: () => data }) },
      styleBrush: { hasStyleBrush: false },
    } as unknown as IActionBarHost;
  }

  it('round-rect + badge：出现「任务标记」，选项短文本互异且无图标', () => {
    const s = buildActionBarSchema(
      makeBarHost({ shapeType: 'round-rect', badge: 'bpmn-user' }),
      () => 0,
    );
    const item = s?.items.find((i) => i.id === 'badge');
    expect(item).toMatchObject({ kind: 'popover', label: '任务标记', value: 'bpmn-user' });
    expect(item?.options?.map((o) => o.id)).toEqual([
      'none',
      'bpmn-user',
      'bpmn-service',
      'bpmn-subprocess',
    ]);
    expect(item?.options?.map((o) => o.text)).toEqual(['无', '人工', '服务', '折叠']);
    expect(item?.options?.every((o) => o.icon === undefined)).toBe(true);
  });

  it('无 badge / 非 round-rect：不出现该项（普通 SHAPE 零变化）', () => {
    const noBadge = buildActionBarSchema(makeBarHost({ shapeType: 'round-rect' }), () => 0);
    expect(noBadge?.items.some((i) => i.id === 'badge')).toBe(false);
    const rect = buildActionBarSchema(
      makeBarHost({ shapeType: 'rect', badge: 'bpmn-user' }),
      () => 0,
    );
    expect(rect?.items.some((i) => i.id === 'badge')).toBe(false);
  });
});
