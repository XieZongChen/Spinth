import type { BehaviorSubject } from 'rxjs';
import { Disposable } from '../../base/disposable';
import type { CursorMode } from '../../types';
import { isEditableTarget, isInteractiveUiTarget } from '../keyboard/shortcuts';

/** 视口平移输入宿主（组合根注入；单测可完全桩化） */
export interface IViewportPanHost {
  readonly canvas: HTMLCanvasElement;
  readonly cursorMode$: BehaviorSubject<CursorMode>;
  /** 空格临时抓手被阻断（输入态/浏览器控件/模态浮层/在途手势） */
  isSpacePanBlocked(): boolean;
  /** 按 cursorMode$ + spacePanning 重新决定 drag 插件启停 */
  refreshDragPlugin(): void;
  /** 暂停/恢复左键指针派发给当前工具 handlers */
  setRoutingPaused(paused: boolean): void;
  panBy(dx: number, dy: number): void;
  refreshCursor(): void;
}

/**
 * 视口平移手势（docs/03-render-and-interaction/render-engine.md）：中键拖拽 +
 * 空格临时抓手。空格不修改 cursorMode$（`spacePanning` 是视口内部态），避免
 * 底部工具坞随临时抓手反复闪橙色；左键拖动改由 pixi-viewport drag 插件接管，
 * 因此同时冻结 ViewportPointerInput 的工具派发。
 */
export class ViewportPanInput extends Disposable {
  private space = false;
  /** 空格已松开但左键仍按下：延迟到 pointerup 再收口，避免 pointerup 漏进工具路由 */
  private spacePendingRelease = false;
  private middle: { pointerId: number; x: number; y: number } | null = null;
  private leftDown = false;
  private override: 'grab' | 'grabbing' | null = null;

  constructor(private readonly host: IViewportPanHost) {
    super();
  }

  get spacePanning(): boolean {
    return this.space;
  }

  /** 中键拖拽中或空格按下（悬停轮廓抑制用） */
  get isPanning(): boolean {
    return this.space || this.middle !== null;
  }

  /** 当前平移覆盖光标（null = 由 cursorMode 决定） */
  get cursorOverride(): 'grab' | 'grabbing' | null {
    return this.override;
  }

  bind(): void {
    if (typeof window === 'undefined') return;
    const canvas = this.host.canvas;

    const onKeyDown = (e: KeyboardEvent): void => this.onKeyDown(e);
    const onKeyUp = (e: KeyboardEvent): void => this.onKeyUp(e);
    const onBlur = (): void => this.resetAll();
    const onCanvasPointerDown = (e: PointerEvent): void => this.onCanvasPointerDown(e);
    const onMouseDown = (e: MouseEvent): void => {
      // 中键自动滚屏由 mousedown 默认行为触发，pointerdown preventDefault 不足以拦截
      if (e.button === 1) e.preventDefault();
    };
    const onAuxClick = (e: MouseEvent): void => {
      if (e.button === 1) e.preventDefault();
    };
    const onWindowPointerMove = (e: PointerEvent): void => this.onWindowPointerMove(e);
    const onWindowPointerUp = (e: PointerEvent): void => this.onWindowPointerUp(e);
    const onWindowPointerCancel = (): void => this.resetAll();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerCancel);
    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('auxclick', onAuxClick);

    this.addDisposable(
      () => window.removeEventListener('keydown', onKeyDown),
      () => window.removeEventListener('keyup', onKeyUp),
      () => window.removeEventListener('blur', onBlur),
      () => window.removeEventListener('pointermove', onWindowPointerMove),
      () => window.removeEventListener('pointerup', onWindowPointerUp),
      () => window.removeEventListener('pointercancel', onWindowPointerCancel),
      () => canvas.removeEventListener('pointerdown', onCanvasPointerDown),
      () => canvas.removeEventListener('mousedown', onMouseDown),
      () => canvas.removeEventListener('auxclick', onAuxClick),
    );
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.code !== 'Space' || e.repeat) return;
    if (isEditableTarget(e.target) || isInteractiveUiTarget(e.target)) return;
    // 延迟收口期重新按下空格 = 取消收口，继续本次平移（左键仍按下）
    if (this.spacePendingRelease) {
      this.spacePendingRelease = false;
      e.preventDefault();
      return;
    }
    if (this.middle) return;
    if (this.host.isSpacePanBlocked()) {
      // 在途拖拽期 Space 不接管，但仍拦页面滚动
      e.preventDefault();
      return;
    }
    e.preventDefault();
    if (this.space) return;
    this.space = true;
    this.override = this.leftDown ? 'grabbing' : 'grab';
    this.syncRoutingPaused();
    this.host.refreshDragPlugin();
    this.host.refreshCursor();
  }

  private onKeyUp(e: KeyboardEvent): void {
    if (e.code !== 'Space' || !this.space) return;
    // 左键仍按住：保持 drag 插件/routing/grabbing 到 pointerup，避免 up 漏给工具
    if (this.leftDown && this.host.cursorMode$.value !== 'hand') {
      this.spacePendingRelease = true;
      return;
    }
    this.space = false;
    this.override = this.middle || this.leftDown ? 'grabbing' : null;
    this.syncRoutingPaused();
    this.host.refreshDragPlugin();
    this.host.refreshCursor();
  }

  private onCanvasPointerDown(e: PointerEvent): void {
    if (e.button === 1) {
      e.preventDefault();
      if (this.middle) return;
      this.middle = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
      this.override = 'grabbing';
      // 中键按下即暂停左键工具路由；setRoutingPaused(true) 会同步收起 Hover
      this.syncRoutingPaused();
      try {
        this.host.canvas.setPointerCapture?.(e.pointerId);
      } catch {
        // 指针捕获不可用（jsdom/旧浏览器）时 window 监听仍能续拖
      }
      this.host.refreshCursor();
      return;
    }
    if (e.button !== 0) return;
    const mode = this.host.cursorMode$.value;
    if (mode !== 'hand' && !this.space) return;
    this.leftDown = true;
    this.override = 'grabbing';
    this.host.refreshCursor();
  }

  private onWindowPointerMove(e: PointerEvent): void {
    const middle = this.middle;
    if (!middle || e.pointerId !== middle.pointerId) return;
    const dx = e.clientX - middle.x;
    const dy = e.clientY - middle.y;
    if (dx === 0 && dy === 0) return;
    middle.x = e.clientX;
    middle.y = e.clientY;
    this.host.panBy(dx, dy);
  }

  private onWindowPointerUp(e: PointerEvent): void {
    if (this.middle && e.pointerId === this.middle.pointerId) {
      this.endMiddle();
    }
    if (e.button === 0 && this.leftDown) {
      this.leftDown = false;
      if (this.spacePendingRelease) {
        this.space = false;
        this.spacePendingRelease = false;
        this.override = this.middle ? 'grabbing' : null;
        this.syncRoutingPaused();
        this.host.refreshDragPlugin();
        this.host.refreshCursor();
        return;
      }
      this.override = this.space ? 'grab' : null;
      this.host.refreshCursor();
    }
  }

  private endMiddle(): void {
    const middle = this.middle;
    if (!middle) return;
    this.middle = null;
    try {
      this.host.canvas.releasePointerCapture?.(middle.pointerId);
    } catch {
      // 捕获未建立（或已失效）时释放无副作用
    }
    this.override = this.leftDown ? 'grabbing' : this.space ? 'grab' : null;
    this.syncRoutingPaused();
    this.host.refreshCursor();
  }

  /** 路由暂停单源：空格临时平移或中键平移任一进行中即暂停左键工具派发 */
  private syncRoutingPaused(): void {
    this.host.setRoutingPaused(this.space || this.middle !== null);
  }

  private resetAll(): void {
    this.space = false;
    this.spacePendingRelease = false;
    this.middle = null;
    this.leftDown = false;
    this.override = null;
    this.syncRoutingPaused();
    this.host.refreshDragPlugin();
    this.host.refreshCursor();
  }
}
