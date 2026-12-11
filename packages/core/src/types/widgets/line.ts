import { z } from 'zod';
import { GroupIdField, LockedField, ParentIdField, TypoFields } from './common';

export const LineTypeSchema = z.enum(['STRAIGHT', 'ELBOWED', 'CURVE']);
export type LineType = z.infer<typeof LineTypeSchema>;

export const LineJoinSchema = z.enum(['top', 'right', 'bottom', 'left']);

/** 箭头族（docs/04-widgets-and-diagrams/uml-class-and-er.md）：首尾独立；默认 start=none / end=arrow 零迁移 */
export const LineArrowSchema = z.enum([
  'none',
  'arrow',
  'solid',
  'diamond',
  'hollow-triangle',
  'hollow-diamond',
  'er-one',
  'er-zero-one',
  'er-many',
  'er-zero-many',
  // BPMN 消息流起点空心圆（docs/04-widgets-and-diagrams/bpmn.md）：R4 圆前缘贴 tip，线身退让 8
  'hollow-circle',
]);
export type LineArrow = z.infer<typeof LineArrowSchema>;

export const LineSchema = z.object({
  id: z.string(),
  type: z.literal('LINE'),
  zOrder: z.string(),
  points: z.array(z.tuple([z.number(), z.number()])),
  startNodeId: z.string().nullable().default(null),
  endNodeId: z.string().nullable().default(null),
  startJoin: LineJoinSchema.nullable().default(null),
  endJoin: LineJoinSchema.nullable().default(null),
  color: z.string().default('#4b5563'),
  /** 线宽。原名 width 与几何 RECT_KEYS 同名——create 被分流进 rect、update 被
   *  strip，线宽从未真正可写（数值巧合在工作）；改名后独立于几何 */
  strokeWidth: z.number().default(2),
  startArrow: LineArrowSchema.default('none'),
  endArrow: LineArrowSchema.default('arrow'),
  /** 线型：直线 / 正交折线 / 曲线（docs/03-render-and-interaction/connectors-and-routing.md；CURVE=三次贝塞尔 S 形）。
   *  schema default 'STRAIGHT' 是 zod 兜底——**创建链实读 LineService 会话默认**
   *  （初始 ELBOWED，拍板；工具坞二级菜单可切，docs/04-widgets-and-diagrams/widget-system.md 会话态优先） */
  lineType: LineTypeSchema.default('STRAIGHT'),
  /** 用户手滑段锁定（waypoint，docs/03-render-and-interaction/connectors-and-routing.md）：true = 拐点用户优先，
   *  锚定跟随只重贴两端锚点不重路由；端点重锚定/切回 ELBOWED 时复位 false
   *  （切到直线/曲线不动 points 与 pinned） */
  pinned: z.boolean().default(false),
  /** 虚线（docs/03-render-and-interaction/connectors-and-routing.md） */
  dashed: z.boolean().default(false),
  /** 线上文字（HTML，同 TEXT/Sticky 语义；空串 = 无） */
  text: z.string().default(''),
  /** 文字在路径上的位置比例 0~1（docs/03-render-and-interaction/connectors-and-routing.md） */
  textRatio: z.number().min(0).max(1).default(0.5),
  /** 线上文字侧别（docs/04-widgets-and-diagrams/sequence-diagram.md）：缺省 = 骑线镂空（旧文档逐字节
   *  不变）；above / below = 线上方 / 线下方，不切线 */
  textSide: z.enum(['above', 'below']).optional(),
  /** 起点/终点标签（多重性如 1 / 0..* / 角色名，纯文本；optional 无 default，
   *  旧文档零迁移） */
  startLabel: z.string().max(64).optional(),
  endLabel: z.string().max(64).optional(),
  /** 锚点沿边参数（docs/03-render-and-interaction/connectors-and-routing.md）：optional 无 default——缺失 = 边中点
   *  （同边多线默认同点引出，允许重叠）；显式写入 = 用户手工固定该端，
   *  用于把同边多条线分开。端点重锚定时由投影计算写入 */
  startPort: z.number().min(0).max(1).optional(),
  endPort: z.number().min(0).max(1).optional(),
  /** 线上文字排版 override（align 恒 center 与锚点语义绑定，不加字段） */
  fontSize: TypoFields.fontSize,
  textColor: TypoFields.textColor,
  ...GroupIdField,
  ...ParentIdField,
  ...LockedField,
});
export type LineData = z.infer<typeof LineSchema>;
