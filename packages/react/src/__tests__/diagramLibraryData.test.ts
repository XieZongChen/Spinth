import { describe, expect, it } from 'vitest';
import { DIAGRAM_LIBRARY_GROUPS, filterDiagramLibrary } from '../components/diagramLibraryData';

describe('图表库数据与搜索', () => {
  it('空查询返回全部 7 组', () => {
    expect(DIAGRAM_LIBRARY_GROUPS).toHaveLength(7);
    expect(filterDiagramLibrary('')).toHaveLength(7);
    expect(filterDiagramLibrary('   ')).toHaveLength(7);
  });

  it('中文与英文关键词命中对应图元', () => {
    const gateway = filterDiagramLibrary('网关');
    expect(gateway.map((g) => g.id)).toEqual(['bpmn']);
    expect(gateway[0]!.items.map((i) => i.label)).toEqual(['排他网关', '并行网关', '包容网关']);

    expect(filterDiagramLibrary('数据库').some((g) => g.id === 'shape')).toBe(true);
    expect(filterDiagramLibrary('数据库').some((g) => g.id === 'symbol')).toBe(true);
    expect(filterDiagramLibrary('泳道').some((g) => g.id === 'container')).toBe(true);
    expect(filterDiagramLibrary('生命线').some((g) => g.id === 'sequence')).toBe(true);
    expect(filterDiagramLibrary('1:N').some((g) => g.id === 'uml')).toBe(true);
    expect(filterDiagramLibrary('脑图').some((g) => g.id === 'tree')).toBe(true);
    expect(filterDiagramLibrary('bpmn').some((g) => g.id === 'bpmn')).toBe(true);
  });

  it('无匹配返回空数组', () => {
    expect(filterDiagramLibrary('不存在的图元')).toEqual([]);
  });
});
