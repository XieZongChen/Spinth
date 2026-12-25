import { describe, expect, it } from 'vitest';
import { DIAGRAM_LIBRARY_GROUPS } from '../components/library/diagramLibraryData';
import {
  RADIAL_RING_MAX_ITEMS,
  buildRadialCategories,
  isRadialActionActive,
  resolveInitialCategoryId,
} from '../components/radialMenu/radialMenuData';

describe('同心圆轮盘分环数据与单一数据源对齐', () => {
  it('固定 8 大类且每圈不超过上限 10 项（绝不出现第 4 圈）', () => {
    const categories = buildRadialCategories('mind');
    expect(categories).toHaveLength(8);
    expect(categories.map((c) => c.id)).toEqual([
      'general',
      'shape',
      'container',
      'tree',
      'symbol',
      'sequence',
      'uml',
      'bpmn',
    ]);
    for (const cat of categories) {
      expect(cat.ring2.length, `${cat.id}.ring2`).toBeGreaterThan(0);
      expect(cat.ring2.length, `${cat.id}.ring2`).toBeLessThanOrEqual(RADIAL_RING_MAX_ITEMS);
      expect(cat.ring3.length, `${cat.id}.ring3`).toBeLessThanOrEqual(RADIAL_RING_MAX_ITEMS);
    }
  });

  it('与图表库 7 组创建型图元 100% 同源无遗漏且过滤非创建动作项', () => {
    const categories = buildRadialCategories('mind');
    for (const group of DIAGRAM_LIBRARY_GROUPS) {
      const cat = categories.find((c) => c.id === group.id);
      expect(cat, group.id).toBeDefined();
      const expectedIds = group.items.filter((i) => !i.action).map((i) => i.id);
      const actualIds = [...cat!.ring2, ...cat!.ring3].map((i) => i.id);
      expect(new Set(actualIds), group.id).toEqual(new Set(expectedIds));
      expect(actualIds.length, group.id).toBe(expectedIds.length);
      expect(actualIds).not.toContain('bpmn:action:validate');
    }
  });

  it('<= 10 项的大类不产第 3 圈；> 10 项的大类自动溢出到第 3 圈', () => {
    const categories = buildRadialCategories('mind');
    const byId = Object.fromEntries(categories.map((c) => [c.id, c]));

    expect(byId['general']!.ring2).toHaveLength(9);
    expect(byId['general']!.ring3).toHaveLength(0);

    expect(byId['shape']!.ring2).toHaveLength(10);
    expect(byId['shape']!.ring3).toHaveLength(10);

    expect(byId['container']!.ring2).toHaveLength(3);
    expect(byId['container']!.ring3).toHaveLength(0);

    expect(byId['tree']!.ring2).toHaveLength(2);
    expect(byId['tree']!.ring3).toHaveLength(0);

    expect(byId['symbol']!.ring2).toHaveLength(8);
    expect(byId['symbol']!.ring3).toHaveLength(5);

    expect(byId['sequence']!.ring2).toHaveLength(10);
    expect(byId['sequence']!.ring3).toHaveLength(0);

    expect(byId['uml']!.ring2).toHaveLength(10);
    expect(byId['uml']!.ring3).toHaveLength(4);

    expect(byId['bpmn']!.ring2).toHaveLength(9);
    expect(byId['bpmn']!.ring3).toHaveLength(6);
  });

  it('树形图大类直点延续 treeKind 记忆', () => {
    const mindTree = buildRadialCategories('mind').find((c) => c.id === 'tree')!;
    expect(mindTree.defaultAction.mode).toBe('mind');
    const orgTree = buildRadialCategories('org').find((c) => c.id === 'tree')!;
    expect(orgTree.defaultAction.mode).toBe('org');
  });

  it('初始激活大类推导与现行工具高亮判定正确', () => {
    expect(resolveInitialCategoryId('shape', null)).toBe('shape');
    expect(resolveInitialCategoryId('frame', null)).toBe('container');
    expect(resolveInitialCategoryId('mind', null)).toBe('tree');
    expect(resolveInitialCategoryId('org', null)).toBe('tree');
    expect(resolveInitialCategoryId('symbol', null)).toBe('symbol');
    expect(resolveInitialCategoryId('sequence', null)).toBe('sequence');
    expect(resolveInitialCategoryId('uml', null)).toBe('uml');
    expect(resolveInitialCategoryId('bpmn', null)).toBe('bpmn');
    expect(resolveInitialCategoryId('cursor', null)).toBe('general');
    expect(resolveInitialCategoryId('cursor', 'bpmn')).toBe('bpmn');

    const shapeCat = buildRadialCategories().find((c) => c.id === 'shape')!;
    const diamond = shapeCat.ring2.find((i) => i.optionId === 'diamond')!;
    expect(isRadialActionActive(diamond, 'shape', { shape: { type: 'diamond' } })).toBe(true);
    expect(isRadialActionActive(diamond, 'shape', { shape: { type: 'rect' } })).toBe(false);
    expect(isRadialActionActive(diamond, 'cursor', { shape: { type: 'diamond' } })).toBe(false);
  });
});
