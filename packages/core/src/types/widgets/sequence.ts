import { z } from 'zod';
import { GroupIdField, LockedField } from './common';

/** 生命线（docs/04-widgets-and-diagrams/sequence-diagram.md）：UML 时序图的参与者——头框（居中单行
 *  标签）+ 竖直虚线轴。几何 x/y/width/height 是整条（头 + 轴）的 bbox，轴在水平
 *  中心。带 groupId（可编组对齐）；**不带 parentId**：生命线不进容器（§2.5 S5，
 *  frameOps / frameService 双重拒绝）。optional 无 default 的字段缺省由消费侧
 *  常量兜底 */
export const LifelineSchema = z.object({
  id: z.string(),
  type: z.literal('LIFELINE'),
  zOrder: z.string(),
  /** 参与者名（纯文本单行，非 HTML——plain 内核编辑；落库截断 ≤64 字素）；空串 = 只有头框 */
  label: z.string().default(''),
  /** 头部样式：box（缺省，矩形头框，头区高 36）/ actor（小人，头区高 72）。切换经
   *  `updateSelectedStyle({ head })`：同一事务内重写消息端口并重判激活条绑定 */
  head: z.enum(['box', 'actor']).optional(),
  ...GroupIdField,
  ...LockedField,
});
export type LifelineData = z.infer<typeof LifelineSchema>;

/** 激活条（docs/04-widgets-and-diagrams/sequence-diagram.md）：贴在生命线轴上的细条，宽度恒定（§3.4）。
 *  外观固定（§3.6）不设颜色字段。带 groupId（可编组）；**不带 parentId**：激活条
 *  不进容器（§2.5 S5，frameOps / frameService 双重拒绝）——它随绑定的生命线走 */
export const ActivationSchema = z.object({
  id: z.string(),
  type: z.literal('ACTIVATION'),
  zOrder: z.string(),
  /** 绑定的生命线；缺省 = 未绑定（孤儿 / 批外粘贴 / 自由条）。至多绑定一个存活
   *  LIFELINE；孤儿值读取侧按未绑定处理、不改写数据（S4） */
  lifelineId: z.string().optional(),
  ...GroupIdField,
  ...LockedField,
});
export type ActivationData = z.infer<typeof ActivationSchema>;
