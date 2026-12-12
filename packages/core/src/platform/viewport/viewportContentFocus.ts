import type { IRect } from '../../common/geometry';

/** 相邻元素归入同一内容簇的世界坐标间距阈值（覆盖流程图/时序图常见节点间距） */
export const DEFAULT_CLUSTER_GAP = 240;

function isValidRect(r: IRect): boolean {
  return (
    Number.isFinite(r.x) &&
    Number.isFinite(r.y) &&
    Number.isFinite(r.width) &&
    Number.isFinite(r.height) &&
    r.width >= 0 &&
    r.height >= 0 &&
    (r.width > 0 || r.height > 0)
  );
}

/** 含边界相交判定（兼容水平/垂直 0 宽/0 高直线） */
function intersectsInclusive(a: IRect, b: IRect): boolean {
  return (
    a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height
  );
}

/** 判断视口内是否至少可见一个有效画布元素 */
export function hasVisibleContent(rects: readonly IRect[], vpBounds: IRect): boolean {
  if (!isValidRect(vpBounds)) return false;
  for (const r of rects) {
    if (isValidRect(r) && intersectsInclusive(r, vpBounds)) return true;
  }
  return false;
}

interface ICluster {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  count: number;
}

/**
 * 在画布全部元素包围盒中找出面积最大的「内容簇」包围盒：
 * - 间距 <= gap 的邻近元素归为同一内容簇（避免流程图由多个小框组成却输给远处单个大便签）；
 * - 独立大控件（如脑图、泳道池、大图形）各自成簇；
 * - 面积相同时（如全为 0 宽/0 高直线）按元素数量、再按最长边打破平局。
 */
export function findLargestContentBounds(
  rects: readonly IRect[],
  gap = DEFAULT_CLUSTER_GAP,
): IRect | null {
  const valid = rects.filter(isValidRect);
  if (valid.length === 0) return null;
  if (valid.length === 1) return valid[0]!;

  // 按左边界排序，利用扫描剪枝在常见图规模下保持近线性复杂度
  const sorted = [...valid].sort((a, b) => a.x - b.x);
  const visited = new Uint8Array(sorted.length);
  const clusters: ICluster[] = [];

  for (let i = 0; i < sorted.length; i++) {
    if (visited[i]) continue;
    visited[i] = 1;
    const queue = [i];
    const seed = sorted[i]!;
    let minX = seed.x;
    let minY = seed.y;
    let maxX = seed.x + seed.width;
    let maxY = seed.y + seed.height;
    let count = 0;

    while (queue.length > 0) {
      const idx = queue.pop()!;
      const cur = sorted[idx]!;
      count++;
      if (cur.x < minX) minX = cur.x;
      if (cur.y < minY) minY = cur.y;
      if (cur.x + cur.width > maxX) maxX = cur.x + cur.width;
      if (cur.y + cur.height > maxY) maxY = cur.y + cur.height;

      const cLeft = cur.x - gap;
      const cRight = cur.x + cur.width + gap;
      const cTop = cur.y - gap;
      const cBottom = cur.y + cur.height + gap;

      // 向右扫描：sorted 按 x 递增，超过 cRight 即可停止
      for (let j = idx + 1; j < sorted.length; j++) {
        const other = sorted[j]!;
        if (other.x > cRight) break;
        if (visited[j]) continue;
        if (other.y <= cBottom && other.y + other.height >= cTop) {
          visited[j] = 1;
          queue.push(j);
        }
      }
      // 向左扫描：找出更靠左但右边界延伸进 cLeft 的元素
      for (let j = idx - 1; j >= 0; j--) {
        if (visited[j]) continue;
        const other = sorted[j]!;
        if (
          other.x + other.width >= cLeft &&
          other.y <= cBottom &&
          other.y + other.height >= cTop
        ) {
          visited[j] = 1;
          queue.push(j);
        }
      }
    }

    clusters.push({ minX, minY, maxX, maxY, count });
  }

  let best = clusters[0]!;
  let bestArea = (best.maxX - best.minX) * (best.maxY - best.minY);
  let bestSpan = Math.max(best.maxX - best.minX, best.maxY - best.minY);

  for (let i = 1; i < clusters.length; i++) {
    const c = clusters[i]!;
    const area = (c.maxX - c.minX) * (c.maxY - c.minY);
    const span = Math.max(c.maxX - c.minX, c.maxY - c.minY);
    const better =
      area > bestArea ||
      (area === bestArea && (c.count > best.count || (c.count === best.count && span > bestSpan)));
    if (better) {
      best = c;
      bestArea = area;
      bestSpan = span;
    }
  }

  return {
    x: best.minX,
    y: best.minY,
    width: best.maxX - best.minX,
    height: best.maxY - best.minY,
  };
}
