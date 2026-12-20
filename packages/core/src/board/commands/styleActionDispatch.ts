import type { IBoardCommandHost } from '../api/boardHost';

/**
 * 各控件域的非通用 ActionBar 动作分流器：
 * 返回 true 表示本域已消费该动作（无需进入通用 model.update 事务）。
 */
export type StyleActionHandler = (
  ctx: IBoardCommandHost,
  ids: readonly string[],
  patch: Record<string, unknown>,
) => boolean;

/** LINE：恢复自动路由 / 进起终点标签编辑 */
const handleLineAction: StyleActionHandler = (ctx, ids, patch) => {
  // 恢复自动路由（docs/03-render-and-interaction/connectors-and-routing.md）
  if (patch.lineType === 'reroute-auto') {
    const id = ids[0];
    if (ids.length === 1 && id) {
      ctx.engine!.transact(() => {
        ctx.lineService?.rerouteLine(id);
      });
      ctx.history?.stopCapturing();
    }
    return true;
  }
  // 两端标签入口：开 plain 会话，不写样式字段
  if (patch.textSide === 'start-label' || patch.textSide === 'end-label') {
    const id = ids[0];
    if (ids.length === 1 && id) {
      ctx.lineService?.enterEndLabelEdit(id, patch.textSide === 'start-label' ? 'start' : 'end');
    }
    return true;
  }
  return false;
};

/** TREE（MIND_MAP / ORG_CHART）：折叠 / 排列方向 / 节点分支色 */
const handleTreeAction: StyleActionHandler = (ctx, ids, patch) => {
  // 折叠 toggle（docs/04-widgets-and-diagrams/tree-diagrams.md）
  if (typeof patch.treeCollapsed === 'boolean') {
    ctx.treeService?.setCollapsedFocused(patch.treeCollapsed);
    return true;
  }
  // 排列方向：写图字段 orientation，一步撤销零节点写
  if (
    (patch.treeOrientation === 'horizontal' || patch.treeOrientation === 'vertical') &&
    ids.length === 1
  ) {
    ctx.treeService?.setOrientation(ids[0]!, patch.treeOrientation);
    return true;
  }
  // 脑图节点级选中的分支色写入分流
  if (ids.length === 1 && typeof patch.lineColor === 'string' && patch.lineColor.startsWith('#')) {
    const vm = ctx.vmEngine?.getVmById(ids[0]!);
    if (vm?.type === 'MIND_MAP' && ctx.treeService?.isNodeFocused()) {
      ctx.treeService.setFocusedNodeColor(patch.lineColor);
      return true;
    }
  }
  return false;
};

/** SEQUENCE：添加并行生命线 / 生成返回消息 */
const handleSequenceAction: StyleActionHandler = (ctx, ids, patch) => {
  if (patch.addParallelLifeline === true || patch.createReturnMessage === true) {
    const id = ids[0];
    if (ids.length === 1 && id) {
      if (patch.addParallelLifeline === true) ctx.sequence?.addParallelLifeline(id);
      else ctx.sequence?.createReturnMessage(id);
    }
    return true;
  }
  return false;
};

/** FRAME：移出容器 / 泳道数调整 */
const handleFrameAction: StyleActionHandler = (ctx, ids, patch) => {
  // 容器归属清父（docs/04-widgets-and-diagrams/containers-and-frames.md）
  if ('parentId' in patch && patch.parentId === undefined) {
    ctx.frame?.detachSelection();
    return true;
  }
  // 容器泳道（docs/04-widgets-and-diagrams/bpmn.md）：数字切换 / 追加 / 等分
  if (patch.laneCount !== undefined) {
    const id = ids[0];
    if (ids.length === 1 && id) {
      if (patch.laneCount === 'append') ctx.frame?.appendParallelLane(id);
      else if (patch.laneCount === 'equalize') ctx.frame?.equalizeLanes(id);
      else ctx.frame?.setLaneCount(id, Number(patch.laneCount));
    }
    return true;
  }
  return false;
};

/** COMPARTMENT：变体 / 构造型 / 分栏数（默认栏合并与 autoHeight 重排） */
const handleCompartmentAction: StyleActionHandler = (ctx, ids, patch) => {
  return ids.length === 1 && Boolean(ctx.compartment?.applyStyle(ids[0]!, patch));
};

const STYLE_ACTION_HANDLERS: readonly StyleActionHandler[] = [
  handleLineAction,
  handleTreeAction,
  handleSequenceAction,
  handleFrameAction,
  handleCompartmentAction,
];

/** 尝试将 ActionBar 特殊动作分流给对应控件域；命中返回 true */
export function dispatchSpecialStyleAction(
  ctx: IBoardCommandHost,
  ids: readonly string[],
  patch: Record<string, unknown>,
): boolean {
  for (const handler of STYLE_ACTION_HANDLERS) {
    if (handler(ctx, ids, patch)) return true;
  }
  return false;
}
