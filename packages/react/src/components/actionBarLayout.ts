/**
 * 操作栏定位几何（docs/05-ui-and-platform/typography-and-a11y.md）——纯函数：
 * 常量随数学同源，ActionBar 只引用不复制。
 */

/** 操作栏出现在选区上方的间距（视觉规格） */
export const OFFSET_Y = 12;
/** 操作栏预估高度（实测就绪前的兜底，也是翻转判定用高的下限——根字号 16px 下
 *  实测 38–39px，取 max 保 1x 位置不变；上方放不下时翻到下方） */
export const BAR_HEIGHT_EST = 40;
/** 实测宽度就绪前的渲染帧宽度兜底（useLayoutEffect 校正发生在绘制前） */
export const BAR_WIDTH_FALLBACK = 320;
/** 左右留白基数 */
const PAD_BASE = 8;
/** 可快速创建类型（选中态有外置连接点 + 快捷按钮，形状外 ~24px）→ 上移让位 */
const QUICK_CAPABLE = new Set(['SHAPE', 'STICKY', 'TEXT', 'IMAGE']);
/** 让位量（连接点 + 快捷按钮的净空） */
const QUICK_CLEAR = 34;
/** 上方最小留白（不足则翻到选区下方） */
const MIN_ABOVE = 4;

export interface IBarLayoutInput {
  bounds: { x: number; y: number; width: number; height: number };
  barW: number;
  /** 翻转判定用的栏高（docs/05-ui-and-platform/typography-and-a11y.md）；缺省 BAR_HEIGHT_EST——
   *  根字号放大时栏随 rem 变高，调用方传实测值才不会压住选区 */
  barH?: number;
  areaW: number;
  type: string;
}

export interface IBarLayout {
  left: number;
  top: number;
}

/** 以选区水平中心居中，画布区域内钳制；上方放得下则悬于选区上方（QUICK 类型让位），
 *  否则翻到下方。bounds 是 canvas 局部坐标。 */
export function computeBarLayout(i: IBarLayoutInput): IBarLayout {
  const left = Math.min(
    Math.max(i.bounds.x + i.bounds.width / 2 - i.barW / 2, PAD_BASE),
    Math.max(i.areaW - i.barW - PAD_BASE, PAD_BASE),
  );
  const quickClear = QUICK_CAPABLE.has(i.type) ? QUICK_CLEAR : 0;
  const aboveY = i.bounds.y - OFFSET_Y - (i.barH ?? BAR_HEIGHT_EST) - quickClear;
  const top = aboveY >= MIN_ABOVE ? aboveY : i.bounds.y + i.bounds.height + OFFSET_Y;
  return { left, top };
}
