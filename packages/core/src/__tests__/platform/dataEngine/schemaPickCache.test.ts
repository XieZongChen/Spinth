import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import * as Y from 'yjs';
import { pickSchemaCached, reorderParsedByKeys } from '../../../base/schemaPickCache';
import { DataEngineService } from '../../../platform/dataEngine/dataEngineService';
import { DataProcessor } from '../../../platform/dataEngine/dataProcessor';
import { ServiceRegistry, token, type Token } from '../../../platform/registry/serviceRegistry';
import { ShapeModel } from '../../../widgets/shape/shapeModel';
import type { IBaseModel, IWidgetData } from '../../../types';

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

describe('BaseModel.update 键序', () => {
  function makeModel() {
    const registry = new ServiceRegistry();
    const shapeToken = token<IBaseModel>('ShapeModel');
    const tokens = new Map<string, Token<IBaseModel>>([['SHAPE', shapeToken]]);
    const engine = new DataEngineService(registry, tokens);
    const yDoc = new Y.Doc();
    const processor = new DataProcessor(yDoc);
    (engine as unknown as { processorRef: DataProcessor }).processorRef = processor;
    (engine as unknown as { _yDoc: Y.Doc })._yDoc = yDoc;
    (engine as unknown as { _yWidgets: Y.Array<unknown> })._yWidgets = yDoc.getArray('widgets');
    const handler = (
      engine as unknown as { handleWidgetsChange: (e: Y.YArrayEvent<unknown>) => void }
    ).handleWidgetsChange;
    yDoc.getArray('widgets').observe(handler);
    registry.register(shapeToken, () => new ShapeModel(processor));
    engine.add({
      id: 's1',
      type: 'SHAPE',
      zOrder: 'a0',
      shapeType: 'rect',
      color: '#fff',
      borderStyle: 'solid',
      x: 1,
      y: 2,
      width: 10,
      height: 20,
    } as IWidgetData);
    return engine.getModelById('s1') as ShapeModel;
  }

  it('多键 patch 的新键按 patch 键序写入 Y.Map', () => {
    const model = makeModel();
    model.update({ fill: 'none', borderColor: '#123456' } as never);
    const keys = [...model.yData.keys()];
    expect(keys.indexOf('fill')).toBeGreaterThanOrEqual(0);
    expect(keys.indexOf('fill')).toBeLessThan(keys.indexOf('borderColor'));
    expect(model.yData.get('fill')).toBe('none');
    expect(model.yData.get('borderColor')).toBe('#123456');
  });

  it('反向 patch 顺序得到反向插入序', () => {
    const model = makeModel();
    model.update({ borderColor: '#123456', fill: 'none' } as never);
    const keys = [...model.yData.keys()];
    expect(keys.indexOf('borderColor')).toBeLessThan(keys.indexOf('fill'));
  });
});
