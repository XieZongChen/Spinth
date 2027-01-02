import type { IPoint } from '../../common/geometry';

/**
 * 连线 points 规整单源（docs/03-render-and-interaction/connectors-and-routing.md）：
 * 恢复/运行期脏数据容错——只接受有限数值的 [x, y] 二元组；非数组与非法元素忽略。
 * 旧/损坏文档可能缺 points 或含 NaN / 对象等形态，几何、命中、路由与渲染统一经此
 * 归一，避免在 undefined 上调用数组方法导致整个画板初始化失败。
 */
export function normalizeLinePoints(raw: unknown): Array<[number, number]> {
  if (!Array.isArray(raw)) return [];
  const out: Array<[number, number]> = [];
  for (const p of raw) {
    if (!Array.isArray(p) || p.length < 2) continue;
    const x = finiteCoord(p[0]);
    const y = finiteCoord(p[1]);
    if (x !== null && y !== null) out.push([x, y]);
  }
  return out;
}

/** 坐标值：有限数字直用；非空数字字符串按数值解析；null/布尔/对象等一律丢弃 */
function finiteCoord(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** 规整后的世界坐标点列（视图/几何消费面） */
export function linePointsToPts(raw: unknown): IPoint[] {
  return normalizeLinePoints(raw).map(([x, y]) => ({ x, y }));
}
