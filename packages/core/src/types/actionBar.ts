// ---------------------------------------------------------------------------
// ActionBar schema v2（docs/05-ui-and-platform/ui-layer.md：选中浮动操作栏，schema 驱动动态渲染；
//  参考视频对齐——多级化：bar 一级只放「当前值图标 + ▾」单按钮，
// 选项收进二级面板；文字提示收进 tooltip。segmented/color kind 退役）
// ----------------------------------------------------------------------------

import type { TreeOrientation } from './tree';

export type ActionBarItemKind = 'toggle' | 'popover' | 'action';

export interface IActionBarOption {
  id: string;
  /** 中文名（面板选项 tooltip / aria 兜底文案） */
  label: string;
  /** Icon 语义名（图标选项；色块选项用 swatch；文本选项用 text——三选一） */
  icon?: string;
  /** 色块选项的 hex 渲染色 */
  swatch?: string;
  /** 文本选项的显示字（字号档位等数字型值，docs/03-render-and-interaction/text-and-editing.md per-实例排版） */
  text?: string;
  /** 选项点击会打开编辑会话（如 LINE 两端标签）：面板关闭但不回焦触发钮——
   *  回焦会 blur 刚建立的 plain 编辑器并立刻提交退出 */
  action?: boolean;
  /** 选项级禁用（如 2 选时对齐可用、分布禁用） */
  disabled?: boolean;
}

export interface IActionBarItem {
  /** 语义键：popover/toggle = updateSelectedStyle 的 patch 键；action = 动作 id（commands 层分发，docs/03-render-and-interaction/selection-and-transform.md） */
  id: string;
  kind: ActionBarItemKind;
  /** 控件中文文案（一级按钮 tooltip + aria-label） */
  label: string;
  /** 可选快捷键提示（仅用于 Tooltip 键帽展示，不参与 aria-label） */
  shortcut?: string;
  /** toggle/action：图标语义名 */
  icon?: string;
  /** popover：当前值（option id，触发钮显示其图标/色点）；toggle：boolean */
  value?: string | boolean;
  /** 触发钮兜底色点（value 无匹配选项时——如边框色缺省的「随填充派生色」；
   *  只影响显示，不新增面板选项、不参与 aria-checked） */
  displaySwatch?: string;
  /** popover 选项（图标型 / 色块型） */
  options?: IActionBarOption[];
  /** action：不可用时的禁用态（分布键 <3 选中，参考同款） */
  disabled?: boolean;
  /** 颜色 popover 是否显示自定义取色行（#RRGGBB 校验后写回） */
  allowCustomColor?: boolean;
  /** 视觉分组：相邻项 group 不同时在 ActionBar 插入竖向分隔线 */
  group?: 'form' | 'style' | 'text' | 'action';
}

export interface IActionBarSchema {
  /** 单选时的控件类型；多选为 '*'（仅通用动作） */
  type: string;
  items: IActionBarItem[];
  /** 全锁精简态：只渲染 items（隐藏导出/删除等固定尾部） */
  lockedOnly?: boolean;
}

/** 脑图焦点节点 +/- 按钮定位源（docs/05-ui-and-platform/ui-layer.md；bounds = canvas 局部坐标，同 ActionBar 语义） */
export interface IMindAddButtonsState {
  bounds: { x: number; y: number; width: number; height: number };
  /** 根节点：左右均显示建子按钮、无同级/删除 */
  isRoot: boolean;
  /** 焦点节点侧向（沿父链继承；isRoot 时恒 right） */
  direction: 'left' | 'right';
  /** 左/右建子按钮的 x 基准边（canvas 局部坐标）：焦点节点边缘与同侧子树
   *  最远端取外——按钮不再压住子节点（样式实测） */
  slotLeft: number;
  slotRight: number;
}

/** 树形图族 + 按钮槽位（docs/04-widgets-and-diagrams/tree-diagrams.md）：槽位由 core
 *  按 kind/orientation 计算（屏幕坐标、未钳制——钳制是 react 层职责）；
 *  child 槽带逻辑侧（mind vertical 时 left=上、right=下；org 无侧） */
export interface ITreeAddButtonsState {
  kind: 'MIND_MAP' | 'ORG_CHART';
  orientation: TreeOrientation;
  isRoot: boolean;
  /** 焦点节点屏幕 bounds（canvas 局部，同 ActionBar 语义） */
  bounds: { x: number; y: number; width: number; height: number };
  slots: Array<{
    key: 'child' | 'sibling';
    side?: 'left' | 'right';
    left: number;
    top: number;
  }>;
}
