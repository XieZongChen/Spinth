/**
 * ActionBar 样式写入命令（docs/01-architecture/overview.md）：updateSelectedStyle
 * 不走 BoardCommands（避免给命令类加一个只有门面在用的方法）；BoardSDK.updateSelectedStyle
 * 一行委托至此，公开签名不变。自带 editable 判断与锁定过滤。
 */
import type { IBoardCommandHost } from '../api/boardHost';
import { filterUnlockedIds, lockedSkippedCode } from '../../platform/selector/lockOps';
import type { LifelineData } from '../../types';
import { dispatchSpecialStyleAction } from './styleActionDispatch';
import { normalizeStylePatch } from './stylePatchNormalize';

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

  // 非通用样式字段（动作项 / 树字段 / 泳道 / 分栏结构等）由各控件域分流消费
  if (dispatchSpecialStyleAction(ctx, ids, patch)) return;

  const patch2 = normalizeStylePatch(patch);
  // 切回折线 = 自动路由接管：重路由并入本事务（切型 + 重路由一步撤销）；线型实际有变才触发
  const toElbowed = patch2.lineType === 'ELBOWED';
  // 头部样式切换（docs/04-widgets-and-diagrams/sequence-diagram.md）：轴顶随头区高移动，锚定消息同事务重算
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
    // 高度重排：外部改字号/行高/切图形类型需显式重测，在 stopCapturing 前并入同一撤销项
    for (const id of ids) {
      ctx.textService?.reflowHeight(id);
    }
  }
  // 形状类型切换（docs/04-widgets-and-diagrams/flowchart.md §3）：VM state 微任务合批，
  // 收口延后一拍让 state-diff 触发的锚定线重路由并入同一步撤销
  if (patch2.shapeType !== undefined) {
    queueMicrotask(() => ctx.history?.stopCapturing());
    return;
  }
  ctx.history?.stopCapturing();
}
