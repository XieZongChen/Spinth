import { TYPES_WHERE } from '../../types';
import { Disposable } from '../../base/disposable';
import type { IRect } from '../../common/geometry';
import type {
  IDataEngineService,
  ISnapService,
  IViewportService,
  IVmEngineService,
} from '../../types';
import {
  buildRefLines,
  computeRefLineSegments,
  snapRect,
  snapResize,
  type IRefLineSegment,
  type IRefLineSet,
  type ISnapResult,
  type IStickyRefLines,
} from './adsorber';
import { snapEqualSpacing, type ISpacingGap } from './spacingGuides';
import { RefLineVm } from './refLineVm';

/** 参照物类型（docs/03-render-and-interaction/snapping-and-refline.md）：矩形语义控件全部参与（IMAGE 为未来类型，先登记）。
 *  LINE/PEN 刻意不参与：斜线/笔迹的 bbox 会产生大量无实体的幻影边，误导吸附。 */
// 参照四类从注册表派生（能力位 referenceable 单源）
const REFERENCE_TYPES = new Set(TYPES_WHERE('referenceable'));
/** 吸附阈值：6 屏幕像素（换算世界坐标） */
const ADSORB_DISTANCE_SCREEN = 6;
/** 深缩放保护：阈值 < 1 世界单位（zoom > 6x）时跳过吸附——阈值已小于 1 世界
 *  像素，吸附只剩幻影抖动（既有设计先例，误差修复一并收口） */
const MIN_ADSORB_DISTANCE_WORLD = 1;

function sameStringSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const id of a) {
    if (!b.has(id)) return false;
  }
  return true;
}

/**
 * 参考线服务（docs/03-render-and-interaction/snapping-and-refline.md）：懒重建参照线集（视口/数据/排除集变化置脏），
 * 向拖拽（snapForDrag）与缩放（snapForResize）提供吸附与命中线绘制。
 */
export class RefLineService extends Disposable implements ISnapService {
  private vm!: RefLineVm;
  private refLines: IRefLineSet = { v: [], h: [] };
  /** 参照物原始矩形（等间距配对用——6 线集丢了矩形形状，docs/03-render-and-interaction/snapping-and-refline.md） */
  private referenceRects: IRect[] = [];
  /** 最近一次等间距命中（徽标数据；E2E 探针消费） */
  private lastGaps: ISpacingGap[] = [];
  /** 最近一次实际绘制的对齐线局部跨度（E2E 探针/调试） */
  private lastSegments: { v: IRefLineSegment[]; h: IRefLineSegment[] } = { v: [], h: [] };
  /** 粘滞会话状态：上一帧命中线（docs/03-render-and-interaction/snapping-and-refline.md）。Service 持有、显式传参给纯函数，
   *  纯函数保持幂等（docs/03-render-and-interaction/selection-and-transform.md 规则 3）；hideMatches / 深缩放跳过时清空 */
  private sticky: IStickyRefLines = { v: [], h: [] };
  /** 上次建线使用的排除 ID 集（与本次传入不一致时触发重建） */
  private lastExcludedIds = new Set<string>();
  private dirty = true;

  constructor(
    private viewport: IViewportService,
    private vmEngine: IVmEngineService,
    private engine: IDataEngineService,
  ) {
    super();
  }

  initialize(): void {
    this.vm = new RefLineVm(this.viewport.optionLayer);
    const markDirty = (): void => {
      this.dirty = true;
    };
    this.addDisposable(
      this.viewport.vpBounds$.subscribe(markDirty),
      this.engine.onModelCreated$.subscribe(markDirty),
      this.engine.onModelRemoved$.subscribe(markDirty),
      // 几何变化置脏（docs/03-render-and-interaction/snapping-and-refline.md）：拖拽/缩放进行中其他元素几何变化时重建参照线
      this.engine.onModelUpdated$.subscribe(markDirty),
    );
  }

  /** 拖拽吸附：rect 为拖拽元素的初始包围盒。对齐（红）与等间距（橙）同 move
   *  内合并——同轴比较两者偏差，**更小者胜**（docs/03-render-and-interaction/snapping-and-refline.md：弱对齐不再截胡
   *  更准的等距解；平局对齐胜，语义更强）；异轴并存。
   *  axis = 'v'（纵向会话，docs/04-widgets-and-diagrams/sequence-diagram.md）：横向不匹配、dx 原样返回 */
  snapForDrag(
    initialRect: IRect,
    dx: number,
    dy: number,
    axis?: 'v',
    excludeIds: Iterable<string> = [],
  ): ISnapResult {
    const threshold = this.currentThreshold();
    this.lastGaps = [];
    if (threshold === null) {
      this.sticky = { v: [], h: [] };
      this.lastSegments = { v: [], h: [] };
      return { dx, dy, matchedV: [], matchedH: [] };
    }
    this.rebuildIfDirty(excludeIds);
    const align = snapRect(initialRect, dx, dy, this.refLines, threshold, this.sticky);
    const spacing = snapEqualSpacing(initialRect, dx, dy, this.referenceRects, threshold);
    // 纵向会话：消息端点本就对齐生命线中心线，不限制轴向每帧都会画竖参考线、
    // 还会把 dx 拉偏
    const freeV = axis === 'v';
    // 同轴偏差比较：偏差 = |修正后位移 − 期望位移|（吸附拉动量）
    const alignWinsV =
      !freeV &&
      align.matchedV.length > 0 &&
      !(
        spacing.gaps.some((g) => g.axis === 'x') &&
        Math.abs(spacing.dx - dx) < Math.abs(align.dx - dx)
      );
    const alignWinsH =
      align.matchedH.length > 0 &&
      !(
        spacing.gaps.some((g) => g.axis === 'y') &&
        Math.abs(spacing.dy - dy) < Math.abs(align.dy - dy)
      );
    // 粘滞回写：只记实际画出的对齐线（该轴让位等距或未命中即清）
    this.sticky = {
      v: alignWinsV ? (align.matchedVDefs ?? []) : [],
      h: alignWinsH ? (align.matchedHDefs ?? []) : [],
    };
    const outDx = freeV ? dx : alignWinsV ? align.dx : spacing.dx;
    const outDy = alignWinsH ? align.dy : spacing.dy;
    const gaps = [
      ...(alignWinsV || freeV ? [] : spacing.gaps.filter((g) => g.axis === 'x')),
      ...(alignWinsH ? [] : spacing.gaps.filter((g) => g.axis === 'y')),
    ];
    this.lastGaps = gaps;
    // 绘制跨度必须基于最终输出位移（一轴等距、另一轴对齐时正交跨度也要贴合实际位置）
    const target = {
      x: initialRect.x + outDx,
      y: initialRect.y + outDy,
      width: initialRect.width,
      height: initialRect.height,
    };
    const vSegments =
      !freeV && alignWinsV
        ? computeRefLineSegments(
            align.matchedV,
            this.refLines.v,
            target.y,
            target.y + target.height,
          )
        : [];
    const hSegments = alignWinsH
      ? computeRefLineSegments(align.matchedH, this.refLines.h, target.x, target.x + target.width)
      : [];
    this.lastSegments = { v: vSegments, h: hSegments };
    const result: ISnapResult = {
      dx: outDx,
      dy: outDy,
      matchedV: alignWinsV ? align.matchedV : [],
      matchedH: alignWinsH ? align.matchedH : [],
      matchedVSegments: vSegments,
      matchedHSegments: hSegments,
      // 等间距让位轴（docs/04-widgets-and-diagrams/flowchart.md）：消费方（selectorDragOps
      // 网格量化）凭此跳过该轴——否则 matchedV/H 为空会被误判「未命中参考线」
      spacingV: !freeV && !alignWinsV && spacing.gaps.some((g) => g.axis === 'x'),
      spacingH: !alignWinsH && spacing.gaps.some((g) => g.axis === 'y'),
    };
    this.drawMatches(vSegments, hSegments, gaps);
    return result;
  }

  /** dev/E2E：最近一次等间距命中的徽标数据（拖拽 move 间有效，up 后清） */
  get __spacingGaps(): ISpacingGap[] {
    return this.lastGaps;
  }

  /** dev/E2E：最近一次实际绘制的对齐线局部跨度 */
  get __matchedSegments(): { v: IRefLineSegment[]; h: IRefLineSegment[] } {
    return this.lastSegments;
  }

  /** 缩放吸附：只吸附被拖动的边；局部跨度直接取纯函数输出 */
  snapForResize(
    rect: IRect,
    dir: string,
    excludeIds: Iterable<string> = [],
  ): {
    rect: IRect;
    matchedV: number[];
    matchedH: number[];
    matchedVSegments?: IRefLineSegment[];
    matchedHSegments?: IRefLineSegment[];
  } {
    const threshold = this.currentThreshold();
    if (threshold === null) {
      this.lastSegments = { v: [], h: [] };
      return { rect, matchedV: [], matchedH: [] };
    }
    this.rebuildIfDirty(excludeIds);
    const result = snapResize(rect, dir, this.refLines, threshold);
    this.lastSegments = {
      v: result.matchedVSegments ?? [],
      h: result.matchedHSegments ?? [],
    };
    this.drawMatches(this.lastSegments.v, this.lastSegments.h, []);
    return result;
  }

  /** 当前世界阈值；深缩放（zoom > 6x）返回 null = 跳过吸附 */
  private currentThreshold(): number | null {
    const threshold = ADSORB_DISTANCE_SCREEN / this.viewport.vpScale$.value;
    return threshold < MIN_ADSORB_DISTANCE_WORLD ? null : threshold;
  }

  hideMatches(): void {
    this.lastGaps = [];
    this.lastSegments = { v: [], h: [] };
    this.sticky = { v: [], h: [] };
    this.dirty = true;
    this.vm.hide();
  }

  private drawMatches(
    vSegments: IRefLineSegment[],
    hSegments: IRefLineSegment[],
    gaps: ISpacingGap[],
  ): void {
    if (vSegments.length === 0 && hSegments.length === 0 && gaps.length === 0) {
      this.vm.hide();
      return;
    }
    this.vm.show(vSegments, hSegments, gaps, this.viewport.vpScale$.value);
  }

  /** 可视区内参照物（剔除显式传入的排除集）→ 6 线集（docs/03-render-and-interaction/snapping-and-refline.md；
   *  收集走空间索引粗筛——O(全量) → O(可视格)，docs/03-render-and-interaction/performance.md） */
  private rebuildIfDirty(excludeIds: Iterable<string>): void {
    const excluded = new Set<string>(excludeIds);
    if (!this.dirty && sameStringSet(this.lastExcludedIds, excluded)) return;
    this.dirty = false;
    this.lastExcludedIds = excluded;
    const bounds = this.viewport.vpBounds$.value;
    const rects: IRect[] = [];
    for (const vm of this.vmEngine.getVmsInRect(bounds)) {
      if (excluded.has(vm.id)) continue;
      if (!REFERENCE_TYPES.has(vm.type)) continue;
      // 旋转件不产参照线（docs/03-render-and-interaction/selection-and-transform.md 降级项）：AABB 边不是视觉边，
      // 吸附/等间距语义失真——LINE/PEN 豁免同款先例
      if (vm.getRotation() !== 0) continue;
      rects.push(vm.getBounds());
    }
    this.referenceRects = rects;
    this.refLines = buildRefLines(rects);
  }

  override dispose(): void {
    this.vm?.destroy();
    super.dispose();
  }
}
