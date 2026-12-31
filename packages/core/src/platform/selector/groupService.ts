import { Disposable } from '../../base/disposable';
import { isAnchoredConnectorData } from '../../traits/connectorTrait';
import { genId } from '../../common/id';
import type { IRect } from '../../common/geometry';
import type {
  IDataEngineService,
  IGroupLookup,
  IHistoryService,
  ISelectorService,
  IVmEngineService,
} from '../../types';
import {
  collectInvolvedGroupIds,
  computeGroupZOrderContraction,
  expandIdsToGroups,
  filterMarqueeByGroups,
  partitionGroupable,
  toggleIdWithGroups,
} from './groupOps';
import { isWidgetLocked } from './lockOps';

/** 无 selector 依赖的纯编组查询端口（供 SelectorService 构造直注，消除与 GroupService 的循环依赖） */
export function createGroupLookup(
  engine: IDataEngineService,
  vmEngine: IVmEngineService,
): IGroupLookup {
  const groupOf = (id: string): string | undefined => {
    const data = engine.getModelById(id)?.toJSON() as { groupId?: string } | undefined;
    return data?.groupId;
  };
  const indexMembers = (): Map<string, string[]> => {
    const byGroup = new Map<string, Array<{ id: string; z: string }>>();
    for (const vm of vmEngine.getAllVms()) {
      const g = (engine.getModelById(vm.id)?.toJSON() as { groupId?: string } | undefined)?.groupId;
      if (!g) continue;
      const list = byGroup.get(g);
      if (list) list.push({ id: vm.id, z: vm.root.zOrder ?? '' });
      else byGroup.set(g, [{ id: vm.id, z: vm.root.zOrder ?? '' }]);
    }
    const out = new Map<string, string[]>();
    for (const [g, list] of byGroup) {
      list.sort((a, b) => (a.z < b.z ? -1 : 1));
      out.set(
        g,
        list.map((o) => o.id),
      );
    }
    return out;
  };
  const membersOf = (groupId: string): string[] => indexMembers().get(groupId) ?? [];
  return {
    groupOf,
    membersOf,
    expandIds: (ids) => expandIdsToGroups(ids, groupOf, membersOf),
    toggleIds: (ids, hitId) => toggleIdWithGroups(ids, hitId, groupOf, membersOf),
    createMarqueeFilter: () => {
      const byGroup = indexMembers();
      const byId = new Map<string, string>();
      for (const [g, members] of byGroup) {
        for (const m of members) byId.set(m, g);
      }
      const boundsOf = (id: string): IRect =>
        vmEngine.getVmById(id)?.getBounds() ?? { x: 0, y: 0, width: 0, height: 0 };
      const lookupGroup = (id: string) => byId.get(id);
      const lookupMembers = (g: string) => byGroup.get(g) ?? [];
      return (hitIds, marquee) =>
        filterMarqueeByGroups(hitIds, marquee, boundsOf, lookupGroup, lookupMembers);
    },
  };
}

/**
 * 编组业务服务（docs/03-render-and-interaction/selection-and-transform.md，拍板）：命令（建组/解组）+ 组籍查询 +
 * 选择层接线的语义包装。组是选择聚合层——拖动/删除/复制/层级等平铺机制
 * 零改动（docs/03-render-and-interaction/selection-and-transform.md）。
 * 组籍无索引：groupOf 单模型 O(1) 读、membersOf O(n) 扫描（点击/命令频率
 * 可接受）；marquee 每帧过滤用手势级一次性索引（createMarqueeFilter）。
 */
export class GroupService extends Disposable implements IGroupLookup {
  private readonly lookup: IGroupLookup;

  constructor(
    private engine: IDataEngineService,
    private vmEngine: IVmEngineService,
    private selector: ISelectorService,
    private history: IHistoryService,
  ) {
    super();
    this.lookup = createGroupLookup(engine, vmEngine);
  }

  /** id → groupId（无组/已删 = undefined；toJSON 实时投影无副本） */
  groupOf(id: string): string | undefined {
    return this.lookup.groupOf(id);
  }

  /** groupId → 存活成员（zOrder 序——选中顺序语义，docs/03-render-and-interaction/selection-and-transform.md） */
  membersOf(groupId: string): string[] {
    return this.lookup.membersOf(groupId);
  }

  /** 可组性单源（docs/03-render-and-interaction/selection-and-transform.md）：类型能力位 groupable + 非锁定 + 锚定连接线运行时排除 */
  isGroupable(id: string): boolean {
    if (isWidgetLocked(this.engine, id)) return false;
    const model = this.engine.getModelById(id);
    if (!model || !model.capabilities.groupable) return false;
    return !isAnchoredConnectorData(model.toJSON());
  }

  private hasLockedGroupMember(groups: readonly string[]): boolean {
    return groups.some((g) => this.membersOf(g).some((m) => isWidgetLocked(this.engine, m)));
  }

  // ---------- 选择接线语义包装（selectorService 消费） ----------

  /** 点击扩展（docs/03-render-and-interaction/selection-and-transform.md）：组员 → 存活成员全集 */
  expandIds(ids: string[]): string[] {
    return this.lookup.expandIds(ids);
  }

  /** shift 组原子切换（docs/03-render-and-interaction/selection-and-transform.md） */
  toggleIds(ids: string[], hitId: string): string[] {
    return this.lookup.toggleIds(ids, hitId);
  }

  /** marquee 过滤闭包（docs/03-render-and-interaction/selection-and-transform.md）：组索引按手势建一次（拖框期间组籍/
   *  成员不变，几何读取走实时 getBounds），过程与松手同口径 */
  createMarqueeFilter(): (hitIds: string[], marquee: IRect) => string[] {
    return this.lookup.createMarqueeFilter();
  }

  // ---------- 命令（docs/03-render-and-interaction/selection-and-transform.md） ----------

  /** 建组可否（ActionBar 禁用态/快捷键守卫同源）：≥2 且全可组（docs/03-render-and-interaction/selection-and-transform.md） */
  canGroupSelection(): boolean {
    const ids = this.selector.selected$.value;
    return ids.length >= 2 && ids.every((id) => this.isGroupable(id));
  }

  /** 建组：新 groupId 覆写（旧组成员改籍）+ zOrder 归拢，单事务一步 undo；
   *  选区不变（docs/03-render-and-interaction/selection-and-transform.md）。混入不可组元素整命令拒绝——不部分建组 */
  groupSelection(): void {
    const ids = [...this.selector.selected$.value];
    const { rejected } = partitionGroupable(ids, (id) => this.isGroupable(id));
    if (ids.length < 2 || rejected.length > 0) return;
    const groupId = genId();
    this.engine.transact(() => {
      for (const id of ids) {
        this.engine.getModelById(id)?.update({ groupId } as never);
      }
      // zOrder 归拢（docs/03-render-and-interaction/selection-and-transform.md）：连续区段置于原成员最高层
      const items = this.vmEngine.getAllVms().map((vm) => ({
        id: vm.id,
        zOrder: vm.root.zOrder ?? '',
        bounds: vm.getBounds(),
      }));
      for (const c of computeGroupZOrderContraction(items, ids)) {
        this.engine.getModelById(c.id)?.update({ zOrder: c.zOrder } as never);
      }
    });
    this.history.stopCapturing();
  }

  /** 解组可否：选中集涉及任一组且组内无锁定成员（Alt 单选一名成员也算，docs/03-render-and-interaction/selection-and-transform.md） */
  canUngroupSelection(): boolean {
    const groups = collectInvolvedGroupIds(this.selector.selected$.value, (id) => this.groupOf(id));
    return groups.length > 0 && !this.hasLockedGroupMember(groups);
  }

  /** 解组：涉及组整组清 groupId（键删除投影），单事务一步 undo；
   *  选区保持原成员集不变（docs/03-render-and-interaction/selection-and-transform.md） */
  ungroupSelection(): void {
    const groups = collectInvolvedGroupIds(this.selector.selected$.value, (id) => this.groupOf(id));
    if (groups.length === 0 || this.hasLockedGroupMember(groups)) return;
    this.engine.transact(() => {
      for (const g of groups) {
        for (const m of this.membersOf(g)) {
          this.engine.getModelById(m)?.update({ groupId: undefined } as never);
        }
      }
    });
    this.history.stopCapturing();
  }

  /** ActionBar 组切换单钮单源（docs/03-render-and-interaction/selection-and-transform.md，拍板）：显示
   *  「解组」当且仅当选中集恰为一个整组，或兜底（涉组可解但编组不可行——
   *  否则死按钮）；其余一律「编组」（建组/多组合并/收编/Alt 改籍，参考
   *  Cmd+G 同款意图——点完选中恰成一整组，按钮随之翻「解组」）。
   *  禁用 = 编组态且不可组（含脑图/锚定线且不涉组，参考「显示但禁用」同款） */
  getGroupActionState(): { id: 'group' | 'ungroup'; disabled: boolean } {
    const ids = this.selector.selected$.value;
    const canGroup = ids.length >= 2 && ids.every((id) => this.isGroupable(id));
    const involved = collectInvolvedGroupIds(ids, (id) => this.groupOf(id));
    const canUngroup = involved.length > 0 && !this.hasLockedGroupMember(involved);
    // 「恰为一整个组」：唯一涉及组，且选中集 === 该组存活成员全集
    let exactlyOneWholeGroup = false;
    if (involved.length === 1) {
      const members = new Set(this.membersOf(involved[0]!));
      exactlyOneWholeGroup = ids.length === members.size && ids.every((id) => members.has(id));
    }
    const id = exactlyOneWholeGroup || (canUngroup && !canGroup) ? 'ungroup' : 'group';
    return { id, disabled: id === 'group' ? !canGroup : !canUngroup };
  }
}
