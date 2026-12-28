import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { stubPixiCanvasDocument } from '../helpers/pixiNodeEnv';

stubPixiCanvasDocument();

import { DataProcessor } from '../../base/dataProcessor';
import {
  WIDGET_RUNTIME,
  createDeferredSequenceLookup,
  createModelFactory,
  createVmFactory,
} from '../../board/assembly/widgetRuntime';
import type { IRect } from '../../common/geometry';
import { WIDGET_REGISTRY, type IImageTexturePort } from '../../types';
import type { ImageVm } from '../../widgets/image/imageVm';

/**
 * 类型化控件工厂契约（docs/01-architecture/overview.md）：
 * 覆盖 13 类 Model/Vm 工厂构建、IMAGE 构造期纹理端口直注、以及显式晚绑定时序查询门面。
 */
describe('widgetRuntime 类型化控件工厂', () => {
  const ALL_TYPES = Object.keys(WIDGET_REGISTRY);

  it('createModelFactory() 可为全部 13 类控件建模，未知类型 has=false 且 createModel 抛错', () => {
    const factory = createModelFactory();
    const yDoc = new Y.Doc();
    const processor = new DataProcessor(yDoc);

    for (const type of ALL_TYPES) {
      expect(factory.has(type), `has(${type})`).toBe(true);
      const model = factory.createModel(type, processor);
      expect(model).toBeDefined();
    }

    expect(factory.has('UNKNOWN_TYPE')).toBe(false);
    expect(factory.has('toString')).toBe(false);
    expect(() => factory.createModel('UNKNOWN_TYPE', processor)).toThrow();
    expect(() => factory.createModel('toString', processor)).toThrow();
    yDoc.destroy();
  });

  it('createVmFactory(ctx) 可为全部 13 类控件建 VM，IMAGE 构造期即完成纹理端口接线', () => {
    const acquire = vi.fn(async () => ({ kind: 'missing' as const }));
    const imageTextures: IImageTexturePort = { acquire };
    const sequence = createDeferredSequenceLookup();
    const factory = createVmFactory({
      textRender: null,
      imageTextures,
      vpScale: () => 1,
      sequence,
    });

    for (const type of ALL_TYPES) {
      expect(factory.has(type), `has(${type})`).toBe(true);
      const vm = factory.createVm(type);
      expect(vm.type).toBe(type);
      if (type === 'IMAGE') {
        const imgVm = vm as ImageVm;
        const rect = {
          id: 'img-1',
          type: 'IMAGE' as const,
          zOrder: 'a0',
          src: 'spinth-asset:abc',
          x: 0,
          y: 0,
          width: 120,
          height: 80,
        };
        imgVm.render(rect, rect);
        expect(acquire).toHaveBeenCalledTimes(1);
        expect(acquire).toHaveBeenCalledWith('spinth-asset:abc');
      }
      vm.dispose();
    }

    expect(factory.has('UNKNOWN_TYPE')).toBe(false);
    expect(factory.has('toString')).toBe(false);
    expect(() => factory.createVm('UNKNOWN_TYPE')).toThrow();
    expect(() => factory.createVm('toString')).toThrow();
  });

  it('createDeferredSequenceLookup() 绑定前返回空轴/空数组，bind 后实时转发目标查询', () => {
    const lookup = createDeferredSequenceLookup();
    expect(lookup.axisOf('l1')).toBeNull();
    expect(lookup.barsOf('l1')).toEqual([]);

    const axis = { x: 100, top: 40, bottom: 300 };
    const bars: IRect[] = [{ x: 94, y: 80, width: 12, height: 60 }];
    lookup.bind({
      axisOf: (id) => (id === 'l1' ? axis : null),
      barsOf: (id) => (id === 'l1' ? bars : []),
    });

    expect(lookup.axisOf('l1')).toEqual(axis);
    expect(lookup.axisOf('other')).toBeNull();
    expect(lookup.barsOf('l1')).toEqual(bars);
    expect(lookup.barsOf('other')).toEqual([]);
  });

  it('WIDGET_RUNTIME 全部 13 项均具备 buildActionBar 函数', () => {
    expect(Object.keys(WIDGET_RUNTIME).sort()).toEqual([...ALL_TYPES].sort());
    for (const [type, entry] of Object.entries(WIDGET_RUNTIME)) {
      expect(typeof entry.buildActionBar, `buildActionBar(${type})`).toBe('function');
    }
  });
});
