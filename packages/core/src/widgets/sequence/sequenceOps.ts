/**
 * 激活条几何与绑定判定（docs/04-widgets-and-diagrams/sequence-diagram.md）：常量、
 * 落点绑定判定、创建落点、锁宽缩放整形——全部纯函数，单测直测。纯模块（无 PIXI）：
 * 创建手势 / VM / SequenceService 的绑定写入共用。
 */
import type { IRect } from '../../common/geometry';
import type { IAxisAnchor, ResizeDir } from '../../types/base';

// —— 常量（§3.4） ——

/** 恒定宽度（世界 px）：任何缩放路径落库不变（S6） */
export const ACTIVATION_WIDTH = 10;
/** 高度下限 */
export const ACTIVATION_MIN_HEIGHT = 16;
/** 单击创建时向下延伸的长度 */
export const ACTIVATION_DEFAULT_DROP = 80;
/** 绑定判定的中心线容差（世界 px） */
export const ACTIVATION_BIND_TOL = 6;
/** 条身点击判定外扩（世界 px）：恒宽 10 的细条在低缩放下难点中 */
export const ACTIVATION_HIT_PAD = 2;
/** 浅色填充 / 描边（#333333 对 #ffffff ≈ 12.6:1）；深色由 VM 使用暗面与主题墨色 */
export const ACTIVATION_FILL = '#ffffff';
export const ACTIVATION_BORDER = '#333333';
export const ACTIVATION_DARK_FILL = '#2f2f3a';

/** 落点绑定判定（§5.1）：条中心线在容差内贴合某条生命线的轴，且与轴段有纵向
 *  重叠。hosts 由调用方按命中优先级排好（zOrder 降序）——多条命中取首个；无命中
 *  返回 undefined。纵向重叠按闭合区间判（端点相接算重叠，与条边让位的覆盖口径一致） */
export function resolveActivationHost(
  bar: IRect,
  hosts: ReadonlyArray<{ id: string; axis: IAxisAnchor }>,
): string | undefined {
  const cx = bar.x + bar.width / 2;
  for (const { id, axis } of hosts) {
    if (Math.abs(cx - axis.x) > ACTIVATION_BIND_TOL) continue;
    if (bar.y + bar.height < axis.top || bar.y > axis.bottom) continue;
    return id;
  }
  return undefined;
}

/** 绑定落库的判定结果（§5.1）。调用方按模型写入口拆开：绑定走 update({ lifelineId })
 *  （undefined = 删键），归中走 updateRect({ x })——update 会丢弃几何键 */
export interface IActivationBind {
  lifelineId?: string | undefined;
  x?: number;
}

/** 绑定落库判定：无命中且当前有绑定 → 解绑；命中且已绑定在该宿主 → 只在偏离
 *  中心时归中；命中别的宿主 → 换绑并归中。返回 null = 无需写入（同值零写） */
export function activationBind(
  rect: IRect,
  hit: { id: string; axis: IAxisAnchor } | undefined,
  current: string | undefined,
): IActivationBind | null {
  if (!hit) return current === undefined ? null : { lifelineId: undefined };
  const x = hit.axis.x - ACTIVATION_WIDTH / 2;
  return hit.id === current ? (rect.x === x ? null : { x }) : { lifelineId: hit.id, x };
}

/** 创建落点（§7.1）：x 归中到轴、顶 = 按下高度、高度 = drop 钳到
 *  [下限, 轴底 − 按下高度]（向下拖出 80 / 向上拖钳到下限 / 底不出轴底）。
 *  按下点距轴底不足下限时两条钳制不可同时满足——返回 null = 不建 */
export function activationDropRect(axis: IAxisAnchor, pressY: number, drop: number): IRect | null {
  const room = axis.bottom - pressY;
  if (room < ACTIVATION_MIN_HEIGHT) return null;
  return {
    x: axis.x - ACTIVATION_WIDTH / 2,
    y: pressY,
    width: ACTIVATION_WIDTH,
    height: Math.min(Math.max(drop, ACTIVATION_MIN_HEIGHT), room),
  };
}

/** 缩放整形（§3.5）：只保留高度变化——被拖的横边跟手（n 锚底边、s 锚顶边）并钳
 *  下限；横向手柄分量丢弃，宽恒 ACTIVATION_WIDTH、x = 起点中心 − 半宽（吸附 /
 *  量化把 next 拉偏也不动）。起点宽度异常的条按其中心归中并归一到恒宽 */
export function constrainActivationResize(start: IRect, next: IRect, dir: ResizeDir): IRect {
  const bottom = start.y + start.height;
  const topMoved = dir.includes('n');
  const height = topMoved
    ? Math.max(bottom - next.y, ACTIVATION_MIN_HEIGHT)
    : dir.includes('s')
      ? Math.max(next.y + next.height - start.y, ACTIVATION_MIN_HEIGHT)
      : start.height;
  const cx = start.x + start.width / 2;
  return {
    x: cx - ACTIVATION_WIDTH / 2,
    y: topMoved ? bottom - height : start.y,
    width: ACTIVATION_WIDTH,
    height,
  };
}

// —— 快捷创建（docs/04-widgets-and-diagrams/sequence-diagram.md §3）：并行生命线与返回消息 ——

/** 并行生命线默认右移量 / 最小间距（世界 px） */
export const PARALLEL_LIFELINE_SHIFT = 180;
export const PARALLEL_LIFELINE_GAP = 60;
/** 返回消息相对调用消息的纵向间距（世界 px） */
export const RETURN_MESSAGE_GAP = 36;
/** 轴底剩余空间低于此值即判「放不下」并延长生命线（世界 px） */
export const RETURN_MESSAGE_MIN_SPACE = 20;
/** 轴底不足时生命线的延长量（世界 px） */
export const RETURN_MESSAGE_EXTEND = 48;

/**
 * 并行生命线落点（§3.9）：默认落在源右侧 `max(width + GAP, SHIFT)` 处；与右侧纵带重叠的
 * 生命线逐个让开（其右缘 + SHIFT），保证零重叠。y / width / height 与源完全一致（等高同头）。
 */
export function parallelLifelineRect(src: IRect, others: readonly IRect[]): IRect {
  const gap = Math.max(src.width + PARALLEL_LIFELINE_GAP, PARALLEL_LIFELINE_SHIFT);
  let x = src.x + gap;
  const bandOverlap = (o: IRect): boolean => o.y < src.y + src.height && src.y < o.y + o.height;
  const rightSide = others
    .filter((o) => bandOverlap(o) && o.x + o.width > src.x)
    .sort((a, b) => a.x - b.x);
  for (const o of rightSide) {
    if (o.x < x + src.width && x < o.x + o.width) x = o.x + o.width + PARALLEL_LIFELINE_SHIFT;
  }
  return { x, y: src.y, width: src.width, height: src.height };
}

/**
 * 返回消息落点（§3.10）：默认 `y0 + GAP`，钳到两端轴底之上 4px；剩余空间不足
 * `MIN_SPACE` 时要求调用方延展生命线（各 +EXTEND）后重算。
 */
export function returnMessageLayout(
  y0: number,
  axisBottoms: readonly number[],
): { y: number; extend: boolean } {
  const minBottom = Math.min(...axisBottoms);
  const y = Math.min(y0 + RETURN_MESSAGE_GAP, minBottom - 4);
  return { y, extend: y - y0 < RETURN_MESSAGE_MIN_SPACE };
}
