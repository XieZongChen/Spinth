import { z } from 'zod';
import { FONT_FAMILY_KEYS } from '../../common/font';

/** 排版 override 字段（docs/03-render-and-interaction/text-and-editing.md per-实例排版）：optional 无 default——
 *  老文档零迁移；编辑器 profile 与渲染 Vm 同源消费「override → 控件常量默认」 */
export const TypoFields = {
  fontSize: z.number().optional(),
  /** 文字色（hex）。命名避开 LINE.color(线色)/STICKY.color(底色) 的既有语义 */
  textColor: z.string().optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
  /** 行高（倍数，1.5 = 1.5×fontSize）。LINE 不引用：编辑/渲染经 LINE_TEXT_LINE_HEIGHT
   *  常量同源，但连线文字单行居多不暴露 per-实例 */
  lineHeight: z.number().optional(),
  /** 字族（sans/mono/hand；缺省 sans——旧文档零迁移） */
  fontFamily: z.enum(FONT_FAMILY_KEYS).optional(),
} as const;

/** 旋转角（弧度，绕中心顺时针——pixi rotation 同向；docs/03-render-and-interaction/selection-and-transform.md 旋转首版）：
 *  optional 无 default——老文档零迁移，消费侧 `?? 0`。仅 rect 四类引入
 *  （SHAPE/TEXT/STICKY/IMAGE）；LINE/PEN/MIND_MAP 首版不旋转 */
export const RotationField = {
  rotation: z.number().optional(),
} as const;

/** 元素锁定标记（optional 无 default——旧文档零迁移，缺省即未锁定）：
 *  锁定后禁拖/缩/旋/删/改样式/编辑/擦除，框选与全选跳过；单击仍可选以解锁。 */
export const LockedField = {
  locked: z.boolean().optional(),
} as const;

/** 编组标记（docs/03-render-and-interaction/selection-and-transform.md 成员 groupId 标记制，拍板）：optional 无
 *  default——老文档零迁移，字段不存在即无组。仅自由六类引入（LINE 的锚定态
 *  排除是 groupOps 运行时判定）；MIND_MAP 不编组 */
export const GroupIdField = {
  groupId: z.string().optional(),
} as const;

/** 容器归属标记（docs/04-widgets-and-diagrams/containers-and-frames.md）：optional 无 default——旧文档
 *  零迁移，字段不存在即顶层。仅自由七类引入（锚定线持 parentId 由 FrameService
 *  运行时排除——同 LINE 锚定态不编组先例）；FRAME/树控件不带该字段 */
export const ParentIdField = {
  parentId: z.string().optional(),
} as const;
