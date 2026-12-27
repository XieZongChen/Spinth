/**
 * L3 二级弹出菜单与面板共享样式常量（docs/05-ui-and-platform/ui-layer.md）：
 * 同级别菜单统一四边等厚内边距、同心圆角、项间距、分隔线与键帽样式。
 */

/** 父栏外框 → 二级弹出面板外框的统一净间距（px） */
export const FLYOUT_GAP = 8;

/** L3-List 垂直列表菜单外框（右键菜单 / 项目菜单 / 缩放预设菜单共用，8px 内圆角 + 6px 内边距 = 14px 同心） */
export const MENU_LIST_PANEL_CLASS =
  'spinth-glass pop-fade-in overflow-x-hidden rounded-[14px] border p-1.5 text-ink';

/** L3-List 内部列表容器（均匀行距） */
export const MENU_LIST_STACK_CLASS = 'flex flex-col gap-0.5';

/** L3-List 标准菜单项（含圆角、统一行高与内边距，字号遵循 typography-and-a11y.md 的 text-md） */
export const MENU_LIST_ITEM_CLASS =
  'flex min-h-[2.125rem] w-full items-center gap-2 rounded-lg px-2.5 text-left text-md font-semibold text-ink transition-colors duration-100 hover:bg-surface-glass-hover disabled:cursor-not-allowed disabled:opacity-50';

/** L3-List 横向分隔线 */
export const MENU_LIST_DIVIDER_CLASS = 'my-1 h-px bg-edge';

/** L3-List 菜单项快捷键键帽 */
export const MENU_LIST_KBD_CLASS =
  'rounded-md bg-surface-hover px-1.5 py-0.5 font-ui text-3xs font-bold text-ink-3 tabular-nums';
