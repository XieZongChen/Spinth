import type { IRect } from '../../../common/geometry';
import { capsuleAnchors, type IPt } from '../route/lineMath';
import { lineAnchorFlags } from '../hover/lineHoverMath';
import { effectiveLinePts } from '../route/linePath';
import type { LineEndpointHandles } from './lineEndpointHandles';
import type { LineSegmentHandles } from './lineSegmentHandles';
import type { LineVm } from '../lineVm';

/** 悬停判定里与线柄相关的两项（resolveLineHover 输出的子集） */
export interface ILineHandleHit {
  endpointActive: number | null;
  segmentActive: number | null;
}

/**
 * 选中连线的线柄（端点圆点 + 段胶囊 + 拐点方块）与探针快照——刷新（refreshHandles）、
 * 悬停高亮（onCursorHover）、端点拖拽跟随三个入口共用。自 lineHoverOverlay 拆出
 * （400 行铁律）。几何单源：点列 = 视觉语义路径（effectivePath 折叠）；胶囊锚点 =
 * capsuleAnchors（无字主段中点 / 有字文字两侧各一；锚定端相邻段不出胶囊，
 * 近形禁拖），vm 提供 knockout 单源（最近一次 drawLine）。
 */
export class LineSelectHandles {
  /** 探针快照（E2E 消费）：段胶囊中点 / 段高亮下标 / 端点高亮下标 */
  segmentSnapshot: Array<{ x: number; y: number }> | null = null;
  segmentActiveSnapshot: number | null = null;
  endpointActiveSnapshot: number | null = null;

  constructor(
    private readonly endpointHandles: LineEndpointHandles,
    private readonly segmentHandles: LineSegmentHandles,
  ) {}

  /**
   * 选中连线的手柄全量。hit = 悬停判定（刷新传 null = 不高亮）；withCorners = 画拐点
   * 方块（G-11：仅 ELBOWED 且 ≥3 点，两点的直线无内部拐点）——悬停重画沿用既有口径
   * 不画。不足两点不画（返回时快照不动）
   */
  show(line: LineVm, scale: number, hit: ILineHandleHit | null, withCorners: boolean): void {
    const pts = effectiveLinePts(line.state);
    if (pts.length < 2) return;
    // 轴消息拖拽预览只移 root（applyDragPreview），拖拽期 onStateChanged$ 不发——手柄按
    // 「视觉路径 + root 偏移」定位（getBounds 同口径），拖拽中才不会留原地、松手才跳
    const { x: ox, y: oy } = line.root.position;
    const vis = ox === 0 && oy === 0 ? pts : pts.map((p) => ({ x: p.x + ox, y: p.y + oy }));
    this.endpointHandles.show([vis[0]!, vis[vis.length - 1]!], scale, hit?.endpointActive ?? null);
    const corners =
      withCorners && (line.state.lineType ?? 'ELBOWED') === 'ELBOWED' && vis.length >= 3
        ? vis.slice(1, -1)
        : null;
    this.showSegments(vis, scale, hit?.segmentActive ?? null, line, corners);
    this.endpointActiveSnapshot = hit?.endpointActive ?? null;
  }

  /** 段手柄显示 + 探针快照（端点拖拽跟随走这里：调用方给已算好的点列） */
  showSegments(
    pts: IPt[],
    scale: number,
    activeIndex: number | null,
    vm: LineVm | null,
    corners: readonly IPt[] | null,
  ): void {
    const knockout: IRect | null = vm ? vm.knockoutRectDebug : null;
    const anchored = vm ? lineAnchorFlags(vm.state) : undefined;
    this.segmentHandles.show(pts, scale, activeIndex, knockout, corners, anchored);
    this.segmentSnapshot = capsuleAnchors(pts, scale, knockout, anchored).map(({ geom }) => ({
      x: geom.mid.x,
      y: geom.mid.y,
    }));
    this.segmentActiveSnapshot = activeIndex;
  }

  /** 线手柄 + 快照全收（进入编辑 / 进入端点或段拖拽手势 / 选中消失） */
  hide(): void {
    this.endpointHandles.hide();
    this.segmentHandles.hide();
    this.segmentSnapshot = null;
    this.segmentActiveSnapshot = null;
    this.endpointActiveSnapshot = null;
  }
}
