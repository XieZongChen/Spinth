/**
 * 容器 ActionBar schema 项（docs/04-widgets-and-diagrams/containers-and-frames.md，自 boardActionBar 拆出
 * ——审查 400 行拆分）：背景/边框色/线型/宽/标题位置五项。id 全部与 schema
 * 字段同名——走 updateSelectedStyle 通用通道（color 'none' → fill:'none'
 * 分流在 styleCommands 前置，SHAPE 同款自动继承）。
 */
import type { IActionBarItem, IActionBarOption } from '../../types';
import { FRAME_MAX_LANES } from './frameLaneOps';
import {
  SHAPE_BORDER_WIDTH_OPTIONS,
  SHAPE_PALETTE,
  SHAPE_BORDER_PALETTE,
  swatches,
} from '../../traits/actionBarTrait';
import { resolveFrameBorderColor } from './frameVm';

export function frameActionBarItems(data: Record<string, unknown>): IActionBarItem[] {
  // 泳道项横/纵双态都出：1 = 单泳道池；2..4 = 多泳道（lanes 允许 5..8，UI 只暴露 1..4）。
  // 追加 / 等分为动作项（id 复用 laneCount 键 → styleCommands 分流；不写样式字段）
  const lanes = Array.isArray(data.lanes) ? data.lanes : undefined;
  const laneCount = lanes && lanes.length >= 2 ? Math.min(4, lanes.length) : 1;
  const laneOptions: IActionBarOption[] = [
    { id: '1', label: '单泳道', text: '1' },
    { id: '2', label: '双泳道', text: '2' },
    { id: '3', label: '三泳道', text: '3' },
    { id: '4', label: '四泳道', text: '4' },
  ];
  if ((lanes?.length ?? 1) < FRAME_MAX_LANES) {
    laneOptions.push({ id: 'append', label: '追加泳道 (+)', icon: 'add', action: true });
  }
  if (data.laneRatios !== undefined) {
    laneOptions.push({
      id: 'equalize',
      label: '等分泳道高度/宽度',
      icon: 'obj-dist-v',
      action: true,
    });
  }
  const laneItem: IActionBarItem[] = [
    {
      id: 'laneCount',
      group: 'form',
      kind: 'popover',
      label: '泳道',
      value: String(laneCount),
      options: laneOptions,
    },
  ];
  return [
    {
      id: 'color',
      group: 'style',
      kind: 'popover',
      label: '背景色',
      // 无填充时 value='none'（触发钮显示「无填充」图标、面板 aria-checked
      // 如实反映 fill 态——data.color 保留旧值只是渲染不读，UI 不得说谎）
      value: data.fill === 'none' ? 'none' : String(data.color ?? ''),
      allowCustomColor: true,
      options: [...swatches(SHAPE_PALETTE), { id: 'none', label: '无填充', icon: 'border-none' }],
    },
    {
      id: 'borderColor',
      group: 'style',
      kind: 'popover',
      label: '边框色',
      value: String(data.borderColor ?? ''),
      // 未写过 = 明暗自适应默认边框（非 SHAPE 的填充派生口径）
      ...(data.borderColor ? {} : { displaySwatch: resolveFrameBorderColor(data) }),
      allowCustomColor: true,
      options: swatches(SHAPE_BORDER_PALETTE),
    },
    {
      id: 'borderStyle',
      group: 'style',
      kind: 'popover',
      label: '边框线型',
      value: String(data.borderStyle ?? 'solid'),
      options: [
        { id: 'solid', label: '实线', icon: 'border-solid' },
        { id: 'dashed', label: '虚线', icon: 'border-dashed' },
        { id: 'none', label: '无边框', icon: 'border-none' },
      ],
    },
    {
      id: 'borderWidth',
      group: 'style',
      kind: 'popover',
      label: '边框宽',
      value: String(data.borderWidth ?? 1),
      options: SHAPE_BORDER_WIDTH_OPTIONS,
    },
    {
      id: 'headerSide',
      group: 'form',
      kind: 'popover',
      label: '标题位置',
      value: String(data.headerSide ?? 'top'),
      options: [
        { id: 'top', label: '顶部' },
        { id: 'left', label: '左侧' },
      ],
    },
    ...laneItem,
  ];
}
