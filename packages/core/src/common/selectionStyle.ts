/**
 * 选中态视觉语言（全元素统一，设计定稿）：
 * - 一个元素任何时刻只有**一层**选中视觉（脑图节点经 getFocusFrame 走同一
 *   SelectionVm，不叠本体描边）；
 * - 框 = 1.5px 实线（屏幕恒定，/scale 补偿）+ 2px 微圆角 + 零内部填充
 *   （纯透明内区，避免污染选中图形的颜色判断；框选橡皮筋保留 8% 淡蓝填充）；
 * - 色取功能蓝（白板行业肌肉记忆，与缩放手柄一致）——品牌火花紫不侵入
 *   画布操作语义；
 * - 常量唯一色源：SelectionVm / RectEditor 手柄 / 脑图焦点框全部同源消费，
 *   禁止散落裸 hex。
 */
export const SELECTION_COLOR = 0x2878ff;
export const SELECTION_LINE_WIDTH = 1.5;
export const SELECTION_RADIUS = 2;
export const SELECTION_FILL_ALPHA = 0;

/** 框选橡皮筋：保留淡蓝填充与半透明蓝边（与选中框的纯透明内区区分） */
export const MARQUEE_FILL_ALPHA = 0.08;
export const MARQUEE_STROKE_ALPHA = 0.6;

/** 缩放手柄：白心 + 功能蓝描边 + 纯 Graphics 轻投影（屏幕恒定，/scale 补偿） */
export const HANDLE_FILL = 0xffffff;
export const HANDLE_RADIUS = 4.5;
export const HANDLE_HOVER_RADIUS = 5.5;
export const HANDLE_STROKE_WIDTH = 1.5;
export const HANDLE_HIT_RADIUS = 7;
export const HANDLE_SHADOW_COLOR = 0x0f172a;
export const HANDLE_SHADOW_ALPHA = 0.14;
export const HANDLE_SHADOW_OFFSET_Y = 1;
export const HANDLE_SHADOW_EXTRA = 0.75;
