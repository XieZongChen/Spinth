import { Disposable } from '../../base/disposable';
import type { ISelectorService, IViewportService, IVmEngineService } from '../../types';
import type { RectEditorService } from '../rectEditor/rectEditorService';
import type { EditingService } from '../textEngine/editingService';
import type { TextService } from '../../widgets/text/textService';

const EDITABLE_BY_DBLCLICK = new Set(['TEXT', 'STICKY', 'SHAPE']);

/**
 * SHAPE / STICKY / TEXT 双击进编辑（docs/03-render-and-interaction/text-and-editing.md）。
 * 与 LineService/ImageService 的原生 dblclick 协作者同款：window capture、只认 canvas、
 * 命中栈顶；其他类型直接放行给各自监听。独立文件避免 selectorService 越过 400 行。
 */
export class SelectorDblClick extends Disposable {
  constructor(
    private readonly viewport: IViewportService,
    private readonly vmEngine: IVmEngineService,
    private readonly selector: ISelectorService,
    private readonly rectEditor: RectEditorService,
    private readonly editingService: EditingService,
    private readonly textService: TextService,
  ) {
    super();
    if (typeof window === 'undefined') return;
    window.addEventListener('dblclick', this.onDblClick, true);
    this.addDisposable(() => window.removeEventListener('dblclick', this.onDblClick, true));
  }

  private readonly onDblClick = (e: MouseEvent): void => {
    if (!(e.target instanceof HTMLCanvasElement)) return;
    if (!this.viewport.editable$.value || this.viewport.cursorMode$.value !== 'cursor') return;
    if (this.selector.isDragging || this.rectEditor.isResizing) return;
    if (this.editingService.editingWidgetId) return;
    const world = this.viewport.clientToWorld(e.clientX, e.clientY);
    const vm = this.vmEngine.getVmByPoint(world)[0];
    if (!vm || !EDITABLE_BY_DBLCLICK.has(vm.type)) return;
    this.selector.setSelected([vm.id]);
    this.textService.enterEdit(vm.id);
  };
}
