import { genId } from '../../common/id';
import type {
  IDataEngineService,
  IFrameLookup,
  IHistoryService,
  ISelectorService,
  IVmEngineService,
  IWidgetData,
} from '../../types';
import type { IWidgetSnapshot } from './clipboardData';

/**
 * 单一克隆内核（docs/03-render-and-interaction/clipboard-and-shortcuts.md）：
 * 粘贴、Cmd+D 复写、Alt+拖拽克隆共用「快照收集 + 容器级联 + 引用重映射 +
 * 单事务落库」实现，避免三条路径的复制语义漂移。
 *
 * 组语义（单源）：批内某 groupId 的存活成员全部入批 → 副本生成一个新 groupId
 * （一拷贝一组，源组不被污染）；只复制部分成员 → 副本清除 groupId。
 */

export interface ICloneKernelHost {
  engine: IDataEngineService;
  vmEngine: IVmEngineService;
  history: IHistoryService;
  getFrames: () => IFrameLookup | null;
}

export interface ICloneCommandHost extends ICloneKernelHost {
  selector: ISelectorService;
}

/** 选中集 → 快照（调用方负责先做容器/生命线级联展开） */
export function collectSnapshots(host: ICloneKernelHost, ids: string[]): IWidgetSnapshot[] {
  const out: IWidgetSnapshot[] = [];
  for (const id of ids) {
    const vm = host.vmEngine.getVmById(id);
    const model = host.engine.getModelById(id);
    if (vm && model) out.push({ data: model.toJSON(), bounds: vm.getBounds() });
  }
  return out;
}

/**
 * 快照批 → 新控件（相对位移 dx/dy）：换 id、连线端点 / 容器父 / 激活条宿主
 * 重映射、points 平移、递增 zOrder、单事务 add；无父副本的落点归属在紧随的
 * 第二事务内完成（同一撤销捕获窗）。返回入批顺序的新 id。
 */
export function insertSnapshots(
  host: ICloneKernelHost,
  snapshots: IWidgetSnapshot[],
  dx: number,
  dy: number,
): string[] {
  if (snapshots.length === 0) return [];
  const idMap = new Map<string, string>();
  for (const { data } of snapshots) idMap.set(data.id, genId());
  const groupIdMap = buildGroupIdMap(host, snapshots);

  // 容器父映射在 add 前一次算全：批内父 → 新容器 id；批外父 → undefined（清键）
  const parentIdMap = new Map<string, string | undefined>();
  for (const { data } of snapshots) {
    const srcParent = srcParentOf(data);
    if (srcParent !== undefined) parentIdMap.set(idMap.get(data.id)!, idMap.get(srcParent));
  }

  // 容器先入批（I3 层级在创建数据里即正确）；生命线先于激活条。其余保持快照序
  const batchRank = (type: string): number => (type === 'FRAME' ? 0 : type === 'LIFELINE' ? 1 : 2);
  const ordered = [...snapshots].sort((a, b) => batchRank(a.data.type) - batchRank(b.data.type));

  const newIds: string[] = [];
  host.engine.transact(() => {
    for (const { data } of ordered) {
      const id = idMap.get(data.id)!;
      const moved: IWidgetData = {
        ...data,
        id,
        zOrder: host.engine.genInitialOrder(),
        x: data.x + dx,
        y: data.y + dy,
      } as IWidgetData;
      const srcPoints = (data as { points?: unknown }).points;
      if (Array.isArray(srcPoints)) {
        (moved as { points: Array<[number, number]> }).points = srcPoints.map(
          (p) => [p[0]! + dx, p[1]! + dy] as [number, number],
        );
      }
      if (data.type === 'LINE') {
        const line = moved as unknown as { startNodeId: string | null; endNodeId: string | null };
        const src = data as unknown as { startNodeId: string | null; endNodeId: string | null };
        line.startNodeId =
          src.startNodeId && idMap.has(src.startNodeId) ? idMap.get(src.startNodeId)! : null;
        line.endNodeId =
          src.endNodeId && idMap.has(src.endNodeId) ? idMap.get(src.endNodeId)! : null;
      }
      // 副本永远可编辑：锁定只是源件状态，不得随复制/复写/Alt+拖传播。
      delete (moved as { locked?: boolean }).locked;
      if (data.type === 'ACTIVATION') {
        const bar = moved as unknown as { lifelineId?: string };
        const srcHost = (data as { lifelineId?: string }).lifelineId;
        if (srcHost && idMap.has(srcHost)) bar.lifelineId = idMap.get(srcHost);
        else delete bar.lifelineId;
      }
      const srcGroup = groupIdOf(data);
      const group = moved as { groupId?: string };
      if (srcGroup) {
        const mapped = groupIdMap.get(srcGroup);
        if (mapped) group.groupId = mapped;
        else delete group.groupId;
      } else {
        delete group.groupId;
      }
      const srcParent = srcParentOf(data);
      const parent = moved as { parentId?: string };
      const mappedParent = srcParent !== undefined ? parentIdMap.get(id) : undefined;
      if (mappedParent !== undefined) parent.parentId = mappedParent;
      else delete parent.parentId;
      host.engine.add(moved);
      newIds.push(id);
    }
  });

  // 落点归属必须在批事务之外（批内写入对刚建 vm 的观察者不可见）；同一捕获窗
  const frames = host.getFrames();
  if (frames) host.engine.transact(() => frames.adoptByLanding(newIds));
  host.history.stopCapturing();
  return newIds;
}

/** 选区 → 按世界位移克隆并选中新副本（Cmd+D / Alt+拖拽共用）。 */
export function cloneWidgetsByOffset(
  host: ICloneCommandHost,
  ids: string[],
  dx: number,
  dy: number,
): string[] {
  if (ids.length === 0) return [];
  const frames = host.getFrames();
  const expanded = frames ? frames.expandForCascade(ids) : ids;
  const snapshots = collectSnapshots(host, expanded);
  if (snapshots.length === 0) return [];
  // 前置收口：保证这次克隆相对上一动作是独立撤销项；insert 末尾再收口一次
  host.history.stopCapturing();
  const newIds = insertSnapshots(host, snapshots, dx, dy);
  host.selector.setSelected(newIds);
  return newIds;
}

function buildGroupIdMap(
  host: ICloneKernelHost,
  snapshots: IWidgetSnapshot[],
): Map<string, string> {
  const batch = new Map<string, number>();
  for (const { data } of snapshots) {
    const g = groupIdOf(data);
    if (g) batch.set(g, (batch.get(g) ?? 0) + 1);
  }
  if (batch.size === 0) return new Map();
  const total = new Map<string, number>();
  for (const vm of host.vmEngine.getAllVms()) {
    const g = groupIdOf(host.engine.getModelById(vm.id)?.toJSON());
    if (g) total.set(g, (total.get(g) ?? 0) + 1);
  }
  const mapped = new Map<string, string>();
  for (const [g, count] of batch) {
    // 单件永不保组；源组已无存活成员（剪切恢复/跨文档粘贴）时整组仍保组
    if (count < 2) continue;
    const live = total.get(g) ?? 0;
    if (live === 0 || live === count) mapped.set(g, genId());
  }
  return mapped;
}

function groupIdOf(data: IWidgetData | undefined): string | undefined {
  return (data as (IWidgetData & { groupId?: string }) | undefined)?.groupId;
}

function srcParentOf(data: IWidgetData): string | undefined {
  return (data as IWidgetData & { parentId?: string }).parentId;
}
