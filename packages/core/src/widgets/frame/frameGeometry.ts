/**
 * 容器控件几何单源（docs/04-widgets-and-diagrams/containers-and-frames.md）：标题带几何、标题可用宽、
 * 单行截断（入口名 truncateTitle，实现在 platform/textEngine/labelText）、命中区域
 * （标题带 ∪ 边框环）——全部纯函数，单测直测。
 * 纯模块（无 PIXI）：渲染 Vm / 标题编辑链 / 命中测试共用，不依赖 Vm 层。
 */
import { rectContainsPoint, type IPoint, type IRect } from '../../common/geometry';

// —— 常量（§3.1；标题带恒定 = 几何可预测，空标题不塌陷） ——

/** 顶部标题带高（世界 px，headerSide 'top'） */
export const FRAME_HEADER_TOP = 28;
/** 左侧表头列宽（世界 px，headerSide 'left' 行泳道） */
export const FRAME_HEADER_LEFT = 112;
/** 多泳道池表头 / 次级泳道表头列宽（docs/04-widgets-and-diagrams/bpmn.md；两列合计 176px） */
export const FRAME_POOL_HEADER_WIDTH = 88;
export const FRAME_LANE_HEADER_WIDTH = 88;
/** 泳道名单项上限（与 FrameSchema.lanes 的 z.string().max(64) 同源） */
export const FRAME_LANE_TITLE_MAX_CHARS = 64;
/** 标题左内边距（归属竖条起点） */
export const FRAME_PAD_X = 10;
/** 单表头容器标题左侧归属竖条（ownership spine）尺寸与间距 */
export const FRAME_HEADER_ACCENT_W = 3;
export const FRAME_HEADER_ACCENT_H = 12;
export const FRAME_HEADER_ACCENT_GAP = 6;
/** 标题文字左起偏移（左内边距 + 归属竖条 + 间距；渲染与编辑单源） */
export const FRAME_TITLE_INSET = FRAME_PAD_X + FRAME_HEADER_ACCENT_W + FRAME_HEADER_ACCENT_GAP;
/** 标题字号 */
export const FRAME_TITLE_FONT = 13;
/** 标题像素行高（单行 1.4 倍——编辑器 lineHeightPx 与渲染共用） */
export const FRAME_TITLE_LINE_HEIGHT = 18;
/** 边框命中环宽（屏幕 px，命中时按 vpScale 折算世界值） */
export const FRAME_HIT_EDGE = 8;
/** 折算后的世界值上限（防 0.05x 下环宽过大吃掉整块内部） */
export const FRAME_HIT_EDGE_MAX = 32;
/** 单击创建默认尺寸 */
export const FRAME_DEFAULT_SIZE = { width: 320, height: 220 };
/** 拖拽草稿 / resize 软下限（再低只退化不禁止） */
export const FRAME_MIN_SIZE = { width: 40, height: 40 };
export const FRAME_DEFAULT_COLOR = '#f8fafc';
export const FRAME_DEFAULT_BORDER = '#cbd5e1';
export const FRAME_DEFAULT_BORDER_DARK = '#475569';
/** 常规单表头容器圆角（多泳道 BPMN 池保持直角） */
export const FRAME_CORNER_RADIUS = 10;
/** 标题渲染/编辑退化阈值：低于此值带内放不下文字（§3.2 退化不抛错） */
export const FRAME_TITLE_MIN_SIZE = 24;

// —— 标题带几何（§3.2，局部系左上原点） ——

/** 标题带矩形：top = 整宽 × 28；left = 112 × 整高（带宽/列宽按整尺寸钳制，
 *  超小容器不会画出负尺寸带） */
export function frameHeaderRect(w: number, h: number, side: 'top' | 'left'): IRect {
  return side === 'top'
    ? { x: 0, y: 0, width: w, height: Math.min(FRAME_HEADER_TOP, h) }
    : { x: 0, y: 0, width: Math.min(FRAME_HEADER_LEFT, w), height: h };
}

/** 标题文字可用宽（top = w − INSET − PAD；left = 112 − INSET − PAD；下限 0） */
export function frameTitleWidth(w: number, h: number, side: 'top' | 'left'): number {
  void h;
  const usable = (side === 'top' ? w : FRAME_HEADER_LEFT) - FRAME_TITLE_INSET - FRAME_PAD_X;
  return Math.max(usable, 0);
}

/** 标题文字矩形（局部系）：归属竖条右侧起 + 垂直居中（left 侧同样垂直居中，
 *  不贴顶——§3.2）。供渲染定位与 plain 编辑器 getRect 共用 */
export function frameTitleRect(w: number, h: number, side: 'top' | 'left'): IRect {
  const band = frameHeaderRect(w, h, side);
  const lineH = Math.min(FRAME_TITLE_LINE_HEIGHT, band.height);
  return {
    x: band.x + FRAME_TITLE_INSET,
    y: band.y + (band.height - lineH) / 2,
    width: frameTitleWidth(w, h, side),
    height: lineH,
  };
}

// —— 多泳道布局（docs/04-widgets-and-diagrams/bpmn.md、docs/04-widgets-and-diagrams/containers-and-frames.md）——
// left = 横向行泳道（池表头列 + 泳道表头列，沿高度分道）；
// top = 纵向列泳道（池表头带 + 泳道表头带，沿宽度分道）。两道以上才生效。

export interface IFrameLaneRect {
  index: number;
  title: string;
  headerRect: IRect;
  titleRect: IRect;
  bodyRect: IRect;
}

export interface IFrameLaneLayout {
  side: 'top' | 'left';
  poolHeaderRect: IRect;
  poolTitleRect: IRect;
  /** 泳道表头带：left = 全高列（池列右侧）；top = 全宽行（池带下方 28..56）——命中区域用 */
  laneHeaderBandRect: IRect;
  /** left 语义保留：泳道表头列起点/宽（top 恒 0） */
  laneHeaderX: number;
  laneHeaderWidth: number;
  /** 表头之外的内容区（Quick-Add 越界判定 / 自动扩容单源） */
  contentRect: IRect;
  laneRects: IFrameLaneRect[];
  /** left：水平分隔线 y（top 恒空） */
  dividerYs: number[];
  /** top：竖直分隔线 x（自表头带底贯通到底；left 恒空） */
  dividerXs: number[];
  /** 每道沿生长轴的像素跨度（left = 高 / top = 宽） */
  laneSpans: number[];
}

/** 比例表是否可用于 count 道：长度一致且全为正有限数（否则回退均分） */
export function frameLaneRatiosValid(
  ratios: readonly number[] | undefined,
  count: number,
): ratios is readonly number[] {
  if (!ratios || ratios.length !== count) return false;
  return ratios.every((r) => Number.isFinite(r) && r > 0);
}

/** 比例表同值（VM 快路径 / Service 同值守卫）：长度一致 + 1e-6 容差 */
export function frameLaneRatiosEqual(
  a: readonly number[] | undefined,
  b: readonly number[] | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((v, i) => Math.abs(v - b[i]!) <= 1e-6);
}

/** 各道内部边界（不含 0 与 total）：比例合法按归一化权重；缺省**逐字节沿用** total*i/count
 *  （无 laneRatios 的存量快照渲染必须逐像素一致） */
function laneBoundaries(
  total: number,
  count: number,
  ratios: readonly number[] | undefined,
): number[] {
  const out: number[] = [];
  if (!frameLaneRatiosValid(ratios, count)) {
    for (let i = 1; i < count; i++) out.push((total * i) / count);
    return out;
  }
  const sum = ratios.reduce((acc, r) => acc + r, 0);
  let cum = 0;
  for (let i = 0; i < count - 1; i++) {
    cum += ratios[i]!;
    out.push((total * cum) / sum);
  }
  return out;
}

/** 边界 → 相邻跨度（总长守恒） */
function spansOf(boundaries: readonly number[], total: number): number[] {
  const edges = [0, ...boundaries, total];
  const out: number[] = [];
  for (let i = 0; i + 1 < edges.length; i++) out.push(edges[i + 1]! - edges[i]!);
  return out;
}

/** 横向行泳道（headerSide 'left'）：双列水平表头 + 沿高度分道 */
function leftLaneLayout(
  width: number,
  height: number,
  lanes: readonly string[],
  ratios: readonly number[] | undefined,
): IFrameLaneLayout {
  const poolWidth = Math.min(FRAME_POOL_HEADER_WIDTH, width);
  const poolHeaderRect: IRect = { x: 0, y: 0, width: poolWidth, height };
  const poolLineH = Math.min(FRAME_TITLE_LINE_HEIGHT, height);
  const poolTitleRect: IRect = {
    x: Math.min(FRAME_PAD_X, poolWidth),
    y: (height - poolLineH) / 2,
    width: Math.max(poolWidth - FRAME_PAD_X * 2, 0),
    height: poolLineH,
  };
  const laneHeaderX = poolWidth;
  const laneHeaderWidth = Math.min(FRAME_LANE_HEADER_WIDTH, Math.max(0, width - laneHeaderX));
  const boundaries = laneBoundaries(height, lanes.length, ratios);
  const spans = spansOf(boundaries, height);
  const tops = [0, ...boundaries];
  const laneRects: IFrameLaneRect[] = lanes.map((title, i) => {
    const top = tops[i]!;
    const laneH = spans[i]!;
    const lineH = Math.min(FRAME_TITLE_LINE_HEIGHT, laneH);
    return {
      index: i,
      title,
      headerRect: { x: laneHeaderX, y: top, width: laneHeaderWidth, height: laneH },
      titleRect: {
        x: Math.min(laneHeaderX + FRAME_PAD_X, laneHeaderX + laneHeaderWidth),
        y: top + (laneH - lineH) / 2,
        width: Math.max(laneHeaderWidth - FRAME_PAD_X * 2, 0),
        height: lineH,
      },
      bodyRect: {
        x: laneHeaderX + laneHeaderWidth,
        y: top,
        width: Math.max(0, width - laneHeaderX - laneHeaderWidth),
        height: laneH,
      },
    };
  });
  const contentX = laneHeaderX + laneHeaderWidth;
  return {
    side: 'left',
    poolHeaderRect,
    poolTitleRect,
    laneHeaderBandRect: { x: laneHeaderX, y: 0, width: laneHeaderWidth, height },
    laneHeaderX,
    laneHeaderWidth,
    contentRect: { x: contentX, y: 0, width: Math.max(0, width - contentX), height },
    laneRects,
    dividerYs: boundaries,
    dividerXs: [],
    laneSpans: spans,
  };
}

/** 纵向列泳道（headerSide 'top'）：顶部池表头带 28 + 泳道表头带 28 + 沿宽度分道 */
function topLaneLayout(
  width: number,
  height: number,
  lanes: readonly string[],
  ratios: readonly number[] | undefined,
): IFrameLaneLayout {
  const poolBand = Math.min(FRAME_HEADER_TOP, height);
  const laneBand = Math.min(FRAME_HEADER_TOP, Math.max(0, height - poolBand));
  const poolHeaderRect: IRect = { x: 0, y: 0, width, height: poolBand };
  const poolLineH = Math.min(FRAME_TITLE_LINE_HEIGHT, poolBand);
  const poolTitleRect: IRect = {
    x: Math.min(FRAME_PAD_X, width),
    y: (poolBand - poolLineH) / 2,
    width: Math.max(width - FRAME_PAD_X * 2, 0),
    height: poolLineH,
  };
  const laneHeaderBandRect: IRect = { x: 0, y: poolBand, width, height: laneBand };
  const boundaries = laneBoundaries(width, lanes.length, ratios);
  const spans = spansOf(boundaries, width);
  const lefts = [0, ...boundaries];
  const bodyY = poolBand + laneBand;
  const bodyH = Math.max(0, height - bodyY);
  const titleLineH = Math.min(FRAME_TITLE_LINE_HEIGHT, laneBand);
  const laneRects: IFrameLaneRect[] = lanes.map((title, i) => {
    const x0 = lefts[i]!;
    const spanW = spans[i]!;
    return {
      index: i,
      title,
      headerRect: { x: x0, y: poolBand, width: spanW, height: laneBand },
      titleRect: {
        x: Math.min(x0 + FRAME_PAD_X, x0 + spanW),
        y: poolBand + (laneBand - titleLineH) / 2,
        width: Math.max(spanW - FRAME_PAD_X * 2, 0),
        height: titleLineH,
      },
      bodyRect: { x: x0, y: bodyY, width: spanW, height: bodyH },
    };
  });
  return {
    side: 'top',
    poolHeaderRect,
    poolTitleRect,
    laneHeaderBandRect,
    laneHeaderX: 0,
    laneHeaderWidth: 0,
    contentRect: { x: 0, y: bodyY, width, height: bodyH },
    laneRects,
    dividerYs: [],
    dividerXs: boundaries,
    laneSpans: spans,
  };
}

/** 泳道布局单源：≥2 道时双态都生效（left = 行泳道 / top = 列泳道）；尺寸按容器宽高钳制不出负值 */
export function frameLaneLayout(
  width: number,
  height: number,
  side: 'top' | 'left',
  lanes: readonly string[] | undefined,
  laneRatios?: readonly number[],
): IFrameLaneLayout | null {
  if (!lanes || lanes.length < 2) return null;
  const ratios = frameLaneRatiosValid(laneRatios, lanes.length) ? laneRatios : undefined;
  return side === 'left'
    ? leftLaneLayout(width, height, lanes, ratios)
    : topLaneLayout(width, height, lanes, ratios);
}

/** 命中某条泳道表头（局部系）：返回索引；池表头 / 内容区返回 null。
 *  沿道轴的边界按半开区间归下一道（最后一道闭区间） */
export function hitFrameLaneHeader(
  localPt: IPoint,
  width: number,
  height: number,
  side: 'top' | 'left',
  lanes: readonly string[] | undefined,
  laneRatios?: readonly number[],
): number | null {
  const layout = frameLaneLayout(width, height, side, lanes, laneRatios);
  if (!layout) return null;
  for (const lane of layout.laneRects) {
    const r = lane.headerRect;
    const last = lane.index === layout.laneRects.length - 1;
    if (layout.side === 'left') {
      if (
        localPt.x >= r.x &&
        localPt.x <= r.x + r.width &&
        localPt.y >= r.y &&
        (last ? localPt.y <= r.y + r.height : localPt.y < r.y + r.height)
      ) {
        return lane.index;
      }
    } else if (
      localPt.y >= r.y &&
      localPt.y <= r.y + r.height &&
      localPt.x >= r.x &&
      (last ? localPt.x <= r.x + r.width : localPt.x < r.x + r.width)
    ) {
      return lane.index;
    }
  }
  return null;
}

/** ActionBar 泳道数 → lanes 数组：1 清空；2..8 保留旧名、缺省补「泳道 N」 */
export function resizeFrameLanes(
  current: readonly string[] | undefined,
  count: number,
): string[] | undefined {
  if (!Number.isFinite(count)) return current ? [...current] : undefined;
  const n = Math.min(8, Math.max(0, Math.trunc(count)));
  if (n <= 1) return undefined;
  const out = [...(current ?? [])].slice(0, n);
  while (out.length < n) out.push(`泳道 ${out.length + 1}`);
  return out;
}

/** 逐项浅比较（VM 快速路径 / Service 同值跳过） */
export function frameLanesEqual(
  a: readonly string[] | undefined,
  b: readonly string[] | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

// —— 单行截断（§3.2：同 SYMBOL 标签口径——二分最长前缀 + 省略号） ——
// 实现上提 platform/textEngine/labelText（SYMBOL / FRAME / LIFELINE 共用同一算法）；
// 本文件保留 truncateTitle 名字——frameVm 与单测的导入路径不变。超出可用宽时按
// 字素二分找最长前缀 + '…'；连省略号都放不下返回 '…'（由调用方的最小宽度兜底）。
// measure 注入（canvas 测宽单源）
export { truncateWithEllipsis as truncateTitle } from '../../platform/textEngine/labelText';

// —— 命中区域（§3.3：标题带 ∪ 边框环，内部空白不命中） ——

/**
 * 容器命中 = 标题带 ∪ 边框环（不含内部空白）。edgeWorld 由调用方按
 * `clamp(FRAME_HIT_EDGE / vpScale, FRAME_HIT_EDGE, FRAME_HIT_EDGE_MAX)` 现算
 * （缩放随时变，不缓存）。边框环在任一边尺寸不足两倍环宽时退化为整块命中
 * （超小容器必须仍抓得住，不能处处漏）。
 */
export function frameHitTest(
  p: IPoint,
  rect: IRect,
  side: 'top' | 'left',
  edgeWorld: number,
  lanes?: readonly string[],
): boolean {
  if (rectContainsPoint(rect, p)) {
    const layout = frameLaneLayout(rect.width, rect.height, side, lanes);
    if (layout) {
      // 多泳道：池表头 ∪ 泳道表头带都算抓取把手（left = 双列全高；top = 28 + 28 双带）；
      // 内容区空白仍穿透
      const poolAt = {
        x: rect.x + layout.poolHeaderRect.x,
        y: rect.y + layout.poolHeaderRect.y,
        width: layout.poolHeaderRect.width,
        height: layout.poolHeaderRect.height,
      };
      if (rectContainsPoint(poolAt, p)) return true;
      const laneAt = {
        x: rect.x + layout.laneHeaderBandRect.x,
        y: rect.y + layout.laneHeaderBandRect.y,
        width: layout.laneHeaderBandRect.width,
        height: layout.laneHeaderBandRect.height,
      };
      if (rectContainsPoint(laneAt, p)) return true;
    } else {
      // 单泳道：标题带（天然抓取把手）；band 是局部系，平移到 rect 原点
      const band = frameHeaderRect(rect.width, rect.height, side);
      const bandAt = {
        x: rect.x + band.x,
        y: rect.y + band.y,
        width: band.width,
        height: band.height,
      };
      if (rectContainsPoint(bandAt, p)) return true;
    }
    // 边框环：在 rect 内且不在内缩矩形内；任一边放不下两倍环宽 = 整块算环
    const insetW = rect.width - edgeWorld * 2;
    const insetH = rect.height - edgeWorld * 2;
    if (insetW <= 0 || insetH <= 0) return true;
    const inner: IRect = {
      x: rect.x + edgeWorld,
      y: rect.y + edgeWorld,
      width: insetW,
      height: insetH,
    };
    return !rectContainsPoint(inner, p);
  }
  return false;
}
