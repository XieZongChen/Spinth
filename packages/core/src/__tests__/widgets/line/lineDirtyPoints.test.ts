import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { DataProcessor } from '../../../base/dataProcessor';
import { LineModel } from '../../../widgets/line/lineModel';
import { LineVm } from '../../../widgets/line/lineVm';
import { normalizeLinePoints } from '../../../widgets/line/linePoints';
import { effectiveLinePts, effectivePath, toPoints } from '../../../widgets/line/route/linePath';

/**
 * 连线脏数据恢复回归（docs/03-render-and-interaction/connectors-and-routing.md）：
 * 旧/损坏文档里 LINE 的 points 可能缺失、被清洗删除或含非法元素。加载时 schema 清洗的
 * 修补事务会在 VM 建立后才送达，过去会把 points 投影成 undefined，导致 render 微任务与
 * 初始化期 getBounds 双双抛 `Cannot read properties of undefined (reading 'map')`，
 * 整块画板落入「画布初始化失败」。这里锁住模型自愈、VM 修补隔离与渲染/包围盒容错。
 */

const BASE_RECT = { x: 100, y: 100, width: 160, height: 80 };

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

function makeSource(fields: Record<string, unknown> = lineFields()): {
  doc: Y.Doc;
  y: Y.Map<unknown>;
} {
  const doc = new Y.Doc();
  const widgets = doc.getArray<Y.Map<unknown>>('widgets');
  const y = new Y.Map<unknown>();
  widgets.push([y]);
  doc.transact(() => {
    for (const [k, v] of Object.entries(fields)) y.set(k, v);
    const rect = new Y.Array();
    rect.push([
      { key: 'x', val: BASE_RECT.x },
      { key: 'y', val: BASE_RECT.y },
      { key: 'width', val: BASE_RECT.width },
      { key: 'height', val: BASE_RECT.height },
    ]);
    y.set('rect', rect);
  });
  return { doc, y };
}

function initModel(fields: Record<string, unknown> = lineFields()): {
  doc: Y.Doc;
  y: Y.Map<unknown>;
  model: LineModel;
} {
  const { doc, y } = makeSource(fields);
  const model = new LineModel(new DataProcessor(doc));
  model.initializeY(y);
  return { doc, y, model };
}

describe('LINE points 规整与初始化自愈（旧/脏数据恢复）', () => {
  it('normalizeLinePoints 只保留有限数值点对，非数组整体回空', () => {
    expect(normalizeLinePoints(undefined)).toEqual([]);
    expect(normalizeLinePoints('oops')).toEqual([]);
    expect(normalizeLinePoints({ x: 1, y: 2 })).toEqual([]);
    expect(
      normalizeLinePoints([
        [0, 0],
        [Number.NaN, 10],
        [10, Number.POSITIVE_INFINITY],
        [null, 0],
        'bad',
        [5, 6],
        [7],
      ]),
    ).toEqual([
      [0, 0],
      [5, 6],
    ]);
  });

  it('toPoints / effectiveLinePts / effectivePath 对缺失与非法 points 容错', () => {
    expect(toPoints(undefined)).toEqual([]);
    expect(toPoints('oops')).toEqual([]);
    expect(toPoints([[0, 0], [Number.NaN, 1], 'bad', [5, 6]])).toEqual([
      { x: 0, y: 0 },
      { x: 5, y: 6 },
    ]);
    expect(effectiveLinePts({ points: undefined, lineType: 'CURVE' })).toEqual([]);
    expect(effectiveLinePts({ points: 'oops', lineType: 'ELBOWED' })).toEqual([]);
    expect(effectivePath([], 'CURVE')).toEqual([]);
    expect(effectivePath([{ x: 2, y: 3 }], 'CURVE')).toEqual([{ x: 2, y: 3 }]);
  });

  it('initializeY 把缺失 points 自愈为合法空数组', () => {
    const fields = lineFields();
    delete fields.points;
    const { y, model } = initModel(fields);
    expect(y.get('points')).toEqual([]);
    expect((model.toJSON() as unknown as { points: unknown[] }).points).toEqual([]);
  });

  it('initializeY 清洗非法 points 后尽量保留仍有限的点对', () => {
    const { y, model } = initModel(
      lineFields({
        points: [[0, 0], [Number.NaN, 10], [10, 20], 'bad', [30, 40]],
      }),
    );
    expect(y.get('points')).toEqual([
      [0, 0],
      [10, 20],
      [30, 40],
    ]);
    expect((model.toJSON() as unknown as { points: unknown[] }).points).toEqual([
      [0, 0],
      [10, 20],
      [30, 40],
    ]);
  });

  it('initializeY 把字符串等非法 points 收敛为空数组，合法数组与旧 Y.Array 形态不变', () => {
    const broken = initModel(lineFields({ points: 'oops' }));
    expect(broken.y.get('points')).toEqual([]);

    const valid = initModel();
    expect(valid.y.get('points')).toEqual([
      [0, 0],
      [100, 50],
    ]);

    const { doc, y } = makeSource(lineFields());
    const legacyArr = new Y.Array<[number, number]>();
    legacyArr.push([
      [1, 2],
      [3, 4],
    ]);
    doc.transact(() => y.set('points', legacyArr));
    const model = new LineModel(new DataProcessor(doc));
    model.initializeY(y);
    expect(y.get('points')).toBeInstanceOf(Y.Array);
    expect((model.toJSON() as unknown as { points: unknown[] }).points).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });
});

describe('LINE 恢复链路：清洗修补不污染新 VM，渲染与包围盒不崩', () => {
  it('非法 points + 非法 strokeWidth 经 applyUpdate 恢复：VM 保持默认字段、不抛错', async () => {
    const src = makeSource(lineFields({ points: 'oops', strokeWidth: 'oops' }));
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
    await Promise.resolve(); // 让首次渲染微任务跑完（修补事务观察先于渲染送达）
    expect(() => vm!.flushUpdate()).not.toThrow();
    expect(() => vm!.getBounds()).not.toThrow();
    expect(vm!.getBounds()).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    const state = (vm as unknown as { state: { points: unknown; strokeWidth: unknown } }).state;
    expect(state.points).toEqual([]);
    // 被清洗删除的 strokeWidth 不得被修补事务投影成 undefined 覆盖构造默认值 2
    expect(state.strokeWidth).toBe(2);
    expect((model!.toJSON() as unknown as { points: unknown[] }).points).toEqual([]);
  });

  it('运行期删除 points：不抛错且包围盒归零，points 恢复后重新可绘', async () => {
    const { doc, y, model } = initModel();
    const vm = new LineVm();
    vm.setModel(model);
    vm.flushUpdate();
    expect(vm.getBounds().width).toBeGreaterThan(0);

    doc.transact(() => y.delete('points'));
    await Promise.resolve();
    expect(() => vm.flushUpdate()).not.toThrow();
    expect(() => vm.getBounds()).not.toThrow();
    expect(vm.getBounds()).toEqual({ x: 0, y: 0, width: 0, height: 0 });

    doc.transact(() =>
      y.set('points', [
        [5, 5],
        [25, 15],
      ]),
    );
    await Promise.resolve();
    vm.flushUpdate();
    expect(vm.getBounds()).toEqual({ x: 5, y: 5, width: 20, height: 10 });
  });

  it('直接向 render 注入缺失/非法 points 不抛异常', () => {
    const vm = new LineVm();
    expect(() =>
      vm.render({} as never, { points: undefined, lineType: 'CURVE' } as never),
    ).not.toThrow();
    expect(() =>
      vm.render({} as never, { points: 'oops', lineType: 'ELBOWED' } as never),
    ).not.toThrow();
    vm.dispose();
  });
});
