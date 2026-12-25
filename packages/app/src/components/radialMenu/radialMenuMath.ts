/**
 * 同心圆轮盘几何与极坐标命中纯函数：
 * - 0° 定义为正上方（12 点钟），顺时针递增至 360°；
 * - 视觉扇区留 1.6° 间隙，命中测试采用连续无隙区间，消除扇区边界死缝；
 * - 唤起瞬间按第 3 圈最大外径一次性夹取并锁定圆心，切 2/3 圈时不挪动圆心。
 */

export type RadialRingId = 'center' | 'ring1' | 'ring2' | 'ring3' | 'outside';

export const RADIAL_RADII = {
  center: 26,
  ring1Inner: 28,
  ring1Outer: 70,
  ring2Inner: 74,
  ring2Outer: 116,
  ring3Inner: 120,
  ring3Outer: 160,
} as const;

const CAPTION_CLEARANCE = 36;

export const RADIAL_VIEWPORT_PAD = {
  x: 172,
  top: 172,
  bottom: RADIAL_RADII.ring3Outer + CAPTION_CLEARANCE,
} as const;

export const LOCAL_ARC_STEP_RING2 = 38;
export const LOCAL_ARC_STEP_RING3 = 30;
export const LOCAL_ARC_MAX_ITEMS = 6;
export const SECTOR_GAP_DEG = 1.6;
export const RING_HIT_OUTER_SLACK = 6;

export interface IRadialCenter {
  x: number;
  y: number;
  captionPlacement: 'bottom' | 'top';
}

export interface IRadialSectorLayout<T> {
  item: T;
  /** 原始数据下标 */
  itemIndex: number;
  startDeg: number;
  endDeg: number;
  midDeg: number;
  innerRadius: number;
  outerRadius: number;
  /** 图标或短记号中心相对圆心的笛卡尔坐标 */
  anchorX: number;
  anchorY: number;
  /** SVG 环形扇区路径 d */
  pathD: string;
}

export interface IRadialHitResult {
  ring: RadialRingId;
  distance: number;
  angleDeg: number;
  /** 命中对应圈层布局数组的下标；未命中具体扇区时为 -1 */
  sectorIndex: number;
}

export interface ILayoutRingOptions {
  innerRadius: number;
  outerRadius: number;
  /** 排布参考中心角（0° = 12 点顺时针） */
  centerDeg: number;
  /** 项数 <= 6 时启用局部扇弧排布的单格角宽；缺省则恒走 360° 整圆等分 */
  localStepDeg?: number;
  /** 整圆等分时是否按 0, +1, -1, +2, -2 就近居中对齐 centerDeg */
  alignNearest?: boolean;
}

/** 将任意角度归一化到 [0, 360) */
export function normalizeDeg(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

/** 钟表角度（0°=12点顺时针）转屏幕笛卡尔坐标 */
export function polarToCartesian(radius: number, deg: number): { x: number; y: number } {
  const rad = ((deg - 90) * Math.PI) / 180;
  return {
    x: radius * Math.cos(rad),
    y: radius * Math.sin(rad),
  };
}

/** 相对圆心偏移 (dx, dy) 转钟表角度 [0, 360) */
export function cartesianToClockDeg(dx: number, dy: number): number {
  if (dx === 0 && dy === 0) return 0;
  return normalizeDeg((Math.atan2(dy, dx) * 180) / Math.PI + 90);
}

/** 判断角度是否落入 [startDeg, endDeg)（支持跨 0°/360° 边界） */
export function isAngleInSector(angleDeg: number, startDeg: number, endDeg: number): boolean {
  const span = endDeg - startDeg;
  if (span <= 0) return false;
  if (span >= 360) return true;
  const rel = normalizeDeg(angleDeg - startDeg);
  return rel < span;
}

/** 构造单个环形扇区的 SVG path d 字符串（带视觉间隙） */
export function buildSectorPath(
  innerR: number,
  outerR: number,
  startDeg: number,
  endDeg: number,
  gapDeg: number = SECTOR_GAP_DEG,
): string {
  const span = endDeg - startDeg;
  const halfGap = Math.min(gapDeg / 2, span / 4);
  const s = startDeg + halfGap;
  const e = endDeg - halfGap;
  const largeArc = e - s > 180 ? 1 : 0;
  const p1 = polarToCartesian(outerR, s);
  const p2 = polarToCartesian(outerR, e);
  const p3 = polarToCartesian(innerR, e);
  const p4 = polarToCartesian(innerR, s);
  const f = (n: number): string => n.toFixed(2);
  return [
    `M ${f(p1.x)} ${f(p1.y)}`,
    `A ${f(outerR)} ${f(outerR)} 0 ${largeArc} 1 ${f(p2.x)} ${f(p2.y)}`,
    `L ${f(p3.x)} ${f(p3.y)}`,
    `A ${f(innerR)} ${f(innerR)} 0 ${largeArc} 0 ${f(p4.x)} ${f(p4.y)}`,
    'Z',
  ].join(' ');
}

/** 构造整圆就近对齐槽位序：第 0 项居中，后续项按 +1, -1, +2, -2 交替向两侧展开 */
function nearestSlotOffsets(count: number): number[] {
  const offsets: number[] = [];
  for (let i = 0; i < count; i++) {
    if (i === 0) offsets.push(0);
    else if (i % 2 === 1) offsets.push(Math.ceil(i / 2));
    else offsets.push(-(i / 2));
  }
  return offsets;
}

/** 计算单圈扇区布局；返回数组按顺时针顺序排列，便于键盘左右方向键一致遍历 */
export function layoutRingSectors<T>(
  items: readonly T[],
  options: ILayoutRingOptions,
): IRadialSectorLayout<T>[] {
  const n = items.length;
  if (n === 0) return [];
  const { innerRadius, outerRadius, centerDeg, localStepDeg, alignNearest = false } = options;
  const midRadius = (innerRadius + outerRadius) / 2;

  const isLocalArc = localStepDeg !== undefined && n <= LOCAL_ARC_MAX_ITEMS;
  if (isLocalArc) {
    const totalSpan = n * localStepDeg;
    const arcStart = centerDeg - totalSpan / 2;
    return items.map((item, idx) => {
      const startDeg = arcStart + idx * localStepDeg;
      const endDeg = startDeg + localStepDeg;
      const midDeg = (startDeg + endDeg) / 2;
      const anchor = polarToCartesian(midRadius, midDeg);
      return {
        item,
        itemIndex: idx,
        startDeg,
        endDeg,
        midDeg,
        innerRadius,
        outerRadius,
        anchorX: anchor.x,
        anchorY: anchor.y,
        pathD: buildSectorPath(innerRadius, outerRadius, startDeg, endDeg),
      };
    });
  }

  const step = 360 / n;
  const offsets = alignNearest ? nearestSlotOffsets(n) : items.map((_, i) => i);
  const raw: Array<IRadialSectorLayout<T> & { sortKey: number }> = [];
  for (let i = 0; i < n; i++) {
    const item = items[i];
    const slotOffset = offsets[i];
    if (item === undefined || slotOffset === undefined) continue;
    const midDeg = centerDeg + slotOffset * step;
    const startDeg = midDeg - step / 2;
    const endDeg = midDeg + step / 2;
    const anchor = polarToCartesian(midRadius, midDeg);
    raw.push({
      item,
      itemIndex: i,
      startDeg,
      endDeg,
      midDeg,
      innerRadius,
      outerRadius,
      anchorX: anchor.x,
      anchorY: anchor.y,
      pathD: buildSectorPath(innerRadius, outerRadius, startDeg, endDeg),
      sortKey: normalizeDeg(midDeg - centerDeg),
    });
  }
  raw.sort((a, b) => a.sortKey - b.sortKey);
  return raw.map(({ sortKey: _sortKey, ...sector }) => sector);
}

/** 按 3 圈最大外径一次性计算视口内锁定圆心，避免 2/3 圈切换时圆心跳变 */
export function clampRadialCenter(
  clientX: number,
  clientY: number,
  viewportWidth: number,
  viewportHeight: number,
): IRadialCenter {
  const x =
    viewportWidth <= RADIAL_VIEWPORT_PAD.x * 2
      ? viewportWidth / 2
      : Math.min(Math.max(clientX, RADIAL_VIEWPORT_PAD.x), viewportWidth - RADIAL_VIEWPORT_PAD.x);
  const y =
    viewportHeight <= RADIAL_VIEWPORT_PAD.top + RADIAL_VIEWPORT_PAD.bottom
      ? viewportHeight / 2
      : Math.min(
          Math.max(clientY, RADIAL_VIEWPORT_PAD.top),
          viewportHeight - RADIAL_VIEWPORT_PAD.bottom,
        );
  const captionPlacement =
    y + RADIAL_RADII.ring3Outer + CAPTION_CLEARANCE > viewportHeight &&
    y - RADIAL_RADII.ring3Outer - CAPTION_CLEARANCE >= 0
      ? 'top'
      : 'bottom';
  return { x, y, captionPlacement };
}

function findSectorIndex<T>(angleDeg: number, sectors: readonly IRadialSectorLayout<T>[]): number {
  for (let i = 0; i < sectors.length; i++) {
    const s = sectors[i];
    if (s && isAngleInSector(angleDeg, s.startDeg, s.endDeg)) return i;
  }
  return -1;
}

/** 极坐标命中判定：相邻环间 4px 缝隙按中点归属，防止跨环移动时悬停闪烁 */
export function hitTestRadialPoint<T1, T2, T3>(
  dx: number,
  dy: number,
  rings: {
    ring1: readonly IRadialSectorLayout<T1>[];
    ring2: readonly IRadialSectorLayout<T2>[];
    ring3: readonly IRadialSectorLayout<T3>[];
  },
): IRadialHitResult {
  const distance = Math.hypot(dx, dy);
  const angleDeg = cartesianToClockDeg(dx, dy);

  if (distance < RADIAL_RADII.center) {
    return { ring: 'center', distance, angleDeg, sectorIndex: -1 };
  }

  const ring1Cutoff = (RADIAL_RADII.ring1Outer + RADIAL_RADII.ring2Inner) / 2;
  if (distance < ring1Cutoff) {
    return {
      ring: 'ring1',
      distance,
      angleDeg,
      sectorIndex: findSectorIndex(angleDeg, rings.ring1),
    };
  }

  const hasRing3 = rings.ring3.length > 0;
  const ring2Cutoff = hasRing3
    ? (RADIAL_RADII.ring2Outer + RADIAL_RADII.ring3Inner) / 2
    : RADIAL_RADII.ring2Outer + RING_HIT_OUTER_SLACK;
  if (distance < ring2Cutoff) {
    return {
      ring: 'ring2',
      distance,
      angleDeg,
      sectorIndex: findSectorIndex(angleDeg, rings.ring2),
    };
  }

  if (hasRing3 && distance <= RADIAL_RADII.ring3Outer + RING_HIT_OUTER_SLACK) {
    return {
      ring: 'ring3',
      distance,
      angleDeg,
      sectorIndex: findSectorIndex(angleDeg, rings.ring3),
    };
  }

  return { ring: 'outside', distance, angleDeg, sectorIndex: -1 };
}
