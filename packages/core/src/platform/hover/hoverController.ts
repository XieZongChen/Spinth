import { Point } from 'pixi.js';
import { Disposable } from '../../base/disposable';
import { getSelectionOutline } from '../../traits/selectionOutlineTrait';
import type { IPoint, IRect } from '../../common/geometry';
import type {
  CursorMode,
  IEditingService,
  ISelectorService,
  IViewportService,
  IVmEngineService,
} from '../../types';
import { HoverVm, type HoverGeometry } from './hoverVm';

/** 图元可选的悬停几何窄面（不进入公共 types：VM 按需实现，平台只读调用）。 */
interface IHoverGeometryTarget {
  root: { rotation: number };
  getLocalRect(): IRect;
  getSelectionOutline?(): IPoint[] | null;
  getHoverGeometry?(world: IPoint): HoverGeometry | null;
}

/** Hover 宿主窄契约（组合根显式注入；单测可完全桩化） */
export interface IHoverHost {
  viewport: Pick<
    IViewportService,
    'optionLayer' | 'cursorMode$' | 'editable$' | 'vpScale$' | 'observePointer'
  >;
  vmEngine: Pick<IVmEngineService, 'getVmByPoint'>;
  selector: Pick<ISelectorService, 'selected$' | 'isDragging'>;
  editingService: Pick<IEditingService, 'editingWidgetId' | 'richAttachPending' | 'session$'>;
  /** 视口中键/空格平移中（悬停轮廓不参与视口手势） */
  isViewportPanning: () => boolean;
  /** 缩放手势等非拖拽交互进行中（可选探针；未注入时行为不变） */
  isInteractionBusy?: () => boolean;
  /** 锁定态判定（锁定件悬停使用中性灰虚线轮廓，与未锁蓝框区分） */
  isLocked?: (id: string) => boolean;
}

/**
 * 悬停轮廓编排（docs/03-render-and-interaction/selection-and-transform.md）：
 * 只读视口指针观察流做命中/抑制判定，不在交互预览期写任何数据。
 * 显隐闸门与命中规则集中在此，HoverVm 只负责画。
 */
export class HoverController extends Disposable {
  private vm: HoverVm | null = null;
  private lastWorld: IPoint | null = null;
  private currentId: string | null = null;

  constructor(private readonly host: IHoverHost) {
    super();
  }

  /** DEV/E2E 精确断言探针：当前悬停图元 id（null = 无轮廓） */
  get hoveredId(): string | null {
    return this.currentId;
  }

  initialize(): void {
    this.vm = new HoverVm(this.host.viewport.optionLayer, () => this.host.viewport.vpScale$.value);
    this.addDisposable(this.host.viewport.observePointer((world) => this.onPointer(world)));
    this.addDisposable(
      this.host.viewport.cursorMode$.subscribe((mode: CursorMode) => {
        if (mode !== 'cursor') this.hide();
      }),
      this.host.viewport.editable$.subscribe((editable) => {
        if (!editable) this.hide();
      }),
      this.host.viewport.vpScale$.subscribe(() => this.refresh()),
      this.host.selector.selected$.subscribe(() => this.refresh()),
      this.host.editingService.session$.subscribe(() => this.hide()),
    );
  }

  override dispose(): void {
    this.vm?.destroy();
    this.vm = null;
    super.dispose();
  }

  private onPointer(world: IPoint | null): void {
    if (!world) {
      this.lastWorld = null;
      this.hide();
      return;
    }
    this.lastWorld = { x: world.x, y: world.y };
    this.refresh();
  }

  private refresh(): void {
    const vm = this.vm;
    if (!vm) return;
    if (!this.isActive() || !this.lastWorld) {
      this.hide();
      return;
    }
    const top = this.host.vmEngine.getVmByPoint(new Point(this.lastWorld.x, this.lastWorld.y))[0];
    if (!top || this.host.selector.selected$.value.includes(top.id)) {
      this.hide();
      return;
    }
    this.currentId = top.id;
    vm.show(this.geometryOf(top, this.lastWorld), this.host.isLocked?.(top.id) ?? false);
  }

  private geometryOf(top: IHoverGeometryTarget, world: IPoint): HoverGeometry {
    const own = top.getHoverGeometry?.(world) ?? null;
    if (own) return own;
    const outline = getSelectionOutline(top);
    if (outline && outline.length >= 3) return { kind: 'poly', points: outline };
    return { kind: 'rect', rect: top.getLocalRect(), rotation: top.root.rotation };
  }

  private isActive(): boolean {
    return (
      this.host.viewport.cursorMode$.value === 'cursor' &&
      this.host.viewport.editable$.value &&
      !this.host.selector.isDragging &&
      this.host.editingService.editingWidgetId === null &&
      !this.host.editingService.richAttachPending &&
      !this.host.isViewportPanning() &&
      !(this.host.isInteractionBusy?.() ?? false)
    );
  }

  private hide(): void {
    this.currentId = null;
    this.vm?.hide();
  }
}
