import { describe, expect, it } from 'vitest';
import type { IDataEngineService, IVmEngineService } from '../../../types';
import { collectMinimapItems } from '../../../platform/minimap/minimapItems';

const NEUTRAL = '#94a3b8';

function collect(items: Array<{ type: string; data: Record<string, unknown> }>) {
  const vmEngine = {
    getAllVms: () =>
      items.map((item, i) => ({
        id: `w${i}`,
        type: item.type,
        getBounds: () => ({ x: 0, y: 0, width: 10, height: 10 }),
      })),
  };
  const engine = {
    getModelById: (id: string) => ({
      toJSON: () => items[Number(id.slice(1))]!.data,
    }),
  };
  return collectMinimapItems(
    vmEngine as unknown as Pick<IVmEngineService, 'getAllVms'>,
    engine as unknown as Pick<IDataEngineService, 'getModelById'>,
  );
}

describe('collectMinimapItems 颜色优先级', () => {
  it('空心 SHAPE 一律中性色（即使有 color）', () => {
    expect(collect([{ type: 'SHAPE', data: { color: '#ff0000', fill: 'none' } }])[0]?.color).toBe(
      NEUTRAL,
    );
  });

  it('实心 SHAPE 使用主色', () => {
    expect(collect([{ type: 'SHAPE', data: { color: '#ff0000' } }])[0]?.color).toBe('#ff0000');
  });

  it('非 SHAPE 使用主色', () => {
    expect(collect([{ type: 'STICKY', data: { color: '#00ff00' } }])[0]?.color).toBe('#00ff00');
  });
});
