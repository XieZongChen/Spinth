import { Graphics } from 'pixi.js';
import { Disposable } from '../../base/disposable';
import { markRender } from '../../common/render';
import { rectContainsPoint, type IPoint, type IRect } from '../../common/geometry';
import { isWidgetLocked } from '../../platform/selector/lockOps';
import type {
  IDataEngineService,
  ISelectorService,
  IVmEngineService,
  IViewportService,
} from '../../types';
import { lifelineHeadRect } from './lifelineGeometry';

/** 圆钮半径 / 离头框间隙（屏幕 px） */
const RADIUS = 10;
const GAP = 12;

/**
 * 并行生命线快捷柄（docs/04-widgets-and-diagrams/sequence-diagram.md §3.9）：单选未锁 LIFELINE 时
 * 在头框右侧挂一个屏幕恒定尺寸的圆形 `+`（`eventMode:'none'`，指针走组合根 selector hook）。
 * 悬停光标独占：只在本浮层设过时复位，不覆盖 LineHoverOverlay / RectEditor 的光标。
 */
export class LifelineQuickOverlay extends Disposable {
  private readonly button = new Graphics();
  private targetId: string | null = null;
  private buttonRect: IRect | null = null;
  private hovered = false;
  private lastWorld: IPoint | null = null;
  /** 已绘制指纹（几何 + 悬停 + 缩放；同指纹跳过重绘，按需渲染零空转） */
  private drawnKey = '';
  private hoverCursorSet = false;
  private targetSub: { unsubscribe(): void } | null = null;

  constructor(
    private readonly viewport: IViewportService,
    private readonly engine: IDataEngineService,
    private readonly vmEngine: IVmEngineService,
    private readonly selector: ISelectorService,
    private readonly host: { isBusy(): boolean; addParallelLifeline(id: string): void },
  ) {
    super();
    this.button.eventMode = 'none';
    this.viewport.optionLayer.addChild(this.button);
  }

  initialize(): void {
    this.addDisposable(() => {
      this.resetHoverCursor();
      this.targetSub?.unsubscribe();
      this.targetSub = null;
      this.button.destroy();
    });
    this.addDisposable(
      this.viewport.observePointer((world) => {
        this.lastWorld = world;
        this.refresh();
      }),
    );
    // 选区 / 缩放 / 模式 / 可写态 / 拖拽都要即时显隐（指针不动也不残留）
    this.addDisposable(this.selector.selected$.subscribe(() => this.refresh()));
    this.addDisposable(this.viewport.vpScale$.subscribe(() => this.refresh()));
    this.addDisposable(this.viewport.cursorMode$.subscribe(() => this.refresh()));
    this.addDisposable(this.viewport.editable$.subscribe(() => this.refresh()));
    this.addDisposable(this.selector.dragMove$.subscribe(() => this.refresh()));
  }

  /** 外部通知刷新（缩放开始 / 编辑会话进出） */
  refresh(): void {
    const data = this.selectedLifeline();
    if (!data) {
      const drew = this.drawnKey !== '';
      this.targetId = null;
      this.buttonRect = null;
      this.hovered = false;
      this.drawnKey = '';
      this.button.clear();
      this.resetHoverCursor();
      if (drew) markRender();
      return;
    }
    this.bindTarget(data.id);
    const scale = this.viewport.vpScale$.value || 1;
    const head = lifelineHeadRect(data, data.head);
    const r = RADIUS / scale;
    const cx = head.x + head.width + GAP / scale + r;
    const cy = head.y + head.height / 2;
    this.targetId = data.id;
    this.buttonRect = { x: cx - r, y: cy - r, width: r * 2, height: r * 2 };
    this.hovered = Boolean(this.lastWorld && rectContainsPoint(this.buttonRect, this.lastWorld));
    const key = `${cx},${cy},${r},${this.hovered},${scale}`;
    if (key !== this.drawnKey) {
      this.drawnKey = key;
      this.draw(r, cx, cy, scale);
      markRender();
    }
    if (this.hovered) {
      this.hoverCursorSet = true;
      this.viewport.setHoverCursor('pointer');
    } else {
      this.resetHoverCursor();
    }
  }

  /** 手势入口（组合根 selector hook → SequenceService.handleLifelineGestureDown） */
  handleGestureDown(world: IPoint): boolean {
    const id = this.targetId;
    if (!id || !this.buttonRect || !rectContainsPoint(this.buttonRect, world)) return false;
    this.selector.suppressNextClickActivation();
    this.host.addParallelLifeline(id);
    return true;
  }

  private draw(r: number, cx: number, cy: number, scale: number): void {
    const active = this.hovered;
    this.button
      .clear()
      .circle(cx, cy, r)
      .fill({ color: active ? 0xeff6ff : 0xffffff, alpha: 0.97 })
      .stroke({ width: 1 / scale, color: active ? 0x2878ff : 0x94a3b8 })
      .setStrokeStyle({ width: 1.5 / scale, color: active ? 0x2878ff : 0x334155, cap: 'round' })
      .moveTo(cx - r * 0.42, cy)
      .lineTo(cx + r * 0.42, cy)
      .stroke()
      .moveTo(cx, cy - r * 0.42)
      .lineTo(cx, cy + r * 0.42)
      .stroke();
  }

  private resetHoverCursor(): void {
    if (!this.hoverCursorSet) return;
    this.hoverCursorSet = false;
    this.viewport.setHoverCursor(null);
  }

  private bindTarget(id: string): void {
    if (this.targetId === id && this.targetSub) return;
    this.targetSub?.unsubscribe();
    this.targetSub =
      this.vmEngine.getVmById(id)?.onStateChanged$.subscribe(() => this.refresh()) ?? null;
  }

  private selectedLifeline(): LifelineSnapshot | null {
    if (this.viewport.cursorMode$.value !== 'cursor' || !this.viewport.editable$.value) return null;
    const sel = this.selector.selected$.value;
    if (sel.length !== 1) return null;
    const id = sel[0]!;
    const data = this.engine.getModelById(id)?.toJSON();
    if (!data || data.type !== 'LIFELINE' || isWidgetLocked(this.engine, id)) return null;
    return this.host.isBusy() ? null : data;
  }
}

type LifelineSnapshot = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  head?: 'box' | 'actor';
};
