import type { IHostGeom } from '../../../common/geometry';
import type { ILineAnchorData } from '../draw/lineQuickAdd';
import type { JoinDir } from '../route/lineMathTypes';

/**
 * 同边多连线端口自动分散（docs/03-render-and-interaction/connectors-and-routing.md §2）：
 * 多条非自环连线共享同一节点同一锚边且未显式写入 port 时，按对端正交坐标升序分配
 * 均匀槽位——既防止多个箭头重叠在同一点，又从源头消除同边进出线交叉。
 * 纯函数、零 Yjs 写入：槽位只在路由求值期动态消费，增删线自动重新均分，显式 port 恒优先。
 */

/** 允许自动分散的最小锚边长（小于此值如 40×40 事件圆保持 0.5 中点） */
export const MIN_SPREAD_EDGE_LEN = 48;
/** 端口距锚边两角点的最小安全边距（世界 px） */
export const PORT_CORNER_MARGIN = 16;

export interface IEdgePortSlots {
  readonly startPort: ReadonlyMap<string, number>;
  readonly endPort: ReadonlyMap<string, number>;
}

export const EMPTY_PORT_SLOTS: IEdgePortSlots = {
  startPort: new Map(),
  endPort: new Map(),
};

/** 计算所有共享锚边的动态端口槽位（显式 port / 自环 / 轴宿主 / 短边均豁免） */
export function computeEdgePortSlots(
  lines: ReadonlyArray<ILineAnchorData & { id: string }>,
  geomOf: (nodeId: string) => IHostGeom | null,
  isAxisHostId?: (nodeId: string) => boolean,
): IEdgePortSlots {
  const groups = new Map<
    string,
    {
      nodeId: string;
      join: JoinDir;
      entries: Array<{ id: string; start: boolean; coord: number }>;
    }
  >();

  const push = (
    line: ILineAnchorData & { id: string },
    start: boolean,
    nodeId: string | null,
    join: JoinDir | null,
    port: number | undefined,
  ): void => {
    if (!nodeId || !join || port !== undefined || isAxisHostId?.(nodeId)) return;
    const otherId = start ? line.endNodeId : line.startNodeId;
    const otherGeom = otherId ? geomOf(otherId) : null;
    const vert = join === 'left' || join === 'right';
    const pt = start ? line.points[line.points.length - 1] : line.points[0];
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
    g.entries.push({ id: line.id, start, coord });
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
    const geom = geomOf(nodeId);
    if (!geom) continue;
    const len = join === 'left' || join === 'right' ? geom.rect.height : geom.rect.width;
    if (len < MIN_SPREAD_EDGE_LEN) continue;

    entries.sort((a, b) => a.coord - b.coord || a.id.localeCompare(b.id));
    const lo = Math.max(0.2, Math.min(PORT_CORNER_MARGIN, len * 0.2) / len, 1 / (n + 1));
    const hi = 1 - lo;
    for (let i = 0; i < n; i++) {
      const e = entries[i]!;
      const t = Math.round((lo + ((hi - lo) * i) / (n - 1)) * 10000) / 10000;
      (e.start ? startPort : endPort).set(e.id, t);
    }
  }

  return { startPort, endPort };
}
