// @vitest-environment jsdom
import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SelectorDblClick } from '../../../platform/selector/selectorDblClick';
import type { ISelectorService, IViewportService, IVmEngineService } from '../../../types';
import type { RectEditorService } from '../../../platform/rectEditor/rectEditorService';
import type { EditingService } from '../../../platform/textEngine/editingService';
import type { TextService } from '../../../widgets/text/textService';

function harness(vmType = 'SHAPE') {
  const canvas = document.createElement('canvas');
  document.body.appendChild(canvas);
  const viewport = {
    editable$: new BehaviorSubject(true),
    cursorMode$: new BehaviorSubject('cursor'),
    clientToWorld: (x: number, y: number) => ({ x, y }),
  } as unknown as IViewportService;
  const vmEngine = {
    getVmByPoint: () => [{ id: 'w1', type: vmType }],
  } as unknown as IVmEngineService;
  const setSelected = vi.fn();
  const selector = {
    isDragging: false,
    setSelected,
  } as unknown as ISelectorService;
  const textService = { enterEdit: vi.fn() } as unknown as TextService;
  const editingService = { editingWidgetId: null } as unknown as EditingService;
  const rectEditor = { isResizing: false } as unknown as RectEditorService;
  const dbl = new SelectorDblClick(
    viewport,
    vmEngine,
    selector,
    rectEditor,
    editingService,
    textService,
  );
  const fire = (target: EventTarget = canvas): void => {
    if (target instanceof Node && !target.isConnected) document.body.appendChild(target);
    target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 10, clientY: 20 }));
  };
  return { canvas, viewport, selector, textService, editingService, rectEditor, dbl, fire };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('SelectorDblClick', () => {
  it('画布双击 SHAPE/STICKY/TEXT：单选并进编辑', () => {
    for (const type of ['SHAPE', 'STICKY', 'TEXT']) {
      const h = harness(type);
      h.fire();
      expect(h.selector.setSelected).toHaveBeenCalledWith(['w1']);
      expect(h.textService.enterEdit).toHaveBeenCalledWith('w1');
      h.dbl.dispose();
    }
  });

  it('DOM 按钮 / 只读 / 非 cursor / 拖拽 / 编辑中：忽略', () => {
    const cases: Array<[string, (h: ReturnType<typeof harness>) => void]> = [
      ['只读', (h) => h.viewport.editable$.next(false)],
      ['非 cursor', (h) => h.viewport.cursorMode$.next('shape')],
      ['拖拽中', (h) => ((h.selector as unknown as { isDragging: boolean }).isDragging = true)],
      ['缩放中', (h) => ((h.rectEditor as unknown as { isResizing: boolean }).isResizing = true)],
      [
        '编辑中',
        (h) =>
          ((h.editingService as unknown as { editingWidgetId: string | null }).editingWidgetId =
            'w1'),
      ],
    ];
    for (const [name, mutate] of cases) {
      const h = harness();
      mutate(h);
      h.fire();
      expect(h.textService.enterEdit, name).not.toHaveBeenCalled();
      h.dbl.dispose();
    }
  });

  it('DOM 按钮双击忽略', () => {
    const h = harness();
    const button = document.createElement('button');
    document.body.appendChild(button);
    h.fire(button);
    expect(h.textService.enterEdit).not.toHaveBeenCalled();
    h.dbl.dispose();
  });

  it('单击已选中不触发编辑；LINE/IMAGE 双击放行', () => {
    const h = harness();
    h.canvas.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(h.textService.enterEdit).not.toHaveBeenCalled();
    h.fire();
    expect(h.textService.enterEdit).toHaveBeenCalledTimes(1);
    h.dbl.dispose();

    for (const type of ['LINE', 'IMAGE']) {
      const other = harness(type);
      other.fire();
      expect(other.textService.enterEdit).not.toHaveBeenCalled();
      other.dbl.dispose();
    }
  });
});
