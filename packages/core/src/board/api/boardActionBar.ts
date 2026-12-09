/**
 * ActionBar schema v2 构建器（docs/01-architecture/overview.md）——自 app.ts 510-753 行
 * 逐字迁入（仅多选参与数改为回调注入）。不 import app.ts / boardCommands.ts：
 * 多选参与数 `() => number` 回调传入，避免为一行计数引入值环。
 */
import type { IActionBarItem, IActionBarOption, IActionBarSchema } from '../../types';
import type { IActionBarHost } from './boardHost';
import { SHAPE_BADGE_OPTIONS, SHAPE_TYPE_OPTIONS } from '../../widgets/shape/shapeService';
import {
  BPMN_SYMBOL_OPTIONS,
  isBpmnSymbolKind,
  SYMBOL_OPTIONS,
} from '../../widgets/symbol/symbolService';
import { resolveSymbolColor } from '../../widgets/symbol/symbolGeometry';
import { PEN_WIDTH_OPTIONS } from '../../widgets/pen/penService';
import { STICKY_COLOR_OPTIONS } from '../../widgets/sticky/stickyVm';
import { BRANCH_COLORS } from '../../widgets/tree/model/treeMapModel';
import { TREE_ORIENTATION_OPTIONS } from '../../widgets/tree/kinds/mind';
import {
  LINE_PALETTE,
  SHAPE_PALETTE,
  SHAPE_BORDER_PALETTE,
  SHAPE_BORDER_WIDTH_OPTIONS,
  swatches,
  TEXT_COLOR_PALETTE,
  typoItems,
} from '../../actionBarOptions';
import { darkenHex, numToHex } from '../../common/color';
import { frameActionBarItems } from '../../widgets/frame/frameActionBar';
import { lineActionBarItems } from '../../widgets/line/lineActionBar';
import { compartmentActionBarItems } from '../../widgets/compartment/compartmentActionBar';
import { lifelineActionBarItems } from '../../widgets/sequence/lifelineActionBar';

/**
 * ActionBar schema v2（docs/05-ui-and-platform/ui-layer.md，参考视频对齐）：单选按
 * 控件类型出样式项，多选仅通用动作。schema 是纯数据（字段名 + 中文文案 +
 * 选项图标/色块 + 当前值），@spinth/react 按 kind 渲染——多级形态：popover
 * 字段一级只占「当前值图标 + ▾」一个按钮位，选项收进二级面板；文字说明
 * 收进 tooltip（label）。**各类型只维护本函数内的 schema，样式与交互全部
 * 由 @spinth/react 统一承载**。collapsedParticipantCount 只在多选分支调用
 * （与原实现调用时机一致：单选分支不计算参与集）。
 */
export function buildActionBarSchema(
  host: IActionBarHost,
  collapsedParticipantCount: () => number,
): IActionBarSchema | null {
  const ids = host.selector?.selected$.value ?? [];
  if (ids.length === 0) return null;
  if (ids.length > 1) {
    // 多选：几何命令八键（docs/03-render-and-interaction/selection-and-transform.md）+ react 侧通用删除。禁用态按**可移动
    // 参与数**（与命令参与集同源 resolver——锚定线不计，处置：
    // 按选中数会让「形状+锚定线」2 选时对齐键可点但 no-op 死点击）；分布键
    // <3 参与者显示但禁用（参考同款）。参与数按组折叠后计（docs/03-render-and-interaction/selection-and-transform.md）：
    // 整组 = 1 个参与体
    const participants = collapsedParticipantCount();
    const alignDisabled = participants < 2;
    const distDisabled = participants < 3;
    // 组切换单钮（docs/03-render-and-interaction/selection-and-transform.md）：恰一整组/兜底态显示「解组」，其余「编组」
    // （合并/收编/改籍）；schema 随 widgetsChanged$ 重算——编组落库后选区
    // 不变，按钮自动翻转
    const g = host.group?.getGroupActionState() ?? { id: 'group' as const, disabled: true };
    return {
      type: '*',
      items: [
        {
          id: 'align-left',
          kind: 'action',
          label: '左对齐',
          icon: 'obj-align-left',
          disabled: alignDisabled,
        },
        {
          id: 'align-hcenter',
          kind: 'action',
          label: '水平居中对齐',
          icon: 'obj-align-hcenter',
          disabled: alignDisabled,
        },
        {
          id: 'align-right',
          kind: 'action',
          label: '右对齐',
          icon: 'obj-align-right',
          disabled: alignDisabled,
        },
        {
          id: 'align-top',
          kind: 'action',
          label: '顶对齐',
          icon: 'obj-align-top',
          disabled: alignDisabled,
        },
        {
          id: 'align-vcenter',
          kind: 'action',
          label: '垂直居中对齐',
          icon: 'obj-align-vcenter',
          disabled: alignDisabled,
        },
        {
          id: 'align-bottom',
          kind: 'action',
          label: '底对齐',
          icon: 'obj-align-bottom',
          disabled: alignDisabled,
        },
        {
          id: 'dist-h',
          kind: 'action',
          label: '横向分布',
          icon: 'obj-dist-h',
          disabled: distDisabled,
        },
        {
          id: 'dist-v',
          kind: 'action',
          label: '纵向分布',
          icon: 'obj-dist-v',
          disabled: distDisabled,
        },
        {
          id: g.id,
          kind: 'action',
          label: g.id === 'group' ? '编组' : '解组',
          icon: g.id,
          disabled: g.disabled,
        },
      ],
    };
  }
  const vm = host.vmEngine?.getVmById(ids[0]!);
  const model = vm ? host.engine?.getModelById(vm.id) : undefined;
  if (!vm || !model) return null;
  const data = model.toJSON() as unknown as Record<string, unknown>;
  switch (vm.type) {
    case 'SHAPE': {
      const badgeItem: IActionBarItem[] =
        data.shapeType === 'round-rect' && data.badge !== undefined
          ? [
              {
                id: 'badge',
                kind: 'popover',
                label: '任务标记',
                value: String(data.badge),
                options: SHAPE_BADGE_OPTIONS,
              },
            ]
          : [];
      return {
        type: vm.type,
        items: [
          // 图形类型四态（身份属性放首位；切换几何不变、文字内接随型自动重排
          // ——insetRectOf 渲染现成；解锁 ellipse/diamond 的 UI 入口）。
          // 选项与工具坞二级菜单同源（SHAPE_TYPE_OPTIONS 单源）
          {
            id: 'shapeType',
            kind: 'popover',
            label: '图形类型',
            value: String(data.shapeType ?? 'rect'),
            options: SHAPE_TYPE_OPTIONS,
          },
          {
            id: 'color',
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
            kind: 'popover',
            label: '边框色',
            value: String(data.borderColor ?? ''),
            allowCustomColor: true,
            // 未写过 borderColor = 渲染派生色（darkenHex(color,0.25)，shapeStyle
            // 单源同式）——触发钮显示派生色点而非 fallback 灰点；面板仍无
            // 「自动」选项（§22.1 拍板不提供还原入口）
            ...(data.borderColor
              ? {}
              : {
                  displaySwatch: numToHex(
                    darkenHex(
                      typeof data.color === 'string' && data.color.startsWith('#')
                        ? data.color
                        : '#e8f0fb',
                      0.25,
                    ),
                  ),
                }),
            options: swatches(SHAPE_BORDER_PALETTE),
          },
          {
            id: 'borderWidth',
            kind: 'popover',
            label: '边框宽',
            value: String(data.borderWidth ?? 1),
            options: SHAPE_BORDER_WIDTH_OPTIONS,
          },
          // 任务标记（docs/04-widgets-and-diagrams/bpmn.md）：仅已有 badge 的 round-rect 出现——
          // 普通流程图矩形零变化；'none' 由 styleCommands 转写 badge: undefined
          ...badgeItem,
          // 图形内文字排版（docs/03-render-and-interaction/text-and-editing.md）：def.align 传 center——形状文字默认居中，
          // 触发钮显示正确档位；字号/行高档后 reflowHeight 经 autoHeight 重排
          ...typoItems(data, { fontSize: 16, align: 'center', lineHeight: 1.5 }, true, true),
        ],
      };
    }
    case 'FRAME':
      // 容器样式五项（docs/04-widgets-and-diagrams/containers-and-frames.md）——items 拆至
      // widgets/frame/frameActionBar（审查 400 行拆分）
      return { type: vm.type, items: frameActionBarItems(data) };
    case 'LIFELINE':
      // 生命线：头部样式一项（docs/04-widgets-and-diagrams/sequence-diagram.md）——items 在
      // widgets/sequence/lifelineActionBar
      return { type: vm.type, items: lifelineActionBarItems(data) };
    case 'LINE':
      // 连线样式项——items 拆至 widgets/line/lineActionBar（时序图：
      // boardActionBar 已 382 行，文字位置项与生命线头部样式项同批加入）
      return { type: vm.type, items: lineActionBarItems(data) };
    case 'COMPARTMENT':
      return { type: vm.type, items: compartmentActionBarItems(data) };
    case 'PEN':
      return {
        type: vm.type,
        items: [
          {
            id: 'strokeWidth',
            kind: 'popover',
            label: '笔宽',
            value: String(data.strokeWidth ?? 4),
            options: PEN_WIDTH_OPTIONS,
          },
          {
            id: 'color',
            kind: 'popover',
            label: '颜色',
            value: String(data.color ?? ''),
            allowCustomColor: true,
            options: swatches(LINE_PALETTE),
          },
        ],
      };
    case 'STICKY':
      return {
        type: vm.type,
        items: [
          {
            id: 'color',
            kind: 'popover',
            label: '便签色',
            value: String(data.color ?? '#fff3b0'),
            allowCustomColor: true,
            options: STICKY_COLOR_OPTIONS,
          },
          ...typoItems(data, { fontSize: 15, align: 'left', lineHeight: 1.45 }, true, true),
        ],
      };
    case 'TEXT':
      // 排版项（docs/03-render-and-interaction/text-and-editing.md：value 带控件常量默认——触发钮显示当前档位/态）
      return {
        type: vm.type,
        items: typoItems(data, { fontSize: 16, align: 'left', lineHeight: 1.5 }, true, true),
      };
    case 'IMAGE':
      return { type: vm.type, items: [] };
    case 'SYMBOL':
      // 符号两件（docs/04-widgets-and-diagrams/symbols-and-network.md）：类型 popover 写 { symbol }、
      // 颜色 popover 写 { color }（经 updateSelectedStyle 的 color→fill:'solid'
      // 特判补写的 fill 键被 SymbolSchema strip，无害）；无「跟随主题」还原项
      // ——写入即固定（与 textColor/borderColor 同口径，docs/04-widgets-and-diagrams/widget-system.md 先例）；
      // 缺省触发钮如实显示主题墨色点（resolveSymbolColor 单源）
      return {
        type: vm.type,
        items: [
          {
            id: 'symbol',
            kind: 'popover',
            label: '符号类型',
            value: String(data.symbol ?? 'net-server'),
            // 分池（docs/04-widgets-and-diagrams/bpmn.md）：BPMN 事件/网关与网络/存储/文档分开，
            // 符号工具坞仍只列 SYMBOL_OPTIONS；未知 bpmn-* 也走 BPMN 池
            options: isBpmnSymbolKind(String(data.symbol ?? ''))
              ? BPMN_SYMBOL_OPTIONS
              : SYMBOL_OPTIONS,
          },
          {
            id: 'color',
            kind: 'popover',
            label: '颜色',
            value: String(data.color ?? ''),
            ...(data.color === undefined ? { displaySwatch: resolveSymbolColor(data) } : {}),
            options: swatches(TEXT_COLOR_PALETTE),
          },
        ],
      };
    case 'MIND_MAP':
    case 'ORG_CHART': {
      // 4.9 节点级选中：焦点为子节点时按节点出操作集（分支色仅 mind——自身
      // 落盘整棵子树继承）；根/无焦点走通用（删除 = 删整图）。
      // 折叠 toggle（docs/04-widgets-and-diagrams/tree-diagrams.md）：根/节点焦点统一，有子才出现
      const f = host.treeService?.getFocusedState();
      // 排列方向（specs §10.2）：图属性、根/节点焦点统一出现——仅 mind 多档
      // （org MVP 单档 top-down 不出，扩宽后自动出现）
      const orientationItem: IActionBarItem[] =
        vm.type === 'MIND_MAP'
          ? [
              {
                id: 'treeOrientation',
                kind: 'popover',
                label: '排列方向',
                value: host.treeService?.getFocusedOrientation() ?? 'horizontal',
                options: TREE_ORIENTATION_OPTIONS as unknown as IActionBarOption[],
              },
            ]
          : [];
      const collapseItem: IActionBarItem[] = f?.hasChildren
        ? [
            {
              id: 'treeCollapsed',
              kind: 'toggle',
              label: f.collapsed ? '展开子树' : '折叠子树',
              icon: f.collapsed ? 'expand' : 'collapse',
              value: f.collapsed,
            },
          ]
        : [];
      if (host.treeService?.isNodeFocused()) {
        // 分支色仅 mind（specs §4.3 org 忽略 lineColor——不渲染项即不可写）
        const lineColorItem: IActionBarItem[] =
          vm.type === 'MIND_MAP'
            ? [
                {
                  id: 'lineColor',
                  kind: 'popover',
                  label: '分支色',
                  value: host.treeService.getFocusedLineColor() ?? '',
                  options: swatches(BRANCH_COLORS),
                },
              ]
            : [];
        return {
          type: vm.type,
          items: [...lineColorItem, ...collapseItem, ...orientationItem],
        };
      }
      return { type: vm.type, items: [...collapseItem, ...orientationItem] };
    }
    default:
      return { type: vm.type, items: [] };
  }
}
