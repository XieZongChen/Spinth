/**
 * ActionBar schema v2 构建器（docs/05-ui-and-platform/ui-layer.md）：
 * 单选分派经 WIDGET_RUNTIME 纵向注册项执行，新增控件漏配即编译报错；
 * 多选参与数经 `() => number` 回调传入，仅在多选分支按需计算并避免与命令层形成值环。
 */
import type { IActionBarSchema, WIDGET_REGISTRY } from '../../types';
import { getAxisAnchor } from '../../traits/axisHostTrait';
import { WIDGET_RUNTIME } from '../assembly/widgetRuntime';
import type { IActionBarHost } from './boardHost';
import { buildMultiSelectItems } from './multiSelectActionBar';
import { decorateEfficiencyItems } from './efficiencyActionBar';

type WidgetType = keyof typeof WIDGET_REGISTRY;

function buildBaseActionBarSchema(
  host: IActionBarHost,
  collapsedParticipantCount: () => number,
): IActionBarSchema | null {
  const ids = host.selector.selected$.value;
  if (ids.length === 0) return null;
  if (ids.length > 1) {
    // 多选：对齐与分布收拢 + 公共样式交集；对齐禁用按可移动参与数（锚定线不计）
    return {
      type: '*',
      items: buildMultiSelectItems(host, ids, collapsedParticipantCount()),
    };
  }
  const first = ids[0];
  const vm = first ? host.vmEngine.getVmById(first) : undefined;
  const model = vm ? host.engine.getModelById(vm.id) : undefined;
  if (!vm || !model) return null;
  const data = model.toJSON() as unknown as Record<string, unknown>;
  const entry = WIDGET_RUNTIME[vm.type as WidgetType];
  return {
    type: vm.type,
    items: entry
      ? entry.buildActionBar(data, {
          axisOf: (id) => getAxisAnchor(host.vmEngine.getVmById(id)),
          tree: host.treeService,
        })
      : [],
  };
}

/** 公共入口：基础 schema + 锁定/格式刷效率动作（全锁只留解锁）。 */
export function buildActionBarSchema(
  host: IActionBarHost,
  collapsedParticipantCount: () => number,
): IActionBarSchema | null {
  const ids = host.selector.selected$.value;
  const schema = buildBaseActionBarSchema(host, collapsedParticipantCount);
  return schema ? decorateEfficiencyItems(schema, ids, host) : null;
}
