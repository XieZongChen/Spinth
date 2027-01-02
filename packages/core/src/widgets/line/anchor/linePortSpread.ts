import type { IHostGeom } from '../../../common/geometry';
import type { ILineAnchorData } from '../draw/lineQuickAddService';
import type { JoinDir } from '../route/lineMathTypes';

/**
 * 同边多连线端口智能分散（docs/03-render-and-interaction/connectors-and-routing.md §2）：
 * - **同类汇合**：同一锚边上方向（进/出）、虚实线型与该端箭头完全一致的多条线共享边中点 `0.5`，
 *   形成清爽的树状/总线合流；
 * - **异类收紧分开**：同一锚边上存在不同样式（虚实不同、端头符号如菱形 vs 箭头不同、或进出混排）时，
 *   按对端正交中心坐标升序在边中段收紧槽位（默认 `[0.34, 0.66]` 左右）分配，防端头叠糊并消除交叉。
 * 纯函数、零 Yjs 写入：槽位只在路由求值期动态消费，显式 port / 自环 / 轴宿主 / 短边恒豁免。
 */

/** 允许自动分散的最小锚边长（小于此值如 40×40 事件圆保持 0.5 中点） */
export const MIN_SPREAD_EDGE_LEN = 48;
/** 端口距锚边两角点的最小安全边距（世界 px） */
export const PORT_CORNER_MARGIN = 16;

export type LineSpreadInput = ILineAnchorData & {
  id: string;
  dashed?: boolean;
  startArrow?: string;
  endArrow?: string;
};

export interface IEdgePortSlots {
  readonly startPort: ReadonlyMap<string, number>;
  readonly endPort: ReadonlyMap<string, number>;
}

export const EMPTY_PORT_SLOTS: IEdgePortSlots = {
  startPort: new Map(),
  endPort: new Map(),
};

function endpointStyleSignature(line: LineSpreadInput, start: boolean): string {
  const dir = start ? 'out' : 'in';
  const dashed = line.dashed ? 'd' : 's';
  const arrow = start ? (line.startArrow ?? 'none') : (line.endArrow ?? 'arrow');
  return `${dir}:${dashed}:${arrow}`;
}

/** 计算共享锚边的动态端口槽位（同类汇合 0.5；异类按对端坐标收紧分开） */
export function computeEdgePortSlots(
  lines: ReadonlyArray<LineSpreadInput>,
  geomOf: (nodeId: string) => IHostGeom | null,
  isAxisHostId?: (nodeId: string) => boolean,
): IEdgePortSlots {
  const groups = new Map<
    string,
    {
      nodeId: string;
      join: JoinDir;
      entries: Array<{ id: string; start: boolean; coord: number; sig: string }>;
    }
  >();

  const push = (
    line: LineSpreadInput,
    start: boolean,
    nodeId: string | null,
    join: JoinDir | null,
    port: number | undefined,
  ): void => {
    if (!nodeId || !join || port !== undefined || isAxisHostId?.(nodeId)) return;
    const otherId = start ? line.endNodeId : line.startNodeId;
    const otherGeom = otherId ? geomOf(otherId) : null;
    const vert = join === 'left' || join === 'right';
    const pts = Array.isArray(line.points) ? line.points : [];
    const pt = start ? pts[pts.length - 1] : pts[0];
    const coord = otherGeom
      ? vert
        ? otherGeom.rect.y + otherGeom.rect.height / 2
        : otherGeom.rect.x + otherGeom.rect.width / 2
      : pt
        ? pt[vert ? 1 : 0]
        : 0;
    const key = `${nodeId}:${join}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { nodeId, join, entries: [] }));
    g.entries.push({
      id: line.id,
      start,
      coord,
      sig: endpointStyleSignature(line, start),
    });
  };

  for (const line of lines) {
    if (line.startNodeId && line.startNodeId === line.endNodeId) continue;
    push(line, true, line.startNodeId, line.startJoin, line.startPort);
    push(line, false, line.endNodeId, line.endJoin, line.endPort);
  }

  const startPort = new Map<string, number>();
  const endPort = new Map<string, number>();

  for (const { nodeId, join, entries } of groups.values()) {
    const n = entries.length;
    if (n < 2) continue;

    // 同类汇合：同一锚边上所有线的方向 + 虚实 + 端头符号完全一致时共享 0.5 中点
    const uniqueSigs = new Set(entries.map((e) => e.sig));
    if (uniqueSigs.size < 2) continue;

    const geom = geomOf(nodeId);
    if (!geom) continue;
    const len = join === 'left' || join === 'right' ? geom.rect.height : geom.rect.width;
    if (len < MIN_SPREAD_EDGE_LEN) continue;

    entries.sort((a, b) => a.coord - b.coord || a.id.localeCompare(b.id));
    // 收紧槽位居中分布（2 条线在 0.34 / 0.66，3+ 条适度展开但不贴角）
    const halfSpan = Math.min(0.28, 0.16 + (n - 2) * 0.06);
    const cornerLo = Math.min(PORT_CORNER_MARGIN, len * 0.25) / len;
    const lo = Math.max(cornerLo, 0.5 - halfSpan);
    const hi = 1 - lo;
    for (let i = 0; i < n; i++) {
      const e = entries[i]!;
      const t = Math.round((lo + ((hi - lo) * i) / (n - 1)) * 10000) / 10000;
      (e.start ? startPort : endPort).set(e.id, t);
    }
  }

  return { startPort, endPort };
}
