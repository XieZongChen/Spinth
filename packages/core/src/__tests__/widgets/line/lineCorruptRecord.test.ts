import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { DataProcessor } from '../../../base/dataProcessor';
import { DataEngineService } from '../../../platform/dataEngine/dataEngineService';
import { LineModel } from '../../../widgets/line/lineModel';
import { LineVm } from '../../../widgets/line/lineVm';
import { ShapeModel } from '../../../widgets/shape/shapeModel';

/**
 * 损坏 LINE 记录隔离回归（docs/02-data-and-storage/data-engine.md §3.1）：
 * schema 清洗删除非法字段后，缺少必需 points 的 LINE 不可渲染/命中/路由，必须拒绝建模
 * 并由 DataEngine 记入隔离区跳过；不做数据修补或兼容转换。同时锁住初始化修补事务
 * （REPAIR_ORIGIN）不得作为增量投影回灌 VM 状态、覆盖构造默认值。
 */

function lineFields(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'line-1',
    type: 'LINE',
    zOrder: 'a0',
    points: [
      [0, 0],
      [100, 50],
    ],
    color: '#4b5563',
    strokeWidth: 2,
    lineType: 'STRAIGHT',
    startArrow: 'none',
    endArrow: 'arrow',
    text: '',
    textRatio: 0.5,
    ...overrides,
  };
}

function makeLineSource(fields: Record<string, unknown> = lineFields()): {
  doc: Y.Doc;
  y: Y.Map<unknown>;
} {
  const doc = new Y.Doc();
  const y = new Y.Map<unknown>();
  doc.getArray<Y.Map<unknown>>('widgets').push([y]);
  doc.transact(() => {
    for (const [k, v] of Object.entries(fields)) y.set(k, v);
  });
  return { doc, y };
}

describe('损坏 LINE 记录：缺少合法 points 拒绝建模（隔离，不做兼容修补）', () => {
  it('非法或缺失 points 在 initializeY 抛错（由引擎隔离区跳过）', () => {
    const badValues: unknown[] = [
      'oops',
      null,
      [
        [0, 0],
        [Number.NaN, 10],
      ],
    ];
    for (const points of badValues) {
      const { doc, y } = makeLineSource(lineFields({ points }));
      const model = new LineModel(new DataProcessor(doc));
      expect(() => model.initializeY(y)).toThrow(/缺少合法 points/);
    }
    const fields = lineFields();
    delete fields.points;
    const { doc, y } = makeLineSource(fields);
    const model = new LineModel(new DataProcessor(doc));
    expect(() => model.initializeY(y)).toThrow(/缺少合法 points/);
  });

  it('合法 points 正常建模，不修改数据', () => {
    const { doc, y } = makeLineSource();
    const model = new LineModel(new DataProcessor(doc));
    model.initializeY(y);
    expect((model.toJSON() as unknown as { points: unknown[] }).points).toEqual([
      [0, 0],
      [100, 50],
    ]);
  });
});

function makeEngineWithDoc() {
  const engine = new DataEngineService({
    has: (t) => t === 'SHAPE' || t === 'LINE',
    createModel: (type, processor) =>
      type === 'LINE' ? new LineModel(processor) : new ShapeModel(processor),
  });
  const yDoc = new Y.Doc();
  const processor = new DataProcessor(yDoc);
  (engine as unknown as { processorRef: DataProcessor }).processorRef = processor;
  (engine as unknown as { _yDoc: Y.Doc })._yDoc = yDoc;
  (engine as unknown as { _yWidgets: Y.Array<unknown> })._yWidgets = yDoc.getArray('widgets');
  const handler = (
    engine as unknown as { handleWidgetsChange: (e: Y.YArrayEvent<unknown>) => void }
  ).handleWidgetsChange;
  yDoc.getArray('widgets').observe(handler);
  return { engine, yDoc };
}

describe('DataEngine：损坏 LINE 进入隔离区，不阻塞同批合法控件', () => {
  it('坏 LINE 跳过并计数，前后合法控件照常建模', () => {
    const { engine, yDoc } = makeEngineWithDoc();
    const created: string[] = [];
    engine.onModelCreated$.subscribe((m) => created.push(m.id));
    yDoc.transact(() => {
      const arr = yDoc.getArray('widgets');
      arr.push([
        new Y.Map([
          ['id', 'shape-ok'],
          ['type', 'SHAPE'],
          ['zOrder', 'a0'],
        ]),
      ]);
      arr.push([
        new Y.Map([
          ['id', 'line-bad'],
          ['type', 'LINE'],
          ['zOrder', 'a1'],
          ['points', 'oops'],
        ]),
      ]);
      arr.push([
        new Y.Map([
          ['id', 'line-ok'],
          ['type', 'LINE'],
          ['zOrder', 'a2'],
          [
            'points',
            [
              [0, 0],
              [10, 10],
            ],
          ],
        ]),
      ]);
    });
    expect(created).toEqual(['shape-ok', 'line-ok']);
    expect([...engine.quarantinedIds]).toEqual(['line-bad']);
    expect(engine.getModelById('line-bad')).toBeUndefined();
    expect(engine.modelCount).toBe(2);
  });
});

describe('REPAIR_ORIGIN：初始化修补不回灌 VM 增量化状态', () => {
  it('清洗删除的可选字段不覆盖构造默认值，VM 正常渲染/取包围盒', async () => {
    const src = makeLineSource(lineFields({ strokeWidth: 'oops' }));
    const update = Y.encodeStateAsUpdate(src.doc);
    const doc = new Y.Doc();
    const widgets = doc.getArray<Y.Map<unknown>>('widgets');
    let model: LineModel | null = null;
    let vm: LineVm | null = null;
    widgets.observe((event) => {
      for (const delta of event.delta) {
        if (!delta.insert) continue;
        const items = Array.isArray(delta.insert) ? delta.insert : [delta.insert];
        for (const item of items) {
          if (!(item instanceof Y.Map)) continue;
          model = new LineModel(new DataProcessor(doc));
          model.initializeY(item as Y.Map<unknown>);
          vm = new LineVm();
          vm.setModel(model);
        }
      }
    });

    expect(() => Y.applyUpdate(doc, update)).not.toThrow();
    await Promise.resolve();
    expect(() => vm!.flushUpdate()).not.toThrow();
    expect(() => vm!.getBounds()).not.toThrow();
    expect(vm!.getBounds()).toEqual({ x: 0, y: 0, width: 100, height: 50 });
    expect((model!.toJSON() as unknown as { strokeWidth?: unknown }).strokeWidth).toBeUndefined();
    const state = (vm as unknown as { state: { points: unknown; strokeWidth: unknown } }).state;
    expect(state.points).toEqual([
      [0, 0],
      [100, 50],
    ]);
    expect(state.strokeWidth).toBe(2);
  });
});
