import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { CompartmentService } from '../../../widgets/compartment/compartmentService';
import type { CompartmentData } from '../../../types';

function makeHarness(data: Record<string, unknown> = {}) {
  const state: Record<string, unknown> = {
    id: 'c1',
    type: 'COMPARTMENT',
    zOrder: 'a0',
    variant: 'class',
    header: 'User',
    sections: ['- id', '+ save()'],
    color: '#ffffff',
    borderColor: '#1f2937',
    borderWidth: 1.5,
    x: 10,
    y: 20,
    width: 200,
    height: 132,
    ...data,
  };
  const added: Array<Record<string, unknown>> = [];
  const rects: Array<Record<string, unknown>> = [];
  const model = {
    toJSON: () => ({ ...state }),
    update: (patch: Record<string, unknown>) => Object.assign(state, patch),
    updateRect: (rect: Record<string, unknown>) => {
      rects.push(rect);
      Object.assign(state, rect);
    },
  };
  const engine = {
    getModelById: () => model,
    genInitialOrder: () => 'z0',
    add: (d: Record<string, unknown>) => added.push(d),
    transact: (fn: () => void) => fn(),
  };
  const vm = { partAt: () => ({ section: 0 }), setEditingPart: vi.fn() };
  const service = new CompartmentService(
    {
      viewport: {
        editable$: new BehaviorSubject(true),
        zoomIn: vi.fn(),
        zoomOut: vi.fn(),
      } as never,
      engine: engine as never,
      vmEngine: { getVmById: () => vm } as never,
      history: { stopCapturing: vi.fn() } as never,
    },
    { editing: null },
  );
  return { service, state, added, rects, model, engine, vm };
}

describe('CompartmentService（docs/04-widgets-and-diagrams/uml-class-and-er.md）', () => {
  it('createCompartment：class 默认 200×132 / 两栏；entity 默认 220×120 / 一栏', () => {
    const h = makeHarness();
    h.service.createCompartment({ x: 1, y: 2, width: 0, height: 0 });
    expect(h.added[0]).toMatchObject({
      type: 'COMPARTMENT',
      variant: 'class',
      header: 'Class',
      sections: ['', ''],
      width: 200,
      height: 132,
      x: 1,
      y: 2,
      zOrder: 'z0',
    });
    h.service.createCompartment({ x: 5, y: 6, width: 0, height: 0 }, {
      variant: 'entity',
    } as Partial<CompartmentData>);
    expect(h.added[1]).toMatchObject({
      variant: 'entity',
      header: 'Entity',
      sections: [''],
      width: 220,
      height: 120,
    });
    h.service.createCompartment({ x: 8, y: 9, width: 0, height: 0 }, {
      variant: 'class',
      stereotype: 'interface',
    } as Partial<CompartmentData>);
    expect(h.added[2]).toMatchObject({ variant: 'class', stereotype: 'interface' });
    h.service.createCompartment({ x: 10, y: 20, width: 50, height: 40 });
    expect(h.added[3]).toMatchObject({ width: 140, height: 72 });
  });

  it('applyStyle 只声明专用键：颜色/边框色返回 false 交还通用通道', () => {
    const h = makeHarness();
    expect(h.service.applyStyle('c1', { color: '#d1fae5' })).toBe(false);
    expect(h.service.applyStyle('c1', { borderColor: '#2563eb' })).toBe(false);
    expect(h.rects).toHaveLength(0);
    expect(h.state.color).toBe('#ffffff');
    expect(h.state.borderColor).toBe('#1f2937');
    expect(h.service.applyStyle('c1', { variant: 'class' })).toBe(true); // 同值仍 handled
  });

  it('variant class→entity 合并非空栏；entity→class 至少扩到两栏', () => {
    const h = makeHarness();
    expect(h.service.applyStyle('c1', { variant: 'entity' })).toBe(true);
    expect(h.state.variant).toBe('entity');
    expect(h.state.sections).toEqual(['- id\n+ save()']);
    expect(h.rects[0]).toEqual({ height: 76 }); // 头 32 + 两行 44

    h.state.variant = 'entity';
    h.state.sections = ['PK id uuid'];
    h.state.height = 72;
    h.service.applyStyle('c1', { variant: 'class' });
    expect(h.state.sections).toEqual(['PK id uuid', '']);
  });

  it('sectionCount：增栏补空；减栏合并到保留末栏，不丢文本', () => {
    const h = makeHarness();
    h.service.applyStyle('c1', { sectionCount: '3' });
    expect(h.state.sections).toEqual(['- id', '+ save()', '']);
    h.service.applyStyle('c1', { sectionCount: '1' });
    expect(h.state.sections).toEqual(['- id\n+ save()']);
  });

  it('stereotype：none/空清空；有值写入；无变化仍返回 handled', () => {
    const h = makeHarness({ stereotype: 'interface' });
    h.service.applyStyle('c1', { stereotype: 'none' });
    expect(h.state.stereotype).toBeUndefined();
    h.service.applyStyle('c1', { stereotype: 'enum' });
    expect(h.state.stereotype).toBe('enum');
    expect(h.service.applyStyle('c1', { stereotype: 'enum' })).toBe(true);
  });

  it('reflowHeight：autoHeight true 写入/回缩；false 跳过', () => {
    const h = makeHarness({ sections: ['- a\n- b'] });
    h.state.height = 300;
    h.service.reflowHeight('c1');
    expect(h.rects.at(-1)).toEqual({ height: 76 }); // 头 32 + 两行 44
    h.state.autoHeight = false;
    h.state.height = 300;
    h.service.reflowHeight('c1');
    expect(h.rects).toHaveLength(1);
  });

  it('只读 enterEditAt 早退；非 COMPARTMENT 早退', () => {
    const h = makeHarness();
    const ro = new CompartmentService(
      {
        viewport: { editable$: new BehaviorSubject(false) } as never,
        engine: h.engine as never,
        vmEngine: { getVmById: () => h.vm } as never,
        history: { stopCapturing: vi.fn() } as never,
      },
      { editing: null },
    );
    expect(ro.enterEditAt('c1', { x: 10, y: 10 })).toBe(false);
    h.state.type = 'SHAPE';
    expect(h.service.enterEditAt('c1', { x: 10, y: 10 })).toBe(false);
  });
});
