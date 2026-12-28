import type { IActionBarItem } from '../../types';
import {
  SHAPE_BORDER_PALETTE,
  SHAPE_BORDER_WIDTH_OPTIONS,
  SHAPE_PALETTE,
  swatches,
  typoItems,
} from '../../traits/actionBarTrait';
import { SHAPE_BADGE_OPTIONS, SHAPE_TYPE_OPTIONS } from './shapeService';
import { derivedBorderHexForFill } from './shapeStyle';

/** SHAPE 控件单选 ActionBar 项（docs/04-widgets-and-diagrams/flowchart.md） */
export function shapeActionBarItems(data: Record<string, unknown>): IActionBarItem[] {
  const badgeItem: IActionBarItem[] =
    data.shapeType === 'round-rect' && data.badge !== undefined
      ? [
          {
            id: 'badge',
            group: 'form',
            kind: 'popover',
            label: '任务标记',
            value: String(data.badge),
            options: SHAPE_BADGE_OPTIONS,
          },
        ]
      : [];
  return [
    // 图形类型四态（身份属性放首位；切换几何不变、文字内接随型自动重排
    // ——insetRectOf 渲染现成；选项与工具坞二级菜单同源）
    {
      id: 'shapeType',
      group: 'form',
      kind: 'popover',
      label: '图形类型',
      value: String(data.shapeType ?? 'rect'),
      options: SHAPE_TYPE_OPTIONS,
    },
    {
      id: 'color',
      group: 'style',
      kind: 'popover',
      label: '填充色',
      // 无填充时 value='none'（触发钮显示「无填充」图标、面板 aria-checked
      // 如实反映 fill 态——data.color 保留旧值只是渲染不读，UI 不得说谎）
      value: data.fill === 'none' ? 'none' : String(data.color ?? ''),
      allowCustomColor: true,
      options: [
        ...swatches(SHAPE_PALETTE),
        // 无填充（docs/04-widgets-and-diagrams/flowchart.md）：只描边不填充的注释框。
        // 选项 id 'none' 与 fill 两态复用——写入分流在 styleCommands 前置
        // （color popover 的 none 写 fill:'none'，色板项写 color 并复位 fill）
        { id: 'none', label: '无填充', icon: 'border-none' },
      ],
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
      id: 'borderColor',
      group: 'style',
      kind: 'popover',
      label: '边框色',
      value: String(data.borderColor ?? ''),
      allowCustomColor: true,
      // 未写过 borderColor = 渲染派生色（derivedBorderHexForFill 与 shapeStyle
      // 同源）——触发钮显示派生色点而非 fallback 灰点；面板仍无「自动」选项
      ...(data.borderColor
        ? {}
        : {
            displaySwatch: derivedBorderHexForFill(
              typeof data.color === 'string' && data.color.startsWith('#') ? data.color : '#e8f0fb',
            ),
          }),
      options: swatches(SHAPE_BORDER_PALETTE),
    },
    {
      id: 'borderWidth',
      group: 'style',
      kind: 'popover',
      label: '边框宽',
      value: String(data.borderWidth ?? 1.5),
      options: SHAPE_BORDER_WIDTH_OPTIONS,
    },
    // 任务标记（docs/04-widgets-and-diagrams/bpmn.md）：仅已有 badge 的 round-rect 出现——
    // 普通流程图矩形零变化；'none' 由 styleCommands 转写 badge: undefined
    ...badgeItem,
    // 图形内文字排版（docs/03-render-and-interaction/text-and-editing.md）：def.align 传 center——形状文字默认居中，
    // 触发钮显示正确档位；字号/行高档后 reflowHeight 经 autoHeight 重排
    ...typoItems(data, { fontSize: 14, align: 'center', lineHeight: 1.5 }, true, true),
  ];
}
