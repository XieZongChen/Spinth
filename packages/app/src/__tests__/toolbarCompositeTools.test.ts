import { describe, expect, it, vi } from 'vitest';
import { buildCompositeTools } from '../components/toolbar/toolbarCompositeTools';

describe('toolbarCompositeTools（docs/04-widgets-and-diagrams/uml-class-and-er.md）', () => {
  it('UML 入口标题/图标与三组菜单；kind 记忆写入聚合通道', () => {
    const setCursorMode = vi.fn();
    const setDefaultToolOption = vi.fn();
    const tools = buildCompositeTools({
      toolOptions: { uml: { kind: 'entity' }, sequence: { kind: 'lifeline' } },
      treeKind: 'mind',
      setCursorMode,
      setDefaultToolOption,
    });
    expect(tools.umlDef).toMatchObject({
      id: 'uml',
      mode: 'uml',
      icon: 'uml',
      title: '类图 / ER (U)',
      tone: 'shape',
    });
    const groups = tools.umlDef.buildSubMenuGroups!();
    expect(groups).toHaveLength(3);
    expect(groups.map((g) => g.options.length)).toEqual([4, 6, 4]);
    expect(groups[0]!.current).toBe('entity');
    expect(groups[2]!.options.map((o) => o.id)).toEqual(['er-1-1', 'er-1-n', 'er-01-n', 'er-n-m']);
    groups[1]!.onPick('inherit');
    expect(setDefaultToolOption).toHaveBeenCalledWith('uml', 'kind', 'inherit');
  });

  it('树形图标题随 kind，activate 走 setCursorMode；容器无子菜单', () => {
    const setCursorMode = vi.fn();
    const tools = buildCompositeTools({
      toolOptions: {},
      treeKind: 'org',
      setCursorMode,
      setDefaultToolOption: vi.fn(),
    });
    expect(tools.treeDef.title).toBe('树形图 · 组织架构 (O)');
    tools.treeDef.activate!();
    expect(setCursorMode).toHaveBeenCalledWith('org');
    expect(tools.frameDef.subMenuGroups).toBeUndefined();
    expect(tools.sequenceDef.buildSubMenuGroups!()).toHaveLength(3);
  });
});
