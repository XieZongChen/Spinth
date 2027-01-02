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
const QUICK_CAPABLE = new Set(['SHAPE', 'STICKY', 'TEXT', 'IMAGE', 'SYMBOL', 'COMPARTMENT']);
/** 下翻时需避让底部连接点/容器泳道按钮的类型 */
const BOTTOM_CLEAR_TYPES = new Set([...QUICK_CAPABLE, 'FRAME']);
/** 让位量（连接点 + 快捷按钮的净空） */
const QUICK_CLEAR = 34;
/** 上方最小留白（与左/右/下统一 8px，不足则翻到选区下方） */
const MIN_ABOVE = PAD_BASE;

export interface IBarLayoutInput {
  bounds: { x: number; y: number; width: number; height: number };
  barW: number;
  /** 翻转判定用的栏高（docs/05-ui-and-platform/typography-and-a11y.md）；缺省 BAR_HEIGHT_EST——
   *  根字号放大时栏随 rem 变高，调用方传实测值才不会压住选区 */
  barH?: number;
  areaW: number;
  /** 画布可视高度（>0 时用于下翻后的底边夹取） */
  areaH?: number;
  /** 顶部悬浮岛相对 <main> 的障碍区间 */
  topObstacles?: ReadonlyArray<{ left: number; right: number; bottom: number }>;
  /** 左侧打开态抽屉相对 <main> 的障碍区间（图表库）：纵向相交时操作栏右移避让 */
  leftObstacle?: { right: number; top: number; bottom: number } | null;
  type: string;
  /** 全锁精简态：无缩放柄/旋转柄/快捷连接点，不需要额外净空，胶囊紧贴选区 */
  lockedOnly?: boolean;
}

export interface IBarLayout {
  left: number;
  top: number;
  placement: 'above' | 'below';
}

/** 以选区水平中心居中，画布区域内钳制；上方放得下则悬于选区上方（QUICK 类型让位），
 *  否则翻到下方。bounds 是 canvas 局部坐标。左侧抽屉与操作栏纵向区间相交时水平右移避让，
 *  并基于最终 left 复核顶栏障碍与上下翻转。 */
export function computeBarLayout(i: IBarLayoutInput): IBarLayout {
  const barH = i.barH ?? BAR_HEIGHT_EST;
  const maxLeft = Math.max(i.areaW - i.barW - PAD_BASE, PAD_BASE);
  const centeredLeft = i.bounds.x + i.bounds.width / 2 - i.barW / 2;
  const quickClear = !i.lockedOnly && QUICK_CAPABLE.has(i.type) ? QUICK_CLEAR : 0;
  const aboveY = i.bounds.y - OFFSET_Y - barH - quickClear;
  const belowClear = !i.lockedOnly && BOTTOM_CLEAR_TYPES.has(i.type) ? QUICK_CLEAR : 0;
  const belowY = i.bounds.y + i.bounds.height + OFFSET_Y + belowClear;

  const verticalFor = (left: number): { top: number; placement: 'above' | 'below' } => {
    let minAbove = MIN_ABOVE;
    for (const o of i.topObstacles ?? []) {
      if (o.right > left && o.left < left + i.barW) {
        minAbove = Math.max(minAbove, o.bottom + PAD_BASE);
      }
    }
    const above = aboveY >= minAbove;
    let top = above ? aboveY : belowY;
    if (!above && i.areaH !== undefined && i.areaH > 0) {
      top = Math.min(Math.max(top, minAbove), Math.max(minAbove, i.areaH - barH - PAD_BASE));
    }
    return { top, placement: above ? 'above' : 'below' };
  };

  let left = Math.min(Math.max(centeredLeft, PAD_BASE), maxLeft);
  let { top, placement } = verticalFor(left);
  const lo = i.leftObstacle;
  if (lo && top + barH > lo.top && top < lo.bottom) {
    const minLeft = Math.min(Math.max(PAD_BASE, lo.right + PAD_BASE), maxLeft);
    const nextLeft = Math.min(Math.max(centeredLeft, minLeft), maxLeft);
    if (nextLeft !== left) {
      left = nextLeft;
      ({ top, placement } = verticalFor(left));
    }
  }
  return { left, top, placement };
}
