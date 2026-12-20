import { describe, expect, it } from 'vitest';
import {
  DIAGRAM_LIBRARY_GROUPS,
  filterDiagramLibrary,
  findActiveToolUsageHint,
  keywordMatches,
} from '../components/library/diagramLibraryData';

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

  it('短词按 token 前缀命中：er 不误中 server/router/folder/user', () => {
    expect(keywordMatches('net-server', 'er')).toBe(false);
    expect(keywordMatches('net-router', 'er')).toBe(false);
    expect(keywordMatches('doc-folder', 'er')).toBe(false);
    expect(keywordMatches('net-user', 'er')).toBe(false);
    expect(keywordMatches('UML 类图与 ER 图', 'er')).toBe(true);
    const ids = filterDiagramLibrary('er').flatMap((g) => g.items.map((i) => i.id));
    expect(ids.some((id) => id.startsWith('uml:'))).toBe(true);
    for (const id of ['net-server', 'net-router', 'doc-folder', 'net-user']) {
      expect(ids, id).not.toContain(`symbol:kind:${id}`);
    }
    expect(filterDiagramLibrary('db').some((g) => g.id === 'symbol')).toBe(true);
    expect(filterDiagramLibrary('uml').map((g) => g.id)).toEqual(['sequence', 'uml']);
  });

  it('4 个组合片段显示中文 label 且保留英文 text/keyword', () => {
    const seq = DIAGRAM_LIBRARY_GROUPS.find((g) => g.id === 'sequence')!;
    const fragments = seq.items.filter((i) => i.optionId?.startsWith('fragment-'));
    expect(fragments.map((i) => i.label)).toEqual(['分支片段', '可选片段', '循环片段', '并行片段']);
    for (const item of fragments) {
      expect(item.label).not.toBe(item.text);
      expect(item.text).toMatch(/^[a-z]+$/);
      expect(item.keywords).toContain(item.text!.toLowerCase());
      expect(item.keywords).toContain('组合片段');
    }
  });

  it('受限图元 usageHint 单源：激活条/消息/UML/ER/BPMN 返回，普通图元返回 null', () => {
    const active = (mode: 'sequence' | 'uml' | 'bpmn', kind: string) =>
      findActiveToolUsageHint(mode, { [mode]: { kind } });
    expect(active('sequence', 'activation')).toEqual({
      label: '激活条',
      hint: '在生命线虚线轴上点击或下拉放置激活条',
    });
    for (const kind of ['message-sync', 'message-async', 'message-return']) {
      expect(active('sequence', kind)?.hint).toBe(
        '从一条生命线虚线轴按住拖至另一条（或同一条）虚线轴',
      );
    }
    expect(active('sequence', 'divider')?.hint).toBe('在画布或组合片段上按住拖拽拉出水平分隔线');
    for (const kind of ['inherit', 'implement', 'associate', 'aggregate', 'compose', 'depend']) {
      expect(active('uml', kind)?.hint).toBe('在两个节点之间按住拖拽连线');
    }
    for (const kind of ['er-1-1', 'er-1-n', 'er-01-n', 'er-n-m']) {
      expect(active('uml', kind)?.hint).toBe('在两个实体表之间按住拖拽连线');
    }
    for (const kind of ['seq-flow', 'msg-flow', 'assoc-flow']) {
      expect(active('bpmn', kind)?.hint).toBe('在两个流程节点之间按住拖拽连线');
    }
    expect(findActiveToolUsageHint('shape', { shape: { type: 'rect' } })).toBeNull();
    expect(active('sequence', 'lifeline')).toBeNull();
    expect(findActiveToolUsageHint('sequence', {})).toBeNull();
    expect(DIAGRAM_LIBRARY_GROUPS.flatMap((g) => g.items).filter((i) => i.usageHint)).toHaveLength(
      18,
    );
  });
});
