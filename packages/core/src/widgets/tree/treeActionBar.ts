import type { IActionBarItem, IActionBarOption, TreeWidgetType } from '../../types';
import { swatches } from '../../traits/actionBarTrait';
import { TREE_ORIENTATION_OPTIONS } from './kinds/mind';
import { BRANCH_COLORS } from './model/treeMapModel';

/** 树形图 ActionBar 所需的最小焦点只读接口 */
export interface ITreeActionBarReader {
  getFocusedState(): { hasChildren: boolean; collapsed: boolean } | null | undefined;
  getFocusedOrientation(): string | null | undefined;
  isNodeFocused(): boolean;
  getFocusedLineColor(): string | null | undefined;
}

/**
 * MIND_MAP / ORG_CHART 单选 ActionBar 项（docs/04-widgets-and-diagrams/tree-diagrams.md）：
 * 焦点为子节点时按节点出操作集（分支色仅 mind——自身落盘整棵子树继承）；
 * 根/无焦点走通用（删除 = 删整图）；折叠 toggle 有子才出现。
 */
export function treeActionBarItems(
  type: TreeWidgetType,
  treeService: ITreeActionBarReader | null | undefined,
): IActionBarItem[] {
  const f = treeService?.getFocusedState();
  // 排列方向：图属性、根/节点焦点统一出现——仅 mind 多档
  const orientationItem: IActionBarItem[] =
    type === 'MIND_MAP'
      ? [
          {
            id: 'treeOrientation',
            group: 'form',
            kind: 'popover',
            label: '排列方向',
            value: treeService?.getFocusedOrientation() ?? 'horizontal',
            options: TREE_ORIENTATION_OPTIONS as unknown as IActionBarOption[],
          },
        ]
      : [];
  const collapseItem: IActionBarItem[] = f?.hasChildren
    ? [
        {
          id: 'treeCollapsed',
          group: 'form',
          kind: 'toggle',
          label: f.collapsed ? '展开子树' : '折叠子树',
          icon: f.collapsed ? 'expand' : 'collapse',
          value: f.collapsed,
        },
      ]
    : [];
  if (treeService?.isNodeFocused()) {
    // 分支色仅 mind（org 忽略 lineColor——不渲染项即不可写）
    const lineColorItem: IActionBarItem[] =
      type === 'MIND_MAP'
        ? [
            {
              id: 'lineColor',
              group: 'style',
              kind: 'popover',
              label: '分支色',
              value: treeService.getFocusedLineColor() ?? '',
              options: swatches(BRANCH_COLORS),
            },
          ]
        : [];
    return [...lineColorItem, ...collapseItem, ...orientationItem];
  }
  return [...collapseItem, ...orientationItem];
}
