/**
 * 容器控件几何单源（docs/04-widgets-and-diagrams/containers-and-frames.md）：标题带几何、标题可用宽、
 * 单行截断（入口名 truncateTitle，实现在 platform/textEngine/labelText）、命中区域
 * （标题带 ∪ 边框环）——全部纯函数，单测直测。
 * 纯模块（无 PIXI）：渲染 Vm / 标题编辑链 / 命中测试共用，不依赖 Vm 层。
 */
import type { IPoint, IRect } from '../../common/geometry';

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
/** 标题左内边距（渲染与编辑同源） */
export const FRAME_PAD_X = 10;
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
export const FRAME_DEFAULT_COLOR = '#ffffff';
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

/** 标题文字可用宽（top = w − 2×PAD；left = 112 − 2×PAD；下限 0） */
export function frameTitleWidth(w: number, h: number, side: 'top' | 'left'): number {
  void h;
  const usable = (side === 'top' ? w : FRAME_HEADER_LEFT) - FRAME_PAD_X * 2;
  return Math.max(usable, 0);
}

/** 标题文字矩形（局部系）：带内左侧内边距 + 垂直居中（left 侧同样垂直居中，
 *  不贴顶——§3.2）。供渲染定位与 plain 编辑器 getRect 共用 */
export function frameTitleRect(w: number, h: number, side: 'top' | 'left'): IRect {
  const band = frameHeaderRect(w, h, side);
  const lineH = Math.min(FRAME_TITLE_LINE_HEIGHT, band.height);
  return {
    x: band.x + FRAME_PAD_X,
    y: band.y + (band.height - lineH) / 2,
    width: frameTitleWidth(w, h, side),
    height: lineH,
  };
}

// —— 多泳道布局（docs/04-widgets-and-diagrams/bpmn.md）：池表头 + 次级泳道表头双列 ——

export interface IFrameLaneRect {
  index: number;
  title: string;
  headerRect: IRect;
  titleRect: IRect;
  bodyRect: IRect;
}

export interface IFrameLaneLayout {
  poolHeaderRect: IRect;
  poolTitleRect: IRect;
  laneHeaderX: number;
  laneHeaderWidth: number;
  laneRects: IFrameLaneRect[];
  dividerYs: number[];
}

/** 泳道布局单源：仅 left 且 ≥2 道生效；全部尺寸按容器宽高钳制（不出负值） */
export function frameLaneLayout(
  width: number,
  height: number,
  side: 'top' | 'left',
  lanes: readonly string[] | undefined,
): IFrameLaneLayout | null {
  if (side !== 'left' || !lanes || lanes.length < 2) return null;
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
  const laneRects: IFrameLaneRect[] = [];
  const dividerYs: number[] = [];
  for (let i = 0; i < lanes.length; i++) {
    const top = (height * i) / lanes.length;
    const bottom = (height * (i + 1)) / lanes.length;
    const laneH = bottom - top;
    const lineH = Math.min(FRAME_TITLE_LINE_HEIGHT, laneH);
    laneRects.push({
      index: i,
      title: lanes[i]!,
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
    });
    if (i > 0) dividerYs.push(top);
  }
  return { poolHeaderRect, poolTitleRect, laneHeaderX, laneHeaderWidth, laneRects, dividerYs };
}

/** 命中某条泳道表头（局部系）：返回索引；pool / body / top 返回 null */
export function hitFrameLaneHeader(
  localPt: IPoint,
  width: number,
  height: number,
  side: 'top' | 'left',
  lanes: readonly string[] | undefined,
): number | null {
  const layout = frameLaneLayout(width, height, side, lanes);
  if (!layout) return null;
  for (const lane of layout.laneRects) {
    const r = lane.headerRect;
    const last = lane.index === layout.laneRects.length - 1;
    if (
      localPt.x >= r.x &&
      localPt.x <= r.x + r.width &&
      localPt.y >= r.y &&
      (last ? localPt.y <= r.y + r.height : localPt.y < r.y + r.height)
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

function rectContains(r: IRect, p: IPoint): boolean {
  return p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
}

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
  if (rectContains(rect, p)) {
    const layout = frameLaneLayout(rect.width, rect.height, side, lanes);
    if (layout) {
      // 多泳道：池标题带 ∪ 泳道表头带（整高）都算抓取把手；body 空白仍穿透
      const poolAt = {
        x: rect.x + layout.poolHeaderRect.x,
        y: rect.y + layout.poolHeaderRect.y,
        width: layout.poolHeaderRect.width,
        height: layout.poolHeaderRect.height,
      };
      if (rectContains(poolAt, p)) return true;
      if (layout.laneHeaderWidth > 0) {
        const laneAt = {
          x: rect.x + layout.laneHeaderX,
          y: rect.y,
          width: layout.laneHeaderWidth,
          height: rect.height,
        };
        if (rectContains(laneAt, p)) return true;
      }
    } else {
      // 单泳道：标题带（天然抓取把手）；band 是局部系，平移到 rect 原点
      const band = frameHeaderRect(rect.width, rect.height, side);
      const bandAt = {
        x: rect.x + band.x,
        y: rect.y + band.y,
        width: band.width,
        height: band.height,
      };
      if (rectContains(bandAt, p)) return true;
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
    return !rectContains(inner, p);
  }
  return false;
}
