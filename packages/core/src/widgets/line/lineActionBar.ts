/**
 * 连线 ActionBar schema 项（自 boardActionBar 拆出——容器 frameActionBar 同款）：
 * 线型 / 线宽 / 虚线 / 双箭头 / 颜色 + 线上文字两项排版。id 全部与 schema 字段同名
 * ——走 updateSelectedStyle 通用通道；选项与工具坞二级菜单同源（LINE_TYPE_OPTIONS /
 * LINE_WIDTH_OPTIONS 单源）。
 */

import type { IActionBarItem, IActionBarOption } from '../../types';
import { ARROW_BAR_OPTIONS, LINE_PALETTE, swatches, typoItems } from '../../traits/actionBarTrait';
import { LINE_TYPE_OPTIONS, LINE_WIDTH_OPTIONS } from './lineService';

/** 线上文字位置 + 两端标签编辑入口：位置三项走 textSide；标签两项由
 *  styleCommands 分流到 LineService（id 不是 textSide 合法枚举值） */
export const LINE_TEXT_OPTIONS: IActionBarOption[] = [
  { id: 'on', label: '线上', icon: 'obj-align-vcenter' },
  { id: 'above', label: '上方', icon: 'obj-align-top' },
  { id: 'below', label: '下方', icon: 'obj-align-bottom' },
  { id: 'start-label', label: '起点标签', icon: 'text', action: true },
  { id: 'end-label', label: '终点标签', icon: 'text', action: true },
];

/** 恢复自动路由（手滑后的反悔入口）：选项 id 复用 lineType 键 → 经 updateSelectedStyle
 * 通道由 styleCommands 分流到 LineService.rerouteLine（不写样式字段） */
const REROUTE_AUTO_OPTION: IActionBarOption = {
  id: 'reroute-auto',
  label: '恢复自动路由',
  icon: 'connector',
  action: true,
};

/** 只有「ELBOWED ∧ pinned ∧ 至少一端锚定」才有可恢复的自动路由 */
function canRestoreAutoRoute(data: Record<string, unknown>): boolean {
  return (
    (data.lineType ?? 'STRAIGHT') === 'ELBOWED' &&
    data.pinned === true &&
    (Boolean(data.startNodeId) || Boolean(data.endNodeId))
  );
}

export function lineActionBarItems(
  data: Record<string, unknown>,
  opts: { axisMessage?: 'horizontal' | 'self' | null } = {},
): IActionBarItem[] {
  const items: IActionBarItem[] = [
    {
      id: 'lineType',
      group: 'form',
      kind: 'popover',
      label: '线型',
      value: String(data.lineType ?? 'STRAIGHT'),
      // 工具坞共享的 LINE_TYPE_OPTIONS 不动：只有 ActionBar 的 pinned 折线多一个动作项
      options: canRestoreAutoRoute(data)
        ? [...LINE_TYPE_OPTIONS, REROUTE_AUTO_OPTION]
        : LINE_TYPE_OPTIONS,
    },
    {
      id: 'strokeWidth',
      group: 'style',
      kind: 'popover',
      label: '线宽',
      value: String(data.strokeWidth ?? 2),
      options: LINE_WIDTH_OPTIONS,
    },
    {
      id: 'dashed',
      group: 'style',
      kind: 'toggle',
      label: '虚线',
      icon: 'select-all',
      value: Boolean(data.dashed),
    },
    {
      id: 'startArrow',
      group: 'style',
      kind: 'popover',
      label: '起点箭头',
      value: String(data.startArrow ?? 'none'),
      options: ARROW_BAR_OPTIONS,
    },
    {
      id: 'endArrow',
      group: 'style',
      kind: 'popover',
      label: '终点箭头',
      value: String(data.endArrow ?? 'arrow'),
      options: ARROW_BAR_OPTIONS,
    },
    {
      id: 'color',
      group: 'style',
      kind: 'popover',
      label: '颜色',
      value: String(data.color ?? ''),
      allowCustomColor: true,
      options: swatches(LINE_PALETTE),
    },
    ...typoItems(data, { fontSize: 12, align: 'left', lineHeight: 1.4 }, false, false, false),
    {
      // 线上文字位置（docs/04-widgets-and-diagrams/sequence-diagram.md）：「线上」的选项 id `on` 不是合法
      // 枚举值——styleCommands 转写为 textSide: undefined（读回即缺省）
      id: 'textSide',
      group: 'text',
      kind: 'popover',
      label: '文字与标签',
      value: data.textSide === 'above' || data.textSide === 'below' ? data.textSide : 'on',
      options: LINE_TEXT_OPTIONS,
    },
  ];
  // 时序图水平消息：一键生成配对返回消息（虚线返回不重复提供；动作 id 经 styleCommands 分流）
  if (opts.axisMessage === 'horizontal' && !data.dashed) {
    items.push({
      id: 'createReturnMessage',
      group: 'action',
      kind: 'action',
      label: '生成返回消息',
      icon: 'connector',
    });
  }
  return items;
}
