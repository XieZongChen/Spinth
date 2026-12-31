import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { TreeNodeEditor } from '../../../widgets/tree/edit/treeNodeEditor';
import {
  mindPresentation,
  type ITreeNodePresentation,
} from '../../../widgets/tree/kinds/mind/style';
import { orgPresentation } from '../../../widgets/tree/kinds/org/style';
import type { IEditSessionDescriptor, IEditingService } from '../../../types';

/** 树节点编辑态样式单源（docs/04-widgets-and-diagrams/tree-diagrams.md）：
 *  编辑器不得硬编码 MIND_* 色板——ORG_CHART 根卡必须是白底深字。 */

function makeHarness(presentation: ITreeNodePresentation) {
  const node = {
    id: 'root',
    children: [] as unknown[],
    toJSON: () => ({ text: '根' }),
    setText: vi.fn(),
  };
  const model = { id: 'mm-1', hasRoot: () => true, root: node };
  const nodeVm = { depth: 0, presentation, setTextEditing: vi.fn() };
  const vm = {
    root: { x: 0, y: 0 },
    getNodeRect: () => ({ x: 10, y: 20, width: 100, height: 40 }),
    getNodeVm: () => nodeVm,
  };
  const descriptors: IEditSessionDescriptor[] = [];
  const editing = {
    begin: (d: IEditSessionDescriptor) => {
      descriptors.push(d);
      d.onEnter?.();
    },
    exitActive: vi.fn(),
    editingWidgetId: null,
    activeKernel: null,
    richAttachPending: false,
    session$: new Subject<void>(),
  } as unknown as IEditingService;
  const host = {
    addChildFocused: () => null,
    restoreFocusAfterEdit: vi.fn(),
    focusEditedNode: vi.fn(),
  };
  const editor = new TreeNodeEditor(
    {
      viewport: {} as never,
      engine: { getModelById: () => model } as never,
      vmEngine: { getVmById: () => vm } as never,
      history: { stopCapturing: vi.fn() } as never,
    },
    { host, editing },
  );
  return { editor, descriptors, nodeVm, host };
}

function expectStyle(p: ITreeNodePresentation, style: Record<string, unknown>): void {
  expect(style).toMatchObject({
    fontSize: p.title.fontSize,
    lineHeightPx: p.title.fontSize,
    color: p.title.fill,
    background: p.fill,
    fontWeight: p.title.fontWeight,
    borderRadius: p.radius,
    borderColor: p.stroke.color,
    borderWidth: p.stroke.width,
    paddingX: p.padding.x,
    paddingY: p.padding.y,
  });
}

describe('TreeNodeEditor 消费 kind.style.presentation', () => {
  it('MIND_MAP 根：靛蓝底白字 + 同源圆角/描边/内边距', () => {
    const p = mindPresentation({ text: '根' }, 0);
    const h = makeHarness(p);
    h.editor.enterNodeEdit('mm-1', 'root');
    expectStyle(p, h.descriptors[0]!.style as unknown as Record<string, unknown>);
    expect(h.descriptors[0]!.style).toMatchObject({ background: '#4f46e5', color: '#ffffff' });
    expect(h.nodeVm.setTextEditing).toHaveBeenCalledWith(true);
  });

  it('ORG_CHART 根：白卡深字（不再是硬编码紫色脑图气泡）', () => {
    const p = orgPresentation({ text: '根' }, 0);
    const h = makeHarness(p);
    h.editor.enterNodeEdit('mm-1', 'root');
    expectStyle(p, h.descriptors[0]!.style as unknown as Record<string, unknown>);
    expect(h.descriptors[0]!.style).toMatchObject({
      background: '#ffffff',
      color: '#1f2937',
      fontWeight: '600',
      borderRadius: 6,
      borderWidth: 2,
    });
    const d = h.descriptors[0]!;
    d.onExit?.(true, { discarded: false });
    expect(h.nodeVm.setTextEditing).toHaveBeenCalledWith(false);
  });
});
