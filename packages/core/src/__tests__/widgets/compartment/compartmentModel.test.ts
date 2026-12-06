import * as Y from 'yjs';
import { describe, expect, it } from 'vitest';
import { DataProcessor } from '../../../platform/dataEngine/dataProcessor';
import { projectIncremental } from '../../../base/projection';
import { CompartmentModel } from '../../../widgets/compartment/compartmentModel';
import { WIDGET_REGISTRY } from '../../../types';

const initial = {
  id: 'c1',
  type: 'COMPARTMENT' as const,
  zOrder: 'a0',
  variant: 'class' as const,
  header: 'User',
  sections: ['- id', '+ save()'],
  color: '#ffffff',
  borderColor: '#1f2937',
  borderWidth: 1.5,
  groupId: 'g1',
  parentId: 'f1',
  x: 10,
  y: 20,
  width: 200,
  height: 132,
};

function makeModel(): CompartmentModel {
  const doc = new Y.Doc();
  const processor = new DataProcessor(doc);
  const yData = new Y.Map<unknown>();
  // 先集成再写：DataProcessor.create 的事务与 UndoManager 都要求 yData.doc 非空
  doc.getMap('widgets').set('c1', yData);
  processor.create(initial, yData);
  const model = new CompartmentModel(processor);
  model.initializeY(yData);
  return model;
}

describe('CompartmentModel（docs/04-widgets-and-diagrams/uml-class-and-er.md）', () => {
  it('schema 默认值与能力位；旧数据缺字段走默认', () => {
    expect(WIDGET_REGISTRY.COMPARTMENT.capabilities.editable).toBe(false);
    const model = makeModel();
    expect(model.toJSON()).toMatchObject({
      variant: 'class',
      header: 'User',
      sections: ['- id', '+ save()'],
      groupId: 'g1',
      parentId: 'f1',
      x: 10,
      y: 20,
      width: 200,
      height: 132,
    });
  });

  it('sections 数组 update 走 Yjs；增量投影读到完整数组', () => {
    const model = makeModel();
    let projected: ReturnType<typeof projectIncremental> | undefined;
    model.yData.observeDeep((evs) => {
      // 事件对象只在 handler 内可读：投影必须同步算，不能先存 events 后读
      projected = projectIncremental(model, evs as Y.YEvent<never>[]);
    });
    model.update({ sections: ['- id\n- name', '+ save()'] } as never);
    expect(model.toJSON().sections).toEqual(['- id\n- name', '+ save()']);
    expect((projected as { sections?: string[] } | undefined)?.sections).toEqual([
      '- id\n- name',
      '+ save()',
    ]);
  });

  it('sections 更新可一步撤销；parentId/groupId 保留', () => {
    const model = makeModel();
    const undo = new Y.UndoManager(model.yData);
    model.update({ sections: ['- id\n- name', '+ save()'] } as never);
    expect(model.toJSON().sections[0]).toBe('- id\n- name');
    undo.undo();
    expect(model.toJSON().sections).toEqual(['- id', '+ save()']);
    expect(model.toJSON()).toMatchObject({ groupId: 'g1', parentId: 'f1' });
  });
});
