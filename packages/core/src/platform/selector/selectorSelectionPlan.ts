import type { IPointerEventInfo } from '../../types';

/** 编组选择层最小投影（避免平台选择规划反向依赖具体 GroupService） */
export interface ISelectionGroupLookup {
  toggleIds(ids: string[], hitId: string): string[];
  expandIds(ids: string[]): string[];
}

export interface ISelectionDownPlan {
  ids: string[];
  selectionChanged: boolean;
  /** 按下时该件已在选区（松手未拖动 = 单击已选中 → 激活编辑） */
  wasSelected: boolean;
  /** 本次按下可进入 Alt+拖拽克隆候选（shift 不进入；普通拖拽可中途按 Alt 进入） */
  cloneCandidate: boolean;
  /** Alt+点击已选中件：按下先不拆组，未拖动松手才降为单体直选 */
  altClickTarget: string | null;
}

/**
 * 指针按下时的选择语义（docs/03-render-and-interaction/selection-and-transform.md）：
 * 从 SelectorService 抽出的纯判定，覆盖 shift 组原子切换、Alt 进组直选、
 * 普通组扩展与「已选中保持」。Alt 已选中件延迟拆组——拖动可转为克隆整个选区。
 */
export function planSelectionDown(args: {
  topId: string;
  e: Pick<IPointerEventInfo, 'shiftKey' | 'altKey'>;
  current: string[];
  groups: ISelectionGroupLookup | null;
}): ISelectionDownPlan {
  const { topId, e, current, groups } = args;
  const wasSelected = !e.shiftKey && current.includes(topId);

  if (e.shiftKey) {
    const ids = groups
      ? groups.toggleIds(current, topId)
      : current.includes(topId)
        ? current.filter((id) => id !== topId)
        : [...current, topId];
    return {
      ids,
      selectionChanged: true,
      wasSelected,
      cloneCandidate: false,
      altClickTarget: null,
    };
  }

  if (e.altKey) {
    if (current.includes(topId)) {
      // 多选/整组选中：保留当前集合进入拖拽候选；未拖动松手才 setSelected([top])
      return {
        ids: current,
        selectionChanged: false,
        wasSelected: true,
        cloneCandidate: true,
        altClickTarget: topId,
      };
    }
    // 原 Alt 进组契约：跳过组扩展，直选单体；拖动则克隆该单体
    return {
      ids: [topId],
      selectionChanged: true,
      wasSelected,
      cloneCandidate: true,
      altClickTarget: null,
    };
  }

  if (!current.includes(topId)) {
    const ids = groups ? groups.expandIds([topId]) : [topId];
    return {
      ids,
      selectionChanged: true,
      wasSelected,
      // 无 Alt 起拖也可在拖拽途中按 Alt 进入克隆；轴会话由 DragState.axis 阻止
      cloneCandidate: true,
      altClickTarget: null,
    };
  }

  return {
    ids: current,
    selectionChanged: false,
    wasSelected,
    cloneCandidate: true,
    altClickTarget: null,
  };
}
