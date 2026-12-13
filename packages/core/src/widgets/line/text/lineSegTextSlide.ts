import { Disposable } from '../../../base/disposable';
import { armWindowPointerGesture } from '../../../common/windowPointerGesture';
import type {
  IDataEngineService,
  IHistoryService,
  IVmEngineService,
  IViewportService,
} from '../../../types';
import {
  capsuleAnchors,
  effectivePath,
  mergeCollinear,
  moveCorner,
  nearestSegBody,
  r2,
  ratioAtPoint,
  segmentBodyGrabbable,
  slideSegment,
  SEGMENT_BODY_TOLERANCE,
} from '../route/lineMath';
import { toPoints } from '../route/linePath';
import type { LineVm } from '../lineVm';
import type { LineHoverOverlay } from '../hover/lineHoverOverlay';
import type { Point } from 'pixi.js';

/**
 * 线上文字/段滑移协作者（自 lineService 拆出）：
 * - 文字滑移（docs/03-render-and-interaction/connectors-and-routing.md）：按住文字沿路径拖动 → textRatio 视觉
 *   跟随（vm.previewTextRatio 零模型写），松手落库一次；
 * - 段滑移（waypoint，docs/03-render-and-interaction/connectors-and-routing.md）：按住段身沿法向平移该段，
 *   松手单事务落库 points + pinned。
 * 两者均经 handleGestureDown 分发（grab 公开）；pointercancel 走 Up 同款
 * 收尾（moved<4 均无副作用，对打断安全， S1）。
 * - 拐点拖拽（G-11，docs/04-widgets-and-diagrams/flowchart.md）：按住内部拐点横竖自由
 *   移动，相邻段保持正交（moveCorner runs 同步），松手单事务落库 + pinned。
 */

export class LineSegTextSlide extends Disposable {
  /** 文字滑移会话 */
  private textDrag: {
    id: string;
    downClient: { x: number; y: number };
    lastRatio: number | null;
  } | null = null;
  /** 段滑移会话 */
  private segSlide: {
    id: string;
    segIndex: number;
    downClient: { x: number; y: number };
    downWorld: { x: number; y: number };
    /** 按下时的模型点快照（slideSegment 纯函数基准，无增量累积） */
    origPts: Array<{ x: number; y: number }>;
    /** 最近一帧法向位移（松手落库用） */
    lastOffset: number;
  } | null = null;

  /** 拐点拖拽会话（G-11）：按住内部拐点 → 横竖自由移动，相邻段保持正交 */
  private cornerDrag: {
    id: string;
    cornerIndex: number;
    downClient: { x: number; y: number };
    origPts: Array<{ x: number; y: number }>;
    lastTarget: { x: number; y: number } | null;
  } | null = null;

  constructor(
    private readonly viewport: IViewportService,
    private readonly engine: IDataEngineService,
    private readonly vmEngine: IVmEngineService,
    private readonly history: IHistoryService,
    private readonly overlay: LineHoverOverlay,
  ) {
    super();
  }
  /** 拐点拖拽会话进行中（宿主手势守卫/悬停抑制读） */
  get cornerDragActive(): boolean {
    return this.cornerDrag !== null;
  }

  /**
   * 内部拐点命中（拐点手柄 6px + 余量 → 8/scale）：拐点拖拽抓取与「双击拐点恢复
   * 自动路由」共用同一容差单源。返回内部拐点索引，-1 = 未命中（含非 ELBOWED）。
   */
  hitInternalCorner(id: string, world: { x: number; y: number }): number {
    const vm = this.vmEngine.getVmById(id) as LineVm | undefined;
    if (!vm || (vm.state.lineType ?? 'ELBOWED') !== 'ELBOWED') return -1;
    const pts = effectivePath(toPoints(vm.state.points), vm.state.lineType ?? 'ELBOWED');
    if (pts.length < 3) return -1; // 两点线无内部拐点
    const grab = 8 / (this.viewport.vpScale$.value || 1);
    let bestIndex = -1;
    let bestD = Infinity;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.hypot(pts[i]!.x - world.x, pts[i]!.y - world.y);
      if (d <= grab && d < bestD) {
        bestD = d;
        bestIndex = i;
      }
    }
    return bestIndex;
  }

  /**
   * 拐点抓取（G-11，handleGestureDown 端点之后胶囊之前）：命中内部拐点 → 建拖拽会话，
   * 返回 true 消费手势。
   */
  maybeCornerDragGrab(id: string, world: { x: number; y: number }): boolean {
    const vm = this.vmEngine.getVmById(id) as LineVm | undefined;
    if (!vm) return false;
    const bestIndex = this.hitInternalCorner(id, world);
    if (bestIndex < 0) return false;
    const pts = effectivePath(toPoints(vm.state.points), vm.state.lineType ?? 'ELBOWED');
    this.cornerDrag = {
      id,
      cornerIndex: bestIndex,
      downClient: this.viewport.worldToClient(world),
      origPts: pts.map((p) => ({ ...p })),
      lastTarget: null,
    };
    this.overlay.hideSegmentHandles(); // 拖拽中手柄由预览路由接管
    this.disarmWindow = armWindowPointerGesture({
      onMove: this.cornerDragMove,
      onUp: this.cornerDragUp,
    });
    return true;
  }

  private disarmWindow: (() => void) | null = null;

  private showHandlesFor(vm: LineVm, pts: Array<{ x: number; y: number }>): void {
    this.overlay.showSegmentHandles(
      pts,
      this.viewport.vpScale$.value || 1,
      null,
      vm,
      pts.length >= 3 ? pts.slice(1, -1) : null,
    );
  }

  private restoreSegmentPreview(vm: LineVm): void {
    const cur = effectivePath(toPoints(vm.state.points), vm.state.lineType ?? 'ELBOWED');
    if (cur.length >= 2) {
      vm.previewRoute(cur);
      this.showHandlesFor(vm, cur);
    }
  }

  private readonly cornerDragMove = (e: PointerEvent): void => {
    const d = this.cornerDrag;
    if (!d) return;
    const vm = this.vmEngine.getVmById(d.id) as LineVm | undefined;
    if (!vm) return;
    const world = this.viewport.clientToWorld(e.clientX, e.clientY);
    d.lastTarget = { x: world.x, y: world.y };
    const next = moveCorner(d.origPts, d.cornerIndex, world);
    vm.previewRoute(next); // 视觉预览零模型写（docs/01-architecture/overview.md 铁律 4）
    // 手柄跟随预览（胶囊 + 拐点方块同步重画）
    this.showHandlesFor(vm, next);
  };

  private readonly cornerDragUp = (e: PointerEvent): void => {
    this.disarmWindow = null;
    const d = this.cornerDrag;
    this.cornerDrag = null;
    if (!d) return;
    const vm = this.vmEngine.getVmById(d.id) as LineVm | undefined;
    const model = this.engine.getModelById(d.id);
    if (!vm || !model) return;
    const moved = Math.hypot(e.clientX - d.downClient.x, e.clientY - d.downClient.y) >= 4;
    if (!moved || !d.lastTarget) {
      // 点击无语义：恢复手柄并把预览线身拉回提交态（手势期零写无广播纠正）
      this.restoreSegmentPreview(vm);
      return;
    }
    // 单事务落库 points + pinned（一次撤销）；mergeCollinear 清拖拽可能产生的
    // 冗余点（拐点拖回原位时 runs 恢复但残留重合——幂等收尾）
    const next = mergeCollinear(moveCorner(d.origPts, d.cornerIndex, d.lastTarget)).map(
      (p) => [r2(p.x), r2(p.y)] as [number, number],
    );
    model.update({ points: next, pinned: true } as never);
    this.history.stopCapturing();
  };

  /** 段滑移会话进行中（宿主手势守卫/悬停抑制读） */
  get segSlideActive(): boolean {
    return this.segSlide !== null;
  }

  /**
   * 文字滑移抓取（handleGestureDown 分发）：按住线上文字 → 沿路径拖动改
   * textRatio；位移 < 4px = 点击无语义（拍板：双击连线才进编辑）。
   */
  maybeTextSlideGrab(id: string, world: { x: number; y: number }): boolean {
    const vm = this.vmEngine.getVmById(id) as LineVm | undefined;
    if (!vm || !vm.hitTestText(world as Point)) return false;
    this.textDrag = {
      id,
      downClient: this.viewport.worldToClient(world),
      lastRatio: null,
    };
    this.disarmWindow = armWindowPointerGesture({
      onMove: this.textDragMove,
      onUp: this.textDragUp,
    });
    return true;
  }

  private readonly textDragMove = (e: PointerEvent): void => {
    const d = this.textDrag;
    if (!d) return;
    const vm = this.vmEngine.getVmById(d.id) as LineVm | undefined;
    if (!vm) return;
    const world = this.viewport.clientToWorld(e.clientX, e.clientY);
    const pts = effectivePath(toPoints(vm.state.points), vm.state.lineType ?? 'ELBOWED');
    // 钳制 [0.05, 0.95]：文字不骑在端点上压箭头（schema 仍放行 0~1，
    // 这是交互层视觉规格——docs/03-render-and-interaction/connectors-and-routing.md）
    const ratio = Math.min(0.95, Math.max(0.05, ratioAtPoint(pts, world)));
    d.lastRatio = ratio;
    vm.previewTextRatio(ratio);
  };

  private readonly textDragUp = (e: PointerEvent): void => {
    this.disarmWindow = null;
    const d = this.textDrag;
    this.textDrag = null;
    if (!d) return;
    const vm = this.vmEngine.getVmById(d.id) as LineVm | undefined;
    const model = this.engine.getModelById(d.id);
    if (!vm || !model) return;
    const moved = Math.hypot(e.clientX - d.downClient.x, e.clientY - d.downClient.y) >= 4;
    if (!moved) {
      // 单击无语义（拍板：双击连线才进文字编辑），但文字须回提交态
      // ratio——textDragMove 对微移也 previewTextRatio 过，零模型写无广播纠正，
      // 不拉回则文字停在预览位与数据分离（拐点/段滑移同款）
      vm.previewTextRatio(vm.state.textRatio ?? 0.5); // 0.5 = lineVm 渲染缺省
      return;
    }
    if (d.lastRatio === null) return;
    model.update({ textRatio: d.lastRatio } as never);
    this.history.stopCapturing();
  };

  /**
   * 段滑移抓取（waypoint，docs/03-render-and-interaction/connectors-and-routing.md）：
   * - capsuleOnly：距 majorSegments **段中点** ≤12/scale（胶囊手柄显式区域——
   *   handleGestureDown 里优先于文字 bbox，点手柄=拖段不进文字编辑）；
   * - 否则：距段身 ≤8/scale（参考视频对齐——线身任意点按住即拖）。
   * 沿法向拖动平移该段；STRAIGHT/CURVE 无段语义不滑。
   * 锚定端相邻的首/末段不可抓（用户拍板「靠近图形不让拖拽」——
   * 旧首末两档的短段斜连在锚点处产出斜段；segmentBodyGrabbable 单源，
   * 胶囊与线身两路同口径；拒绝后手势交还 selector = 按下无响应）。
   */
  maybeSegmentSlideGrab(id: string, world: { x: number; y: number }, capsuleOnly = false): boolean {
    const vm = this.vmEngine.getVmById(id) as LineVm | undefined;
    if (!vm || (vm.state.lineType ?? 'ELBOWED') !== 'ELBOWED') return false;
    const pts = effectivePath(toPoints(vm.state.points), vm.state.lineType ?? 'ELBOWED');
    const scale = this.viewport.vpScale$.value || 1;
    let segIndex = -1;
    if (capsuleOnly) {
      const grab = 12 / scale;
      let bestD = Infinity;
      // 抓取判定与胶囊所见同源（capsuleAnchors：有字 = 文字两侧双胶囊锚点）
      capsuleAnchors(pts, scale, vm.knockoutRectDebug).forEach(({ index, geom }) => {
        const d = Math.hypot(geom.mid.x - world.x, geom.mid.y - world.y);
        if (d <= grab && d < bestD) {
          bestD = d;
          segIndex = index; // 真实段号（slideSegment 口径）
        }
      });
    } else {
      const seg = nearestSegBody(pts, world, SEGMENT_BODY_TOLERANCE / scale);
      segIndex = seg?.index ?? -1;
    }
    if (segIndex < 0) return false;
    // 近形禁拖门控（拍板：抓取点距锚定端 >30 屏幕像素才可拖，
    // 段长 <30 世界 px 整段近形）。toJSON?.()：桩/极端时序缺模型投影时按
    // 全自由处理（不拒中段）
    const data = this.engine.getModelById(id)?.toJSON?.() as
      { startNodeId: string | null; endNodeId: string | null } | undefined;
    if (
      !segmentBodyGrabbable(
        { start: Boolean(data?.startNodeId), end: Boolean(data?.endNodeId) },
        pts,
        segIndex,
        world,
        scale,
      )
    ) {
      return false;
    }
    this.segSlide = {
      id,
      segIndex, // 真实段号（slideSegment 口径）
      downClient: this.viewport.worldToClient(world),
      downWorld: { x: world.x, y: world.y },
      origPts: pts.map((p) => ({ ...p })),
      lastOffset: 0,
    };
    this.overlay.hideSegmentHandles(); // 拖拽中段条由预览路由接管（每帧跟随新段）
    this.disarmWindow = armWindowPointerGesture({
      onMove: this.segSlideMove,
      onUp: this.segSlideUp,
    });
    return true;
  }

  private readonly segSlideMove = (e: PointerEvent): void => {
    const d = this.segSlide;
    if (!d) return;
    const vm = this.vmEngine.getVmById(d.id) as LineVm | undefined;
    if (!vm) return;
    const world = this.viewport.clientToWorld(e.clientX, e.clientY);
    // 平移量 = 指针位移在被拖段法向上的投影（对按下基准绝对计算——不增量累积）
    const a = d.origPts[d.segIndex]!;
    const b = d.origPts[d.segIndex + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    const offset = (world.x - d.downWorld.x) * nx + (world.y - d.downWorld.y) * ny;
    d.lastOffset = offset;
    const next = slideSegment(d.origPts, d.segIndex, offset);
    vm.previewRoute(next); // 视觉预览零模型写（docs/01-architecture/overview.md 铁律 4）——drawLine 已更新 knockout
    // 胶囊跟随预览（有字=两侧跟随）；拐点方块同步（段滑移保持正交，拐点在）
    this.showHandlesFor(vm, next);
  };

  private readonly segSlideUp = (e: PointerEvent): void => {
    this.disarmWindow = null;
    const d = this.segSlide;
    this.segSlide = null;
    if (!d) return;
    const vm = this.vmEngine.getVmById(d.id) as LineVm | undefined;
    const model = this.engine.getModelById(d.id);
    if (!vm || !model) return;
    const moved = Math.hypot(e.clientX - d.downClient.x, e.clientY - d.downClient.y) >= 4;
    if (!moved) {
      // 点击无语义：恢复段条并把预览线身拉回提交态（拐点同款）
      this.restoreSegmentPreview(vm);
      return;
    }
    // 单事务落库 points + pinned（一次撤销）；mergeCollinear 清滑移可能产生的
    // 重复/共线冗余点（段被滑到与相邻段平齐时交点会与端点重合——零长段积累）
    const next = mergeCollinear(slideSegment(d.origPts, d.segIndex, d.lastOffset)).map(
      (p) => [r2(p.x), r2(p.y)] as [number, number],
    );
    model.update({ points: next, pinned: true } as never);
    this.history.stopCapturing();
  };

  override dispose(): void {
    this.disarmWindow?.();
    this.disarmWindow = null;
    super.dispose();
  }
}
