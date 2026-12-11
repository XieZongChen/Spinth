import { Subject } from 'rxjs';
import type { IRect } from '../../common/geometry';
import { unionRects } from '../../common/geometry';
import { markRender } from '../../common/render';
import type {
  IDataEngineService,
  IHistoryService,
  ISelectorService,
  IViewportService,
  IVmEngineService,
} from '../../types';
import { isWidgetLocked } from '../selector/lockOps';
import type { RectEditorVm } from './rectEditorVm';
import { computeMultiResize, type CornerDir, type IMultiMemberStart } from './multiResizeMath';

interface Member extends IMultiMemberStart {
  last: IRect;
}

interface Gesture {
  dir: CornerDir;
  pointerId: number | undefined;
  groupStart: IRect;
  members: Member[];
  last: IRect;
  moved: boolean;
}

export interface IMultiResizeHost {
  viewport: IViewportService;
  vmEngine: IVmEngineService;
  engine: IDataEngineService;
  selector: ISelectorService;
  history: IHistoryService;
  vm: RectEditorVm;
  resizeMove$: Subject<void>;
  onResizeCommitted: ((id: string, next: IRect, start: IRect) => void) | null;
}

/** 多选联合等比缩放会话（docs/03-render-and-interaction/selection-and-transform.md）：
 *  预览只改 VM/选区框，松手一个事务写全部成员；无锁定/旋转/轴限制时接管 RectEditorVm。 */
export class MultiResizeSession {
  private members: Member[] | null = null;
  private gesture: Gesture | null = null;

  constructor(private readonly host: IMultiResizeHost) {}

  get isResizing(): boolean {
    return this.gesture !== null;
  }

  get isVisible(): boolean {
    return this.members !== null;
  }

  /** 返回 true = 本会话接管了编辑框（服务不再显示单选框）。 */
  setSelection(ids: readonly string[]): boolean {
    if (this.gesture) this.cancel();
    this.members = null;
    if (ids.length < 2) return false;
    const members: Member[] = [];
    for (const id of ids) {
      const model = this.host.engine.getModelById(id);
      const vm = this.host.vmEngine.getVmById(id);
      if (!model || !vm || isWidgetLocked(this.host.engine, id)) return false;
      if (model.capabilities.resizable !== true) return false;
      if (vm.resizeAxis?.() === 'v') return false;
      if (vm.getRotation() !== 0) return false;
      const start = vm.getLocalRect();
      members.push({ id, start, last: start });
    }
    this.members = members;
    this.show();
    return true;
  }

  clear(): void {
    if (this.gesture) this.cancel();
    this.members = null;
  }

  reposition(): void {
    if (!this.members || this.gesture) return;
    for (const m of this.members) {
      const vm = this.host.vmEngine.getVmById(m.id);
      if (!vm) return;
      m.start = vm.getHostGeom().rect;
      m.last = m.start;
    }
    this.show();
  }

  begin(dir: CornerDir, worldX: number, worldY: number, pointerId?: number): boolean {
    if (!this.members || this.gesture) return false;
    const starts = this.members.map((m) => {
      const vm = this.host.vmEngine.getVmById(m.id);
      const start = vm?.getLocalRect() ?? m.start;
      return { ...m, start, last: { ...start } };
    });
    const groupStart = unionRects(starts.map((m) => m.start));
    if (!groupStart) return false;
    this.members = starts;
    this.gesture = { dir, pointerId, groupStart, members: starts, last: groupStart, moved: false };
    this.host.selector.suppressClickActivation = true;
    this.host.vm.showSizeBadge(this.gesture.last, this.host.viewport.vpScale$.value, 0);
    this.arm();
    return true;
  }

  private show(syncSelection = false): void {
    if (!this.members) return;
    const group = unionRects(this.members.map((m) => m.start));
    if (!group) return;
    this.host.vm.show(group, this.host.viewport.vpScale$.value, 0, false, false, true);
    if (syncSelection) this.host.selector.updateSelectionFrame(group);
  }

  private onMove = (e: PointerEvent): void => {
    const st = this.gesture;
    if (!st || !this.isGesturePointer(e, false) || (e.buttons & 1) === 0) return;
    this.apply(this.host.viewport.clientToWorld(e.clientX, e.clientY), st);
  };

  private apply(world: { x: number; y: number }, st: Gesture): void {
    const next = computeMultiResize(st.groupStart, st.members, st.dir, world);
    st.last = next.groupRect;
    st.moved = true;
    for (const member of next.members) {
      const vm = this.host.vmEngine.getVmById(member.id);
      const start = st.members.find((m) => m.id === member.id)?.start;
      if (vm && start) {
        vm.applyResizePreview(start, member.next);
        const m = st.members.find((it) => it.id === member.id);
        if (m) m.last = member.next;
      }
    }
    this.host.vm.show(st.last, this.host.viewport.vpScale$.value, 0, false, false, true);
    this.host.vm.showSizeBadge(st.last, this.host.viewport.vpScale$.value, 0);
    this.host.selector.updateSelectionFrame(st.last);
    this.host.resizeMove$.next();
    markRender();
  }

  private onUp = (e: PointerEvent): void => {
    const st = this.gesture;
    if (!st || !this.isGesturePointer(e, true)) return;
    this.end();
    this.host.selector.suppressClickActivation = false;
    this.host.vm.hideSizeBadge();
    if (st.moved) {
      this.host.engine.transact(() => {
        for (const m of st.members) {
          const vm = this.host.vmEngine.getVmById(m.id);
          if (!vm) continue;
          vm.commitResize(m.start, m.last);
          this.host.onResizeCommitted?.(m.id, m.last, m.start);
        }
      });
      this.host.history.stopCapturing();
      if (this.members) {
        for (const m of this.members) {
          const done = st.members.find((it) => it.id === m.id);
          if (done) m.start = done.last;
        }
      }
    }
    this.gesture = null;
    this.show();
  };

  cancel = (): void => {
    const st = this.gesture;
    if (!st) return;
    this.end();
    this.host.selector.suppressClickActivation = false;
    this.host.vm.hideSizeBadge();
    for (const m of st.members) {
      this.host.vmEngine.getVmById(m.id)?.applyResizePreview(m.start, m.start);
    }
    this.host.resizeMove$.next();
    this.host.selector.updateSelectionFrame(st.groupStart);
    this.gesture = null;
    this.show();
    markRender();
  };

  private isGesturePointer(e: PointerEvent, up: boolean): boolean {
    const st = this.gesture;
    if (!st) return false;
    if (st.pointerId !== undefined && e.pointerId !== st.pointerId) return false;
    return !up || e.button == null || e.button === 0;
  }

  private arm(): void {
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onCancel);
    window.addEventListener('lostpointercapture', this.onCancel);
  }

  private end(): void {
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onCancel);
    window.removeEventListener('lostpointercapture', this.onCancel);
  }

  private onCancel = (e: PointerEvent): void => {
    if (!this.isGesturePointer(e, false)) return;
    this.cancel();
  };
}
