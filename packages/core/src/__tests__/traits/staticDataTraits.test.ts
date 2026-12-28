import { describe, expect, it } from 'vitest';
import { WIDGET_REGISTRY } from '../../types';
import { assetFieldsOf, forEachAssetFieldInMap } from '../../traits/assetHolderTrait';
import { cloneRankOf, remapWidgetRefs } from '../../traits/cloneableTrait';
import {
  canAutoAdoptByLanding,
  canBeFrameChild,
  canReconcileContainment,
  isContainerType,
} from '../../traits/containableTrait';

/**
 * 静态/数据横向特征 Trait 13 类矩阵与未知类型安全兜底：
 * 覆盖 containableTrait / cloneableTrait / assetHolderTrait。
 */
describe('静态与数据特征 Trait 13 类矩阵', () => {
  const ALL_TYPES = Object.keys(WIDGET_REGISTRY);

  it('containableTrait：容器、子元素、落点重判与自动归属三层语义精确匹配', () => {
    expect(ALL_TYPES.filter((t) => isContainerType(t))).toEqual(['FRAME']);
    expect(ALL_TYPES.filter((t) => canBeFrameChild({ type: t })).sort()).toEqual([
      'COMPARTMENT',
      'IMAGE',
      'LINE',
      'PEN',
      'SHAPE',
      'STICKY',
      'SYMBOL',
      'TEXT',
    ]);
    // 锚定连线运行时排除，自由连线放行
    expect(canBeFrameChild({ type: 'LINE', startNodeId: 's1', endNodeId: null })).toBe(false);
    expect(canBeFrameChild({ type: 'LINE', startNodeId: null, endNodeId: 's2' })).toBe(false);
    expect(canBeFrameChild({ type: 'LINE', startNodeId: null, endNodeId: null })).toBe(true);

    expect(ALL_TYPES.filter((t) => canReconcileContainment(t)).sort()).toEqual([
      'COMPARTMENT',
      'IMAGE',
      'PEN',
      'SHAPE',
      'STICKY',
      'SYMBOL',
      'TEXT',
    ]);
    expect(ALL_TYPES.filter((t) => canAutoAdoptByLanding(t)).sort()).toEqual([
      'COMPARTMENT',
      'IMAGE',
      'SHAPE',
      'STICKY',
      'SYMBOL',
      'TEXT',
    ]);

    // 未知类型与原型链键安全兜底
    for (const bad of ['UNKNOWN', 'toString', '__proto__']) {
      expect(isContainerType(bad)).toBe(false);
      expect(canBeFrameChild({ type: bad })).toBe(false);
      expect(canReconcileContainment(bad)).toBe(false);
      expect(canAutoAdoptByLanding(bad)).toBe(false);
    }
  });

  it('cloneableTrait：三档建序与批内/批外引用重映射（null vs omit）', () => {
    expect(cloneRankOf('FRAME')).toBe(0);
    expect(cloneRankOf('LIFELINE')).toBe(1);
    for (const t of ALL_TYPES) {
      if (t !== 'FRAME' && t !== 'LIFELINE') expect(cloneRankOf(t)).toBe(2);
    }
    expect(cloneRankOf('UNKNOWN')).toBe(2);
    expect(cloneRankOf('toString')).toBe(2);

    const idMap = new Map([
      ['s1', 's1-new'],
      ['ll1', 'll1-new'],
    ]);

    const movedLine: Record<string, unknown> = { startNodeId: 's1', endNodeId: 'outside' };
    remapWidgetRefs(movedLine, { startNodeId: 's1', endNodeId: 'outside' }, 'LINE', idMap);
    expect(movedLine.startNodeId).toBe('s1-new');
    expect(movedLine.endNodeId).toBeNull();

    const movedBarBound: Record<string, unknown> = { lifelineId: 'll1' };
    remapWidgetRefs(movedBarBound, { lifelineId: 'll1' }, 'ACTIVATION', idMap);
    expect(movedBarBound.lifelineId).toBe('ll1-new');

    const movedBarDetached: Record<string, unknown> = { lifelineId: 'outside-ll' };
    remapWidgetRefs(movedBarDetached, { lifelineId: 'outside-ll' }, 'ACTIVATION', idMap);
    expect('lifelineId' in movedBarDetached).toBe(false);
  });

  it('assetHolderTrait：仅 IMAGE 持有 src 资产字段，未知类型与原型链键返回空', () => {
    for (const t of ALL_TYPES) {
      expect(assetFieldsOf(t)).toEqual(t === 'IMAGE' ? ['src'] : []);
    }
    expect(assetFieldsOf('UNKNOWN')).toEqual([]);
    expect(assetFieldsOf('toString')).toEqual([]);

    const visited: Array<[string, string]> = [];
    forEachAssetFieldInMap(
      new Map<string, unknown>([
        ['type', 'IMAGE'],
        ['src', 'spinth-asset:abc'],
      ]),
      (f, v) => visited.push([f, v]),
    );
    forEachAssetFieldInMap(
      new Map<string, unknown>([
        ['type', 'SHAPE'],
        ['src', 'ignored'],
      ]),
      (f, v) => visited.push([f, v]),
    );
    expect(visited).toEqual([['src', 'spinth-asset:abc']]);
  });
});
