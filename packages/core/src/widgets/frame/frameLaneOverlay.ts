import { Graphics } from 'pixi.js';
import { Disposable } from '../../base/disposable';
import { markRender } from '../../common/render';
import { armWindowPointerGesture } from '../../common/windowPointerGesture';
import type { IPoint, IRect } from '../../common/geometry';
import { isWidgetLocked } from '../../platform/selector/lockOps';
import type {
  FrameData,
  IDataEngineService,
  ISelectorService,
  IVmEngineService,
  IViewportService,
} from '../../types';
import {
  FRAME_LANE_BUTTON_SIZE,
  dragLaneDivider,
  frameLaneOverlayLayout,
  frameLaneSideOf,
  hitLaneOverlay,
  laneSpansOf,
  ratiosFromSpans,
  type FrameLaneOverlayHit,
  type IFrameLaneOverlayLayout,
} from './frameLaneOps';
import type { FrameVm } from './frameVm';
import { frameLaneRatiosEqual } from './frameGeometry';
import { currentTextTheme, textThemeVersion } from '../../platform/textEngine/theme';

type FrameState = FrameData & IRect;

/** 浮层绘制色（fill / hover fill / stroke / hover stroke / glyph / hover glyph） */
const BUTTON_PALETTE_LIGHT = [0xffffff, 0xeff6ff, 0x94a3b8, 0x2878ff, 0x334155, 0x2878ff] as const;
/** 深色配对：与 app tokens --spinth-surface / border / text-2 / accent 同源 */
const BUTTON_PALETTE_DARK = [0x26262f, 0x1f2c44, 0x45454f, 0x6fa8ff, 0xa6a6b3, 0x6fa8ff] as const;
const DIVIDER_HIGHLIGHT = 0x2878ff;

/** 浮层宿主窄面（FrameService 实现：命令 + 忙态） */
export interface IFrameLaneOverlayHost {
  /** 任意编辑/缩放/拖拽进行中（浮层应让路） */
  isBusy(): boolean;
  appendLane(id: string): void;
  createSiblingPool(id: string): void;
  commitLaneRatios(id: string, ratios: number[] | undefined): void;
}

/**
 * 容器泳道浮层（docs/04-widgets-and-diagrams/containers-and-frames.md）：单选未锁定的 FRAME 时在
 * `optionLayer` 上显示「+ 追加并行泳道」「+ 并列池」两个屏幕恒定尺寸按钮与内部泳道分隔线
 * 高亮。图形全部 `eventMode:'none'`（指针事件走组合根的 selector 手势 hook，与
 * `LineHoverOverlay` 同范式），因此不会抢 RectEditor 的四角/边热区。
 * 分隔线拖拽：move 期只调 `FrameVm.previewLaneRatios`（零 Yjs 写），松手单事务落库，
 * cancel 回弹。
 */
export class FrameLaneOverlay extends Disposable {
  private readonly buttons = new Graphics();
  private readonly highlight = new Graphics();
  private targetId: string | null = null;
  private layout: IFrameLaneOverlayLayout | null = null;
  private hovered: FrameLaneOverlayHit = null;
  private lastWorld: IPoint | null = null;
  /** 已绘制帧的几何/悬停指纹（pointermove 热路径同值跳过重画） */
  private drawnKey = '';
  /** 本浮层是否正在独占悬停光标（LineHoverOverlay.resetHoverCursor 同款：没设过就不复原） */
  private hoverCursorSet = false;
  private targetSub: { unsubscribe(): void } | null = null;
  private disarmWindow: (() => void) | null = null;
  /** 分隔线拖拽会话（起点绝对量，无增量累积） */
  private drag: {
    id: string;
    index: number;
    side: 'top' | 'left';
    spans: number[];
    startWorld: IPoint;
    ratios: number[] | undefined;
  } | null = null;

  constructor(
    private readonly viewport: IViewportService,
    private readonly engine: IDataEngineService,
    private readonly vmEngine: IVmEngineService,
    private readonly selector: ISelectorService,
    private readonly host: IFrameLaneOverlayHost,
  ) {
    super();
    this.buttons.eventMode = 'none';
    this.highlight.eventMode = 'none';
    this.viewport.optionLayer.addChild(this.highlight, this.buttons);
  }

  initialize(): void {
    this.addDisposable(() => {
      this.disarmWindow?.();
      this.disarmWindow = null;
      this.targetSub?.unsubscribe();
      this.targetSub = null;
      this.buttons.destroy();
      this.highlight.destroy();
    });
    this.addDisposable(
      this.viewport.observePointer((world) => {
        this.lastWorld = world;
        this.refresh();
      }),
    );
    this.addDisposable(this.selector.selected$.subscribe(() => this.refresh()));
    this.addDisposable(this.viewport.vpScale$.subscribe(() => this.refresh()));
    // 模式/可写态变化必须即时显隐：切工具或只读降级时指针不动也不能残留「+」
    this.addDisposable(this.viewport.cursorMode$.subscribe(() => this.refresh()));
    this.addDisposable(this.viewport.editable$.subscribe(() => this.refresh()));
    // 拖拽（容器级联移动）/ 缩放期间浮层让路（busy 探针同源）
    this.addDisposable(this.selector.dragMove$.subscribe(() => this.refresh()));
  }

  /** 分隔线拖拽进行中（宿主手势守卫读） */
  get dragging(): boolean {
    return this.drag !== null;
  }

  /**
   * 手势入口（组合根 selector hook → FrameService.handleLaneGestureDown）：命中按钮即执行，
   * 命中分隔线起拖拽会话；返回 true = 消费本次按下。
   */
  handleGestureDown(world: IPoint): boolean {
    if (this.drag) return false;
    const data = this.targetFrame();
    if (!data) return false;
    const scale = this.viewport.vpScale$.value || 1;
    const layout = frameLaneOverlayLayout(data, scale);
    const hit = hitLaneOverlay(world, layout);
    if (!hit) return false;
    // 手势期抑制单击激活（否则抬起可能打开容器标题编辑）
    this.selector.suppressNextClickActivation();
    if (hit.kind === 'append') {
      this.host.appendLane(data.id);
      return true;
    }
    if (hit.kind === 'sibling') {
      this.host.createSiblingPool(data.id);
      return true;
    }
    this.drag = {
      id: data.id,
      index: hit.index,
      side: frameLaneSideOf(data),
      spans: laneSpansOf(data),
      startWorld: { ...world },
      ratios: undefined,
    };
    this.buttons.clear(); // 拖拽期间只保留分隔线高亮
    markRender();
    this.drawnKey = '';
    this.disarmWindow = armWindowPointerGesture({
      primaryButtonOnly: true,
      onMove: this.onDragMove,
      onUp: this.onDragUp,
      onCancel: this.onDragCancel,
    });
    return true;
  }

  private onDragMove = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d) return;
    const world = this.viewport.clientToWorld(e.clientX, e.clientY);
    const delta = d.side === 'left' ? world.y - d.startWorld.y : world.x - d.startWorld.x;
    const next = dragLaneDivider(d.spans, d.index, delta);
    const ratios = next ? ratiosFromSpans(next) : undefined;
    if (frameLaneRatiosEqual(d.ratios, ratios)) return; // 同帧重复 / 钳到极限无变化
    d.ratios = ratios;
    const vm = this.vmEngine.getVmById(d.id) as FrameVm | undefined;
    vm?.previewLaneRatios(ratios);
    this.drawDragHighlight(d, ratios);
    markRender();
  };

  private onDragUp = (): void => {
    this.disarmWindow = null;
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    const vm = this.vmEngine.getVmById(d.id) as FrameVm | undefined;
    vm?.clearLanePreview();
    if (d.ratios) this.host.commitLaneRatios(d.id, d.ratios);
    this.refresh();
  };

  private onDragCancel = (): void => {
    this.disarmWindow = null;
    const d = this.drag;
    this.drag = null;
    if (d) (this.vmEngine.getVmById(d.id) as FrameVm | undefined)?.clearLanePreview();
    this.refresh();
  };

  /** 单选可交互容器（cursor 模式 / 可写 / 未锁定 / 无其他会话） */
  private targetFrame(): FrameState | null {
    if (this.viewport.cursorMode$.value !== 'cursor') return null;
    if (!this.viewport.editable$.value) return null;
    const sel = this.selector.selected$.value;
    if (sel.length !== 1) return null;
    const id = sel[0]!;
    const data = this.engine.getModelById(id)?.toJSON();
    if (!data || data.type !== 'FRAME') return null;
    if (isWidgetLocked(this.engine, id)) return null;
    if (this.host.isBusy()) return null;
    return data;
  }

  /** 外部通知刷新（组合根：矩形缩放手势开始 / 编辑会话进出 / 模式与可写态变化） */
  refresh(): void {
    if (this.drag) return; // 拖拽期由 move 驱动
    const data = this.targetFrame();
    if (!data) {
      this.hide();
      return;
    }
    this.bindTarget(data.id);
    const scale = this.viewport.vpScale$.value || 1;
    const layout = frameLaneOverlayLayout(data, scale);
    this.targetId = data.id;
    this.layout = layout;
    this.hovered = this.lastWorld ? hitLaneOverlay(this.lastWorld, layout) : null;
    const key = overlayKey(layout, this.hovered);
    if (key !== this.drawnKey) {
      this.drawnKey = key;
      this.drawButtons(layout, scale);
      this.drawHoverHighlight(layout, scale);
      markRender();
    }
    this.syncCursor();
  }

  /** 目标容器几何变化（泳道数/尺寸/比例写入）后按钮与分隔线跟随 */
  private bindTarget(id: string): void {
    if (this.targetId === id && this.targetSub) return;
    this.targetSub?.unsubscribe();
    this.targetSub = null;
    const vm = this.vmEngine.getVmById(id);
    if (!vm) return;
    this.targetSub = vm.onStateChanged$.subscribe(() => this.refresh());
  }

  private hide(): void {
    this.targetId = null;
    this.layout = null;
    this.hovered = null;
    this.buttons.clear();
    this.highlight.clear();
    if (this.drawnKey !== '') markRender();
    this.drawnKey = '';
    this.resetHoverCursor();
  }

  private drawButtons(layout: IFrameLaneOverlayLayout, scale: number): void {
    this.buttons.clear();
    const [fill, fillHover, stroke, strokeHover, glyphColor, glyphHoverColor] =
      currentTextTheme() === 'dark' ? BUTTON_PALETTE_DARK : BUTTON_PALETTE_LIGHT;
    const size = FRAME_LANE_BUTTON_SIZE / scale;
    const radius = 5 / scale;
    const drawButton = (rect: IRect, active: boolean, glyph: 'plus' | 'pool'): void => {
      this.buttons
        .roundRect(rect.x, rect.y, rect.width, rect.height, radius)
        .fill({ color: active ? fillHover : fill, alpha: 0.97 })
        .stroke({ width: 1 / scale, color: active ? strokeHover : stroke });
      const cx = rect.x + rect.width / 2;
      const cy = rect.y + rect.height / 2;
      const color = active ? glyphHoverColor : glyphColor;
      const arm = size * 0.2;
      this.buttons.setStrokeStyle({ width: 1.5 / scale, color, cap: 'round' });
      if (glyph === 'plus') {
        this.buttons
          .moveTo(cx - arm, cy)
          .lineTo(cx + arm, cy)
          .stroke();
        this.buttons
          .moveTo(cx, cy - arm)
          .lineTo(cx, cy + arm)
          .stroke();
        return;
      }
      // 并列池：左侧小 + 号 + 右侧小方块（一眼区分「再建一个容器」）
      const lx = cx - size * 0.16;
      const rx = cx + size * 0.2;
      this.buttons
        .moveTo(lx - arm * 0.6, cy)
        .lineTo(lx + arm * 0.6, cy)
        .stroke();
      this.buttons
        .moveTo(lx, cy - arm * 0.6)
        .lineTo(lx, cy + arm * 0.6)
        .stroke();
      this.buttons.rect(rx - size * 0.13, cy - size * 0.13, size * 0.26, size * 0.26).stroke();
    };
    if (layout.appendButton) {
      drawButton(layout.appendButton, this.hovered?.kind === 'append', 'plus');
    }
    drawButton(layout.siblingButton, this.hovered?.kind === 'sibling', 'pool');
  }

  private drawHoverHighlight(layout: IFrameLaneOverlayLayout, scale: number): void {
    this.highlight.clear();
    const hover = this.hovered;
    if (!hover || hover.kind !== 'divider') return;
    const divider = layout.dividers.find((d) => d.index === hover.index);
    if (divider) this.drawDividerBand(divider.rect, scale);
  }

  /** 拖拽期高亮跟随预览分隔线（用临时比例现算，不重读模型布局缓存） */
  private drawDragHighlight(
    d: NonNullable<FrameLaneOverlay['drag']>,
    ratios: readonly number[] | undefined,
  ): void {
    const data = this.engine.getModelById(d.id)?.toJSON();
    if (!data || data.type !== 'FRAME') return;
    const scale = this.viewport.vpScale$.value || 1;
    const temp: FrameState = { ...data, laneRatios: ratios ? [...ratios] : data.laneRatios };
    const divider = frameLaneOverlayLayout(temp, scale).dividers.find((x) => x.index === d.index);
    this.highlight.clear();
    if (divider) this.drawDividerBand(divider.rect, scale);
  }

  private drawDividerBand(rect: IRect, scale: number): void {
    const vertical = rect.width < rect.height;
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    this.highlight.setStrokeStyle({ width: 2 / scale, color: DIVIDER_HIGHLIGHT, alpha: 0.9 });
    if (vertical)
      this.highlight
        .moveTo(cx, rect.y)
        .lineTo(cx, rect.y + rect.height)
        .stroke();
    else
      this.highlight
        .moveTo(rect.x, cy)
        .lineTo(rect.x + rect.width, cy)
        .stroke();
  }

  /** 光标单源：按钮 = pointer；分隔线 = 生长轴垂直方向 resize；其余复位 */
  private syncCursor(): void {
    const hover = this.hovered;
    if (!hover) {
      this.resetHoverCursor();
      return;
    }
    // 单源：只有本浮层真正接管过光标时才允许复原——否则每次 pointermove 都会把
    // LineHoverOverlay / RectEditor 设的悬停光标清掉（光标是多服务共写的观测量）
    this.hoverCursorSet = true;
    this.viewport.setHoverCursor(hover.kind === 'divider' ? this.dividerCursor() : 'pointer');
  }

  /** 只在确实设置过悬停光标时复原；未命中任何部件时保持其他服务的设置 */
  private resetHoverCursor(): void {
    if (!this.hoverCursorSet) return;
    this.hoverCursorSet = false;
    this.viewport.setHoverCursor(null);
  }

  private dividerCursor(): string {
    const data = this.targetId ? this.engine.getModelById(this.targetId)?.toJSON() : null;
    const side = data && data.type === 'FRAME' ? frameLaneSideOf(data) : 'left';
    return side === 'left' ? 'ns-resize' : 'ew-resize';
  }

  override dispose(): void {
    this.disarmWindow?.();
    this.disarmWindow = null;
    this.targetSub?.unsubscribe();
    this.targetSub = null;
    // 释放时只复原本浮层设过的光标（没有则不碰其他服务的悬停光标）
    this.resetHoverCursor();
    super.dispose();
  }
}

/** 绘制指纹：按钮矩形 + 分隔线带 + 当前悬停（同值跳过重画） */
function overlayKey(layout: IFrameLaneOverlayLayout, hover: FrameLaneOverlayHit): string {
  const r = (x: IRect | null | undefined): string =>
    x ? `${x.x},${x.y},${x.width},${x.height}` : '-';
  // 分隔线高亮的位置必须进指纹：Undo / 等分只改比例不动道数，坐标变了也得重画
  const h =
    !hover || hover.kind !== 'divider'
      ? (hover?.kind ?? '-')
      : `d${hover.index}:${r(layout.dividers.find((d) => d.index === hover.index)?.rect)}`;
  return [r(layout.appendButton), r(layout.siblingButton), h, textThemeVersion()].join('|');
}
