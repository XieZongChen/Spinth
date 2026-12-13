/** 1:1 世界尺寸轮廓模式（其余工具走 32×32 徽标） */
export const OUTLINE_MODES: ReadonlySet<string> = new Set([
  'sticky',
  'shape',
  'frame',
  'mind',
  'org',
]);

/** 1:1 放置幽灵的基准世界尺寸（与 core 创建默认值同源） */
const BASE: Record<string, { width: number; height: number }> = {
  sticky: { width: 180, height: 180 },
  shape: { width: 120, height: 80 },
  frame: { width: 320, height: 220 },
  mind: { width: 140, height: 44 },
  org: { width: 140, height: 52 },
};

export interface IGhostGeometry {
  kind: 'outline' | 'badge';
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
}

const BADGE: IGhostGeometry = {
  kind: 'badge',
  width: 32,
  height: 32,
  offsetX: 14,
  offsetY: 14,
};

const MIN_SHORT = 28;
const MAX_LONG = 480;

/** 屏幕像素尺寸：世界基准 × pageScale，等比夹在短边 28 / 长边 480；outline 以指针为中心。 */
export function computeGhostGeometry(mode: string, scale: number): IGhostGeometry {
  const base = BASE[mode];
  if (!base) return BADGE;
  let width = base.width * Math.max(scale, 0.001);
  let height = base.height * Math.max(scale, 0.001);
  const short = Math.min(width, height);
  if (short < MIN_SHORT) {
    const k = MIN_SHORT / short;
    width *= k;
    height *= k;
  }
  const long = Math.max(width, height);
  if (long > MAX_LONG) {
    const k = MAX_LONG / long;
    width *= k;
    height *= k;
  }
  return { kind: 'outline', width, height, offsetX: -width / 2, offsetY: -height / 2 };
}
