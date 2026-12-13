import { rectContainsPoint, type IPoint, type IRect } from '../../common/geometry';
import type { FrameData } from '../../types';
import {
  FRAME_DEFAULT_COLOR,
  FRAME_HEADER_LEFT,
  FRAME_HEADER_TOP,
  FRAME_MIN_SIZE,
  frameLaneLayout,
  resizeFrameLanes,
} from './frameGeometry';

/**
 * 泳道几何与交互纯逻辑（docs/04-widgets-and-diagrams/containers-and-frames.md、docs/04-widgets-and-diagrams/bpmn.md）：
 * 无损增删泳道、比例归一、分隔线拖拽数学、内容区/自动扩容、并列池几何与画布内浮层的按钮/分隔线布局。
 * 全部无状态纯函数（输入 `FrameData & IRect` 或显式数值），渲染 / Service / 浮层三处共用同一份事实。
 */

/** 泳道上限（与 FrameSchema.lanes / laneRatios 的 .max(8) 同源） */
export const FRAME_MAX_LANES = 8;
/** 每道最小跨度（世界 px）：分隔线拖拽夹紧值 */
export const FRAME_MIN_LANE_SPAN = 48;
/** 画布内浮层按钮边长 / 离容器边间隙（屏幕 px） */
export const FRAME_LANE_BUTTON_SIZE = 20;
export const FRAME_LANE_BUTTON_GAP = 12;
/** 分隔线悬停容差（屏幕 px） */
export const FRAME_LANE_DIVIDER_TOL = 6;
/** 分隔线命中带避开容器首/末贴边带的宽度（屏幕 px；RectEditor 边热区外沿 ≤5px） */
export const FRAME_LANE_EDGE_GUARD = 10;
/** 并列池间距（世界 px） */
export const FRAME_SIBLING_GAP = 24;
/** 容器内 Quick-Add 越界时留的内边距（世界 px） */
export const FRAME_QUICK_ADD_PAD = 24;

type FrameLike = FrameData & IRect;
type FramePatch = Partial<FrameData & IRect>;

/** 泳道朝向：'left' = 横向行泳道（沿高度生长）/ 'top' = 纵向列泳道（沿宽度生长） */
export function frameLaneSideOf(data: Pick<FrameData, 'headerSide'>): 'top' | 'left' {
  return data.headerSide ?? 'top';
}

/** 生长轴总量：left = 高度 / top = 宽度 */
export function frameLaneExtentOf(data: FrameLike): number {
  return frameLaneSideOf(data) === 'left' ? data.height : data.width;
}

/** 当前各道像素跨度（无 lanes 或单道 = [生长轴总量]） */
export function laneSpansOf(data: FrameLike): number[] {
  const lanes = data.lanes;
  if (!lanes || lanes.length < 2) return [frameLaneExtentOf(data)];
  const layout = frameLaneLayout(
    data.width,
    data.height,
    frameLaneSideOf(data),
    lanes,
    data.laneRatios,
  );
  return layout ? [...layout.laneSpans] : [frameLaneExtentOf(data)];
}

/** 新道跨度：无泳道时 left = max(120, round(高×0.5)) / top = 220；已有 k≥2 道 = 最后一道跨度（下限 120） */
export function nextLaneSpan(data: FrameLike): number {
  const lanes = data.lanes;
  if (!lanes || lanes.length < 2) {
    return frameLaneSideOf(data) === 'left' ? Math.max(120, Math.round(data.height * 0.5)) : 220;
  }
  const spans = laneSpansOf(data);
  return Math.max(120, spans[spans.length - 1] ?? 0);
}

/** 像素跨度 → 写入用比例（像素跨度即权重：渲染按总和归一化；≥1 满足 .positive()） */
export function ratiosFromSpans(spans: readonly number[]): number[] {
  return spans.map((s) => Math.max(1, Math.round(s * 100) / 100));
}

/**
 * 追加一条并行泳道（无损）：既有各道像素跨度/分隔线一像素不动，新道落在原有范围之外，
 * 容器沿生长轴 +新跨度。到达 8 道返回 null。
 */
export function appendLanePatch(data: FrameLike): FramePatch | null {
  const current = data.lanes?.length ?? 0;
  if (current >= FRAME_MAX_LANES) return null;
  const target = current < 2 ? 2 : current + 1;
  const lanes = resizeFrameLanes(data.lanes, target);
  if (!lanes) return null;
  const spans = laneSpansOf(data);
  const next = nextLaneSpan(data);
  const patch: FramePatch = { lanes, laneRatios: ratiosFromSpans([...spans, next]) };
  if (frameLaneSideOf(data) === 'left') patch.height = data.height + next;
  else patch.width = data.width + next;
  return patch;
}

/**
 * 泳道数切换（无损）：
 * - 增长：逐道 append（既有道像素跨度不动、容器撑大）；
 * - 相等：null（零写）；
 * - 缩减：截断 lanes 并清 laneRatios（容器尺寸保持不变，剩余道重新等分）；
 * - ≤1：清空 lanes（有比例时同写 undefined）。
 */
export function resizeLaneCountPatch(data: FrameLike, count: number): FramePatch | null {
  if (!Number.isFinite(count)) return null;
  const target = Math.min(FRAME_MAX_LANES, Math.max(0, Math.trunc(count)));
  const current = (data.lanes?.length ?? 0) < 2 ? 1 : data.lanes!.length;
  if (target === current) return null;
  if (target <= 1) {
    if (!data.lanes && data.laneRatios === undefined) return null;
    const patch: FramePatch = { lanes: undefined };
    if (data.laneRatios !== undefined) patch.laneRatios = undefined;
    return patch;
  }
  if (target > current) {
    const virtual: FrameLike = { ...data };
    let patch: FramePatch | null = null;
    for (let i = current; i < target; i++) {
      const step = appendLanePatch(virtual);
      if (!step) break;
      Object.assign(virtual, step);
      patch = { ...(patch ?? {}), ...step };
    }
    return patch;
  }
  const lanes = resizeFrameLanes(data.lanes, target);
  const patch: FramePatch = { lanes };
  if (data.laneRatios !== undefined) patch.laneRatios = undefined;
  return patch;
}

/** 等分泳道（高度/宽度）：清 laneRatios 即回落到等分；无比例时零写 */
export function equalizePatch(data: Pick<FrameData, 'laneRatios'>): FramePatch | null {
  return data.laneRatios === undefined ? null : { laneRatios: undefined };
}

/**
 * 分隔线拖拽：只调整相邻两道 `dividerIndex-1` 与 `dividerIndex` 的跨度分配，其余道原样。
 * delta > 0 = 分隔线沿生长轴正向移动（上一道变长、下一道变短）；两向都钳到 minSpan。
 * 返回新跨度；无法满足两侧下限或位移为 0 时返回 null。
 */
export function dragLaneDivider(
  spans: readonly number[],
  dividerIndex: number,
  delta: number,
  minSpan = FRAME_MIN_LANE_SPAN,
): number[] | null {
  if (dividerIndex < 1 || dividerIndex >= spans.length) return null;
  const before = spans[dividerIndex - 1]!;
  const after = spans[dividerIndex]!;
  if (before + after < minSpan * 2) return null; // 两道放不下各自下限
  const moved = Math.min(Math.max(delta, minSpan - before), after - minSpan);
  if (!Number.isFinite(moved) || moved === 0) return null;
  const out = [...spans];
  out[dividerIndex - 1] = before + moved;
  out[dividerIndex] = after - moved;
  return out;
}

/** 内容区（世界坐标）：多泳道取布局的 contentRect，单道按 112/28 表头扣减 */
export function contentRectOf(data: FrameLike): IRect {
  const side = frameLaneSideOf(data);
  const lanes = data.lanes;
  const layout =
    lanes && lanes.length >= 2
      ? frameLaneLayout(data.width, data.height, side, lanes, data.laneRatios)
      : null;
  if (layout) {
    return {
      x: data.x + layout.contentRect.x,
      y: data.y + layout.contentRect.y,
      width: layout.contentRect.width,
      height: layout.contentRect.height,
    };
  }
  const bandW = side === 'left' ? Math.min(FRAME_HEADER_LEFT, data.width) : 0;
  const bandH = side === 'top' ? Math.min(FRAME_HEADER_TOP, data.height) : 0;
  return {
    x: data.x + bandW,
    y: data.y + bandH,
    width: Math.max(0, data.width - bandW),
    height: Math.max(0, data.height - bandH),
  };
}

/**
 * 容器内 Quick-Add 自动扩容：子件矩形（外扩 pad）超出内容区时向外扩张容器，
 * 多泳道按既有各道绝对像素位置重算 laneRatios——沿生长轴**只撑首/末道**，
 * 其余分隔线世界坐标不变。未越界/无变化返回 null。
 */
export function expandFrameToFit(
  data: FrameLike,
  childRect: IRect,
  pad = FRAME_QUICK_ADD_PAD,
): FramePatch | null {
  const content = contentRectOf(data);
  const dl = Math.max(0, content.x - (childRect.x - pad));
  const dt = Math.max(0, content.y - (childRect.y - pad));
  const dr = Math.max(0, childRect.x + childRect.width + pad - (content.x + content.width));
  const db = Math.max(0, childRect.y + childRect.height + pad - (content.y + content.height));
  if (dl === 0 && dt === 0 && dr === 0 && db === 0) return null;
  const width = Math.max(FRAME_MIN_SIZE.width, data.width + dl + dr);
  const height = Math.max(FRAME_MIN_SIZE.height, data.height + dt + db);
  const patch: FramePatch = {};
  if (dl > 0) patch.x = data.x - dl;
  if (dt > 0) patch.y = data.y - dt;
  if (width !== data.width) patch.width = width;
  if (height !== data.height) patch.height = height;
  const lanes = data.lanes;
  if (lanes && lanes.length >= 2) {
    // 只有生长轴上的扩张会改变各道跨度（正交方向的扩张不动分隔线，零写比例）
    const side = frameLaneSideOf(data);
    const growthChanged = side === 'left' ? dt > 0 || db > 0 : dl > 0 || dr > 0;
    if (growthChanged) {
      const spans = laneSpansOf(data);
      if (side === 'left') {
        if (dt > 0) spans[0] = spans[0]! + dt;
        if (db > 0) spans[spans.length - 1] = spans[spans.length - 1]! + db;
      } else {
        if (dl > 0) spans[0] = spans[0]! + dl;
        if (dr > 0) spans[spans.length - 1] = spans[spans.length - 1]! + dr;
      }
      patch.laneRatios = ratiosFromSpans(spans);
    }
  }
  return patch;
}

/** 并列池落点：left 池在右侧 +24；top 池在下方 +24（同宽高） */
export function siblingFrameRect(data: FrameLike): IRect {
  return frameLaneSideOf(data) === 'left'
    ? {
        x: data.x + data.width + FRAME_SIBLING_GAP,
        y: data.y,
        width: data.width,
        height: data.height,
      }
    : {
        x: data.x,
        y: data.y + data.height + FRAME_SIBLING_GAP,
        width: data.width,
        height: data.height,
      };
}

/** 并列池样式/结构：与源池同表头朝向、同泳道结构与比例、同底色/边框/标题 */
export function siblingFrameData(data: FrameLike): Partial<FrameData> {
  const out: Partial<FrameData> = {
    title: data.title,
    color: data.color,
    borderStyle: data.borderStyle,
    headerSide: data.headerSide,
  };
  if (data.fill !== undefined) out.fill = data.fill;
  if (data.borderColor !== undefined) out.borderColor = data.borderColor;
  if (data.borderWidth !== undefined) out.borderWidth = data.borderWidth;
  if (data.titleColor !== undefined) out.titleColor = data.titleColor;
  if (data.lanes) out.lanes = [...data.lanes];
  if (data.laneRatios) out.laneRatios = [...data.laneRatios];
  return out;
}

/** 容器补丁拆分：x/y/width/height 必须走 `updateRect`（`update` 会按 RECT_KEYS 过滤几何键） */
export function splitFramePatch(patch: Partial<FrameData & IRect>): {
  geometry: Partial<IRect>;
  fields: Record<string, unknown>;
} {
  const geometry: Partial<IRect> = {};
  const fields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'x' || k === 'y' || k === 'width' || k === 'height') geometry[k] = v as number;
    else fields[k] = v;
  }
  return { geometry, fields };
}

/** 并列池的 engine.add 载荷（含样式缺省兜底与几何）——Service 只负责建件与收口 */
export function siblingFrameAddPayload(
  data: FrameLike,
  id: string,
  zOrder: string,
): Record<string, unknown> {
  const rect = siblingFrameRect(data);
  const style = siblingFrameData(data);
  const { color = FRAME_DEFAULT_COLOR, borderStyle = 'solid', ...rest } = style;
  return {
    id,
    type: 'FRAME',
    zOrder,
    color,
    borderStyle,
    ...rest,
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
  };
}

/** 画布内浮层布局（世界坐标）：两个 `+` 按钮 + 可命中的分隔线带 */
export interface IFrameLaneOverlayLayout {
  appendButton: IRect | null;
  siblingButton: IRect;
  dividers: Array<{ index: number; rect: IRect }>;
}

export type FrameLaneOverlayHit =
  { kind: 'append' } | { kind: 'sibling' } | { kind: 'divider'; index: number } | null;

/** 浮层几何单源（hover / 手势命中 / 绘制共用）：尺寸屏幕恒定，位置贴容器外侧 */
export function frameLaneOverlayLayout(data: FrameLike, scale = 1): IFrameLaneOverlayLayout {
  const s = scale || 1;
  const size = FRAME_LANE_BUTTON_SIZE / s;
  const gap = FRAME_LANE_BUTTON_GAP / s;
  const tol = FRAME_LANE_DIVIDER_TOL / s;
  const guard = FRAME_LANE_EDGE_GUARD / s;
  const side = frameLaneSideOf(data);
  const lanes = data.lanes;
  const layout =
    lanes && lanes.length >= 2
      ? frameLaneLayout(data.width, data.height, side, lanes, data.laneRatios)
      : null;
  const square = (cx: number, cy: number): IRect => ({
    x: cx - size / 2,
    y: cy - size / 2,
    width: size,
    height: size,
  });
  let appendButton: IRect | null = null;
  let siblingButton: IRect;
  if (side === 'left') {
    const headerCx = layout
      ? data.x + layout.laneHeaderX + layout.laneHeaderWidth / 2
      : data.x + Math.min(FRAME_HEADER_LEFT, data.width) / 2;
    appendButton = square(headerCx, data.y + data.height + gap + size / 2);
    siblingButton = square(data.x + data.width + gap + size / 2, data.y + data.height / 2);
  } else {
    const headerCy = layout
      ? data.y + layout.laneHeaderBandRect.y + layout.laneHeaderBandRect.height / 2
      : data.y + Math.min(FRAME_HEADER_TOP, data.height) / 2;
    appendButton = square(data.x + data.width + gap + size / 2, headerCy);
    siblingButton = square(data.x + data.width / 2, data.y + data.height + gap + size / 2);
  }
  const count = lanes?.length ?? 1;
  if (count >= FRAME_MAX_LANES) appendButton = null;
  const dividers: Array<{ index: number; rect: IRect }> = [];
  if (layout) {
    if (side === 'left') {
      for (let i = 1; i < layout.dividerYs.length + 1; i++) {
        const y = data.y + layout.dividerYs[i - 1]!;
        if (y - data.y < guard || data.y + data.height - y < guard) continue;
        dividers.push({
          index: i,
          rect: {
            x: data.x + layout.laneHeaderX,
            y: y - tol,
            width: Math.max(0, data.width - layout.laneHeaderX),
            height: tol * 2,
          },
        });
      }
    } else {
      for (let i = 1; i < layout.dividerXs.length + 1; i++) {
        const x = data.x + layout.dividerXs[i - 1]!;
        if (x - data.x < guard || data.x + data.width - x < guard) continue;
        dividers.push({
          index: i,
          rect: {
            x: x - tol,
            y: data.y + layout.poolHeaderRect.height,
            width: tol * 2,
            height: Math.max(0, data.height - layout.poolHeaderRect.height),
          },
        });
      }
    }
  }
  return { appendButton, siblingButton, dividers };
}

/** 浮层命中（按钮优先于分隔线；未命中返回 null 交回既有手势链） */
export function hitLaneOverlay(
  world: IPoint,
  layout: IFrameLaneOverlayLayout,
): FrameLaneOverlayHit {
  if (layout.appendButton && rectContainsPoint(layout.appendButton, world))
    return { kind: 'append' };
  if (rectContainsPoint(layout.siblingButton, world)) return { kind: 'sibling' };
  for (const d of layout.dividers) {
    if (rectContainsPoint(d.rect, world)) return { kind: 'divider', index: d.index };
  }
  return null;
}
