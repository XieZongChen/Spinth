import type { Observable } from 'rxjs';
import { Disposable, type IDisposable } from '../../base/disposable';
import type { IPoint } from '../../common/geometry';
import type {
  EditHandler,
  EditTrigger,
  IDataEngineService,
  IEditRouterRegistrar,
  IEditingService,
  ISelectorService,
  IViewportService,
  IVmEngineService,
} from '../../types';
import type { RectEditorService } from '../rectEditor/rectEditorService';
import { isWidgetLocked, LOCKED_HINT_CODE } from '../selector/lockOps';

/** EditRouterService 构造核心依赖 */
export interface IEditRouterCore {
  readonly viewport: IViewportService;
  readonly engine: IDataEngineService;
  readonly vmEngine: IVmEngineService;
  readonly selector: ISelectorService;
}

/** EditRouterService 构造协作者依赖 */
export interface IEditRouterDeps {
  readonly rectEditor: Pick<RectEditorService, 'isResizing'>;
  readonly editingService: Pick<IEditingService, 'editingWidgetId'>;
}

/**
 * 统一编辑入口路由（docs/03-render-and-interaction/text-and-editing.md）：
 * 收口画布双击（window capture）、选中态再单击激活（selector.activated$）与键盘 Enter
 * 三条编辑入口；由各纵向控件服务自行注册自身类型，平台层不持有任何控件类型分支。
 */
export class EditRouterService extends Disposable implements IEditRouterRegistrar {
  private readonly handlers = new Map<string, Partial<Record<EditTrigger, EditHandler>>>();
  private readonly hintSubject = this.ownSubject<string>();
  /** 锁定拦截轻提示流（组合根订阅并转发至工具提示通道） */
  readonly hint$: Observable<string> = this.hintSubject;

  private readonly viewport: IViewportService;
  private readonly engine: IDataEngineService;
  private readonly vmEngine: IVmEngineService;
  private readonly selector: ISelectorService;
  private readonly rectEditor: Pick<RectEditorService, 'isResizing'>;
  private readonly editingService: Pick<IEditingService, 'editingWidgetId'>;

  constructor(core: IEditRouterCore, deps: IEditRouterDeps) {
    super();
    this.viewport = core.viewport;
    this.engine = core.engine;
    this.vmEngine = core.vmEngine;
    this.selector = core.selector;
    this.rectEditor = deps.rectEditor;
    this.editingService = deps.editingService;
    this.addDisposable(
      this.selector.activated$.subscribe(({ id, world }) => {
        this.activate(id, world);
      }),
    );
    if (typeof window !== 'undefined') {
      window.addEventListener('dblclick', this.onDblClick, true);
      this.addDisposable(() => window.removeEventListener('dblclick', this.onDblClick, true));
    }
  }

  /** 注册某控件类型在指定触发源上的编辑处理器，返回可释放句柄 */
  register(type: string, triggers: readonly EditTrigger[], handler: EditHandler): IDisposable {
    let entry = this.handlers.get(type);
    if (!entry) {
      entry = {};
      this.handlers.set(type, entry);
    }
    for (const trigger of triggers) {
      entry[trigger] = handler;
    }
    return {
      dispose: () => {
        const cur = this.handlers.get(type);
        if (!cur) return;
        for (const trigger of triggers) {
          if (cur[trigger] === handler) delete cur[trigger];
        }
        if (Object.keys(cur).length === 0) this.handlers.delete(type);
      },
    };
  }

  /** 查询指定类型是否已注册某触发源 */
  has(type: string, trigger: EditTrigger): boolean {
    return Boolean(this.handlers.get(type)?.[trigger]);
  }

  /** 选中态单击激活分派：锁定件统一发 LOCKED_HINT_CODE 阻断，未锁定仅分派已注册 activate 的类型 */
  activate(id: string, world?: IPoint): boolean {
    if (isWidgetLocked(this.engine, id)) {
      this.hintSubject.next(LOCKED_HINT_CODE);
      return false;
    }
    const vm = this.vmEngine.getVmById(id);
    if (!vm) return false;
    const handler = this.handlers.get(vm.type)?.activate;
    if (!handler) return false;
    handler(id, world);
    return true;
  }

  /** 键盘 Enter 进入编辑：仅 cursor 模式、非编辑中、单选且已注册 enter 处理器时消费 */
  enterSelected(): boolean {
    if (this.viewport.cursorMode$.value !== 'cursor') return false;
    if (this.editingService.editingWidgetId) return false;
    const ids = this.selector.selected$.value;
    if (ids.length !== 1) return false;
    const id = ids[0]!;
    const vm = this.vmEngine.getVmById(id);
    if (!vm) return false;
    const handler = this.handlers.get(vm.type)?.enter;
    if (!handler) return false;
    if (isWidgetLocked(this.engine, id)) {
      this.hintSubject.next(LOCKED_HINT_CODE);
      return true;
    }
    handler(id);
    return true;
  }

  private readonly onDblClick = (e: MouseEvent): void => {
    if (!(e.target instanceof HTMLCanvasElement)) return;
    if (!this.viewport.editable$.value || this.viewport.cursorMode$.value !== 'cursor') return;
    if (this.selector.isDragging || this.rectEditor.isResizing) return;
    if (this.editingService.editingWidgetId) return;
    const world = this.viewport.clientToWorld(e.clientX, e.clientY);
    const vm = this.vmEngine.getVmByPoint(world)[0];
    if (!vm) return;
    const handler = this.handlers.get(vm.type)?.dblclick;
    if (!handler) return;
    this.selector.setSelected([vm.id]);
    if (isWidgetLocked(this.engine, vm.id)) {
      this.hintSubject.next(LOCKED_HINT_CODE);
      return;
    }
    handler(vm.id, world);
  };

  override dispose(): void {
    super.dispose();
    this.handlers.clear();
  }
}
