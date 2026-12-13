import { z } from 'zod';
import { LockedField } from './common';

/** 容器（docs/04-widgets-and-diagrams/containers-and-frames.md）：标题带 + 背景 + 边框，内部不承载文字；
 *  子元素归属是扁平文档上的 parentId 标记（容器不存 childIds）。optional 无
 *  default 的字段一律「缺省由消费侧常量兜底」，旧文档零迁移 */
export const FrameSchema = z.object({
  id: z.string(),
  type: z.literal('FRAME'),
  zOrder: z.string(),
  /** 标题（纯文本单行，非 HTML——plain 内核编辑；空串 = 只有带、无文字） */
  title: z.string().default(''),
  /** 背景色（hex）；fill 'none' 时不画底 */
  color: z.string().default('#ffffff'),
  /** 填充态：'solid'（缺省）= 填充 color；'none' = 无底只有边框 */
  fill: z.enum(['solid', 'none']).optional(),
  /** 边框：未写 borderColor = 缺省常量 #94a3b8（写死不自适应，frameVm 单源） */
  borderColor: z.string().optional(),
  borderWidth: z.number().optional(),
  borderStyle: z.enum(['solid', 'dashed', 'none']).default('solid'),
  /** 标题带位置：top（缺省，标题条在上）/ left（行泳道，左侧表头列） */
  headerSide: z.enum(['top', 'left']).optional(),
  /** 标题文字色；缺省随带底自适应（docs/04-widgets-and-diagrams/containers-and-frames.md 双态护栏：
   *  白底深字/深底浅字，defaultTextColorForFill 同源——「主题墨色」仅在
   *  无填充对画布时成立） */
  titleColor: z.string().optional(),
  /** 子泳道标题列表（docs/04-widgets-and-diagrams/bpmn.md，optional 无 default，旧文档零迁移）：
   *  `length >= 2` 时生效——`headerSide === 'left'` 走横向行泳道（池表头列 + 泳道表头列，
   *  沿高度分道），`headerSide === 'top'` 走纵向列泳道（池表头带 + 泳道表头带，沿宽度
   *  分道）；容器仍是单层 parentId 归属，不引入嵌套 */
  lanes: z.array(z.string().max(64)).max(8).optional(),
  /** 各道沿生长轴的相对比例（optional 无 default，旧文档零迁移；缺省/长度不符 = 均分）：
   *  正数权重，渲染时按总和归一化——无损追加泳道写入的是各道像素跨度 */
  laneRatios: z.array(z.number().positive()).max(8).optional(),
  ...LockedField,
});
export type FrameData = z.infer<typeof FrameSchema>;
