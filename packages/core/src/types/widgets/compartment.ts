import { z } from 'zod';
import { GroupIdField, LockedField, ParentIdField } from './common';

/** 分栏控件变体（docs/04-widgets-and-diagrams/uml-class-and-er.md）：UML 类框 / ER 实体表 */
export const CompartmentVariantSchema = z.enum(['class', 'entity']);
export type CompartmentVariant = z.infer<typeof CompartmentVariantSchema>;

/** 分栏控件（UML 类框 / ER 实体表）：标题 + 多栏纯文本 + 样式；几何走 yRect */
export const CompartmentSchema = z.object({
  id: z.string(),
  type: z.literal('COMPARTMENT'),
  zOrder: z.string(),
  variant: CompartmentVariantSchema.default('class'),
  /** 可选构造型（class 常用，如 interface / abstract / enum；渲染为 «...»） */
  stereotype: z.string().max(64).optional(),
  /** 标题（类名 / 实体表名） */
  header: z.string().default('Class'),
  /** 分栏正文列表（每项为多行纯文本；entity 默认 1 栏） */
  sections: z.array(z.string()).default(['', '']),
  /** 样式（与 SHAPE 白底黑框风格协调） */
  color: z.string().default('#ffffff'),
  headerBg: z.string().optional(),
  borderColor: z.string().default('#1f2937'),
  borderWidth: z.number().default(1.5),
  /** 内容撑高（缺省 true；手动缩放高度后置 false，同 SHAPE autoHeight 口径） */
  autoHeight: z.boolean().optional(),
  ...GroupIdField,
  ...ParentIdField,
  ...LockedField,
});
export type CompartmentData = z.infer<typeof CompartmentSchema>;
