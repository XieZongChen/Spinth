/**
 * ActionBar schema v2 构建器（docs/05-ui-and-platform/ui-layer.md）：
 * 按 WIDGET_REGISTRY 键表查表分派至各控件自有的 xxxActionBarItems，新增控件漏配即编译报错。
 * 多选参与数经 `() => number` 回调传入，仅在多选分支按需计算并避免与命令层形成值环。
 */
import type { IActionBarItem, IActionBarSchema, WIDGET_REGISTRY } from '../../types';
import type { IActionBarHost } from './boardHost';
import { shapeActionBarItems } from '../../widgets/shape/shapeActionBar';
import { textActionBarItems } from '../../widgets/text/textActionBar';
import { lineActionBarItems } from '../../widgets/line/lineActionBar';
import { axisMessageKind } from '../../widgets/line/anchor/lineAxisMessage';
import { penActionBarItems } from '../../widgets/pen/penActionBar';
import { stickyActionBarItems } from '../../widgets/sticky/stickyActionBar';
import { symbolActionBarItems } from '../../widgets/symbol/symbolActionBar';
import { frameActionBarItems } from '../../widgets/frame/frameActionBar';
import { lifelineActionBarItems } from '../../widgets/sequence/lifelineActionBar';
import { compartmentActionBarItems } from '../../widgets/compartment/compartmentActionBar';
import { treeActionBarItems } from '../../widgets/tree/treeActionBar';
import { buildMultiSelectItems } from './multiSelectActionBar';
import { decorateEfficiencyItems } from './efficiencyActionBar';

type WidgetType = keyof typeof WIDGET_REGISTRY;
type ActionBarBuilder = (data: Record<string, unknown>, host: IActionBarHost) => IActionBarItem[];

export const ACTION_BAR_BUILDERS: Record<WidgetType, ActionBarBuilder> = {
  SHAPE: (data) => shapeActionBarItems(data),
  TEXT: (data) => textActionBarItems(data),
  LINE: (data, host) => {
    // 水平消息判定用 vmEngine 的轴查询现算（不新增 host 依赖）：
    // 只有「两端锚在两个不同轴宿主、非 pinned 的直线」才出「生成返回消息」
    const axisMessage = axisMessageKind(
      {
        lineType: String(data.lineType ?? 'STRAIGHT'),
        pinned: data.pinned === true,
        startNodeId: typeof data.startNodeId === 'string' ? data.startNodeId : null,
        endNodeId: typeof data.endNodeId === 'string' ? data.endNodeId : null,
      },
      (id) => host.vmEngine?.getVmById(id)?.getAxisAnchor?.() ?? null,
    );
    return lineActionBarItems(data, { axisMessage });
  },
  PEN: (data) => penActionBarItems(data),
  STICKY: (data) => stickyActionBarItems(data),
  IMAGE: () => [],
  SYMBOL: (data) => symbolActionBarItems(data),
  FRAME: (data) => frameActionBarItems(data),
  LIFELINE: (data) => lifelineActionBarItems(data),
  ACTIVATION: () => [],
  COMPARTMENT: (data) => compartmentActionBarItems(data),
  MIND_MAP: (_data, host) => treeActionBarItems('MIND_MAP', host.treeService),
  ORG_CHART: (_data, host) => treeActionBarItems('ORG_CHART', host.treeService),
};

function buildBaseActionBarSchema(
  host: IActionBarHost,
  collapsedParticipantCount: () => number,
): IActionBarSchema | null {
  const ids = host.selector?.selected$.value ?? [];
  if (ids.length === 0) return null;
  if (ids.length > 1) {
    // 多选：对齐与分布收拢 + 公共样式交集；对齐禁用按可移动参与数（锚定线不计）
    return {
      type: '*',
      items: buildMultiSelectItems(host, ids, collapsedParticipantCount()),
    };
  }
  const vm = host.vmEngine?.getVmById(ids[0]!);
  const model = vm ? host.engine?.getModelById(vm.id) : undefined;
  if (!vm || !model) return null;
  const data = model.toJSON() as unknown as Record<string, unknown>;
  const builder = ACTION_BAR_BUILDERS[vm.type as WidgetType];
  return { type: vm.type, items: builder ? builder(data, host) : [] };
}

/** 公共入口：基础 schema + 锁定/格式刷效率动作（全锁只留解锁）。 */
export function buildActionBarSchema(
  host: IActionBarHost,
  collapsedParticipantCount: () => number,
): IActionBarSchema | null {
  const ids = host.selector?.selected$.value ?? [];
  const schema = buildBaseActionBarSchema(host, collapsedParticipantCount);
  return schema ? decorateEfficiencyItems(schema, ids, host) : null;
}
