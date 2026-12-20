/**
 * ActionBar 样式写入命令（docs/01-architecture/overview.md Step 4）——updateSelectedStyle
 * 不走 BoardCommands（避免给命令类加一个只有
 * 门面在用的方法）；BoardSDK.updateSelectedStyle 一行委托至此，公开签名不变。
 * 自带 editable 判断（与命令层 assertEditable 语义同源，独立守卫）。
 */
import type { IBoardCommandHost } from '../api/boardHost';
import { filterUnlockedIds, lockedSkippedCode } from '../../platform/selector/lockOps';
import type { LifelineData } from '../../types';

/** ActionBar 样式写入：一个事务覆盖全部选中（schema 字段经 zod strip 防越权） */
export function updateSelectedStyle(ctx: IBoardCommandHost, patch: Record<string, unknown>): void {
  const selected = ctx.selector?.selected$.value ?? [];
  const ids = filterUnlockedIds(ctx.engine, selected);
  if (ids.length === 0 || !ctx.viewport?.editable$.value) return;
  if (ids.length < selected.length) {
    ctx.selector?.onLockedHint?.(lockedSkippedCode(selected.length - ids.length));
  }
  // 样式编辑不是连拍动作：智能等距记忆回到默认偏移
  ctx.duplicate?.reset();
  // 恢复自动路由（docs/03-render-and-interaction/connectors-and-routing.md）：LINE ActionBar
  // 把该动作挂在 lineType popover 的选项上（选项 id 复用 lineType 键 → 走本通道）。
  // rerouteLine 自带同值守卫与 pinned:false 写；单事务 + 收口 = 一步撤销，不碰样式字段
  if (patch.lineType === 'reroute-auto') {
    const id = ids[0];
    if (ids.length === 1 && id) {
      ctx.engine!.transact(() => {
        ctx.lineService?.rerouteLine(id);
      });
      ctx.history?.stopCapturing();
    }
    return;
  }
  // 折叠 toggle（docs/04-widgets-and-diagrams/tree-diagrams.md）：文档写走 TreeService，不进通用
  // widget update（collapsed 是树内字段非 schema 字段；只读闸门沿用上方 editable）
  if (typeof patch.treeCollapsed === 'boolean') {
    ctx.treeService?.setCollapsedFocused(patch.treeCollapsed);
    return;
  }
  // 排列方向（specs §10.2 图属性）：写图字段 orientation，一步撤销零节点写
  if (
    (patch.treeOrientation === 'horizontal' || patch.treeOrientation === 'vertical') &&
    ids.length === 1
  ) {
    ctx.treeService?.setOrientation(ids[0]!, patch.treeOrientation);
    return;
  }
  // 时序图快捷动作（docs/04-widgets-and-diagrams/sequence-diagram.md §3.9/§3.10）：ActionBar 动作项 id
  // 复用 updateSelectedStyle 通道，分流到 SequenceService（reroute-auto / parentId 同款先例）
  if (patch.addParallelLifeline === true || patch.createReturnMessage === true) {
    const id = ids[0];
    if (ids.length === 1 && id) {
      if (patch.addParallelLifeline === true) ctx.sequence?.addParallelLifeline(id);
      else ctx.sequence?.createReturnMessage(id);
    }
    return;
  }
  // 容器归属清父（docs/04-widgets-and-diagrams/containers-and-frames.md）：右键「移出容器」经通用样式
  // 通道分流到 FrameService——I5 归属写唯一入口（同 treeCollapsed 分流先例）
  if ('parentId' in patch && patch.parentId === undefined) {
    ctx.frame?.detachSelection();
    return;
  }
  // 容器泳道（docs/04-widgets-and-diagrams/bpmn.md）：不是 schema 直写字段——数字切换 /
  // 追加 / 等分都经 FrameService 单事务落库（同 parentId 清父的分流先例）
  if (patch.laneCount !== undefined) {
    const id = ids[0];
    if (ids.length === 1 && id) {
      if (patch.laneCount === 'append') ctx.frame?.appendParallelLane(id);
      else if (patch.laneCount === 'equalize') ctx.frame?.equalizeLanes(id);
      else ctx.frame?.setLaneCount(id, Number(patch.laneCount));
    }
    return;
  }
  // 分栏控件：变体 / 构造型 / 分栏数需要默认栏合并与 autoHeight 重排，
  // 先于通用 update 分流；其它样式键（颜色/边框色）继续走通用通道
  if (ids.length === 1 && ctx.compartment?.applyStyle(ids[0]!, patch)) return;
  // 两端标签入口：popover 的「起点标签 / 终点标签」不是 textSide
  // 合法值——分流到 LineService 开 plain 会话，不写样式字段（treeCollapsed 先例）
  if (patch.textSide === 'start-label' || patch.textSide === 'end-label') {
    const id = ids[0];
    if (ids.length === 1 && id) {
      ctx.lineService?.enterEndLabelEdit(id, patch.textSide === 'start-label' ? 'start' : 'end');
    }
    return;
  }
  // 4.9：脑图节点级选中的样式写入分流（分支色走 TreeService 落节点，
  // 不经 widget 级 update——MIND_MAP schema 对树内字段是放行的 z.unknown）
  if (ids.length === 1 && typeof patch.lineColor === 'string' && patch.lineColor.startsWith('#')) {
    const vm = ctx.vmEngine?.getVmById(ids[0]!);
    if (vm?.type === 'MIND_MAP' && ctx.treeService?.isNodeFocused()) {
      ctx.treeService.setFocusedNodeColor(patch.lineColor);
      return;
    }
  }
  // 排版档位数值化（option id 是数字串，schema 期望 number——同 lineColor
  // hex 特判的 per-字段分流先例；per-字段条件覆写，不给 patch 引入不存在的键）
  const patch2: Record<string, unknown> = { ...patch };
  if (patch.fontSize !== undefined) patch2.fontSize = Number(patch.fontSize);
  if (patch.strokeWidth !== undefined) patch2.strokeWidth = Number(patch.strokeWidth);
  if (patch.lineHeight !== undefined) patch2.lineHeight = Number(patch.lineHeight);
  if (patch.borderWidth !== undefined) patch2.borderWidth = Number(patch.borderWidth);
  // SHAPE 填充 popover 分流（docs/04-widgets-and-diagrams/flowchart.md）：「无填充」选项 id
  // 复用 color 字段传 'none'——core 侧转写 fill:'none'（不落非法 color）；
  // 显式选色板色 = 要填充，fill 复位 'solid'。LINE/PEN/STICKY 的 color 是
  // 纯 hex 色板（无 none 项），fill 键经各自 schema strip，不受影响
  if (patch.color === 'none') {
    delete patch2.color;
    patch2.fill = 'none';
  } else if (typeof patch.color === 'string' && patch.color.startsWith('#')) {
    patch2.fill = 'solid';
  }
  // 线上文字位置（docs/04-widgets-and-diagrams/sequence-diagram.md）：「线上」的选项 id `on` 不是合法枚举
  // 值——转写为 textSide: undefined。Yjs 对 undefined 不删键：键以 undefined 值留存，
  // 读回即缺省（groupId / parentId / lifelineId 清除同款）
  if (patch.textSide === 'on') patch2.textSide = undefined;
  // 任务标记「无」（docs/04-widgets-and-diagrams/bpmn.md）：'none' 不是 ShapeBadge 合法值——
  // 转写为 badge: undefined（Yjs 键留存 undefined，读回即缺省）
  if (patch.badge === 'none') patch2.badge = undefined;
  // 切回折线 = 自动路由接管：重路由并入本事务（切型 + 重路由一步撤销）。不交给
  // vm 的 lineType diff——那是微任务相，本事务已关、stopCapturing 已过，写入会
  // 裂成独立撤销项；undo·redo 落回 ELBOWED 同样带 lineType diff，在那里重路由
  // 会覆盖恢复出来的历史路由（含 pinned）并清空重做栈。线型实际有变才触发
  // （重复点选当前项幂等）；rerouteLine 自带非线/自由线早退
  const toElbowed = patch2.lineType === 'ELBOWED';
  // 头部样式切换（docs/04-widgets-and-diagrams/sequence-diagram.md）：轴顶随头区高移动，锚定消息要在同一
  // 事务内按新轴重算——同切回折线：不交给 vm diff（微任务相晚于本事务的
  // stopCapturing，写入会裂成独立撤销项）。头部样式实际有变才触发
  const headTo = patch2.head === 'box' || patch2.head === 'actor' ? patch2.head : undefined;
  ctx.engine!.transact(() => {
    for (const id of ids) {
      const model = ctx.engine?.getModelById(id);
      const prev = model?.toJSON() as
        | {
            lineType?: string;
            head?: LifelineData['head'];
            lanes?: string[];
            laneRatios?: number[];
          }
        | undefined;
      const wasElbowed = toElbowed && prev?.lineType === 'ELBOWED';
      model?.update(patch2 as never);
      // 表头换向（顶 ↔ 左）：泳道保留，比例归一（行/列的生长轴不同，旧比例无意义）
      const sideTo = patch2.headerSide === 'top' || patch2.headerSide === 'left';
      if (sideTo && prev?.laneRatios !== undefined && (prev.lanes?.length ?? 0) >= 2) {
        model?.update({ laneRatios: undefined } as never);
      }
      if (toElbowed && !wasElbowed) ctx.lineService?.rerouteLine(id);
      if (headTo !== undefined && prev && prev.head !== headTo) {
        ctx.sequence?.onHeadChanged(id, prev.head);
      }
    }
  });
  if (
    patch2.fontSize !== undefined ||
    patch2.lineHeight !== undefined ||
    patch2.fontFamily !== undefined ||
    patch2.shapeType !== undefined
  ) {
    // 高度重排：autoHeight 只在编辑提交路径触发，外部改字号/行高/切图形类型
    // （内接几何变化，docs/03-render-and-interaction/text-and-editing.md autoHeight）需显式重测——在主事务后、
    // stopCapturing 前，reflowHeight 的事务并入同一撤销项
    for (const id of ids) {
      ctx.textService?.reflowHeight(id);
    }
  }
  // 形状类型切换（docs/04-widgets-and-diagrams/flowchart.md §3）：轮廓锚点随型变化，锚定线
  // 端点要重算。VM state 是微任务合批（先于这里入队），本相 eager 重路由仍读到旧
  // shapeType——把收口延后一拍（quick-add 同款先例），让 assemblyCore 的 state-diff
  // 重路由写入并入同一步撤销。
  if (patch2.shapeType !== undefined) {
    queueMicrotask(() => ctx.history?.stopCapturing());
    return;
  }
  ctx.history?.stopCapturing();
}
