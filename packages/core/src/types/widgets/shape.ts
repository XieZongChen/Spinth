import { z } from 'zod';
import { GroupIdField, LockedField, ParentIdField, RotationField, TypoFields } from './common';

export const ShapeTypeSchema = z.enum([
  'rect',
  'round-rect',
  'ellipse',
  'diamond',
  'triangle-up',
  'triangle-down',
  'parallelogram-right',
  'parallelogram-left',
  'eng-database',
  'eng-queue',
  'eng-file',
  'eng-folder',
  'stadium',
  'document',
  'hexagon',
  'predefined-process',
  'trapezoid-up',
  'trapezoid-down',
  'delay',
  'off-page',
]);
export type ShapeType = z.infer<typeof ShapeTypeSchema>;

/** 任务 / 子流程角标（docs/04-widgets-and-diagrams/bpmn.md）：人工 / 服务 / 折叠子流程，optional 无
 *  default——旧文档零迁移，普通形状不写该键 */
export const ShapeBadgeSchema = z.enum(['bpmn-user', 'bpmn-service', 'bpmn-subprocess']);
export type ShapeBadge = z.infer<typeof ShapeBadgeSchema>;

export const ShapeSchema = z.object({
  id: z.string(),
  type: z.literal('SHAPE'),
  /** fractional indexing key，字典序即层级序 */
  zOrder: z.string(),
  shapeType: ShapeTypeSchema.default('rect'),
  color: z.string().default('#e8f0fb'),
  borderStyle: z.enum(['solid', 'dashed', 'none']).default('solid'),
  /** 图形内文字（HTML，同 TEXT/STICKY 语义；空串 = 无文字）。编辑经统一会话
   *  （docs/03-render-and-interaction/text-and-editing.md SHAPE 扩展位，空文本 keep——形状不随文字删除/撑高） */
  text: z.string().default(''),
  /** 文字撑高形状（docs/03-render-and-interaction/text-and-editing.md autoHeight，拍板）：optional 无
   *  default——老文档零迁移，消费侧 `?? true`；手动拖角改宽/高即置 false */
  autoHeight: z.boolean().optional(),
  /** 流程图样式批（docs/04-widgets-and-diagrams/flowchart.md）：optional 无 default——老文档
   *  零迁移，消费侧 `?? 缺省`（shapeStyle.resolveShapeStyle 单源）。borderColor
   *  一旦写入即固定，不随填充色变化（无「自动（随填充）」还原选项——避免
   *  「删除字段」写路径的语义未定义）；fill 'none' = 只描边不填充，命中
   *  语义不变（bbox 命中） */
  borderColor: z.string().optional(),
  /** 描边宽（档位 1/1.5/2/4，SHAPE_BORDER_WIDTH_OPTIONS 单源）；缺失 = 1.5 */
  borderWidth: z.number().optional(),
  /** 填充态：'solid'（缺省）= 填充 color；'none' = 无填充标注框 */
  fill: z.enum(['solid', 'none']).optional(),
  /** 任务 / 子流程角标（docs/04-widgets-and-diagrams/bpmn.md）：optional 无 default——旧文档零迁移；
   *  绘制单源 shapeBadge.ts，ActionBar 仅已有 badge 的 round-rect 显示切换项 */
  badge: ShapeBadgeSchema.optional(),
  ...TypoFields,
  ...RotationField,
  ...GroupIdField,
  ...ParentIdField,
  ...LockedField,
});
export type ShapeData = z.infer<typeof ShapeSchema>;
