import type { IActionBarOption } from '../../types';

/** 连线工具选项域：线型/线宽选项表单源（工具坞常驻二级菜单与 ActionBar
 *  popover 共用）；lineService re-export 保持既有消费路径。 */

/** 线型三选项单源（docs/04-widgets-and-diagrams/widget-system.md 工具默认参数节）：工具坞常驻二级菜单与 ActionBar 线型 popover 共用 */
export const LINE_TYPE_OPTIONS: IActionBarOption[] = [
  { id: 'STRAIGHT', label: '直线', icon: 'line-straight' },
  { id: 'ELBOWED', label: '折线', icon: 'line-elbow' },
  { id: 'CURVE', label: '曲线', icon: 'line-curve' },
];

/** 线宽四档：1/1.5/2/4，默认 1.5——精细技术图默认线宽；flyout 第二组与 ActionBar popover 共用 */
export const LINE_WIDTH_STEPS = [1, 1.5, 2, 4] as const;
export const LINE_WIDTH_OPTIONS: IActionBarOption[] = LINE_WIDTH_STEPS.map((n) => ({
  id: String(n),
  label: `${n} 像素线宽`,
  icon: `line-width-${n}`,
}));
