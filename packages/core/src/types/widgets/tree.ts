import { z } from 'zod';
import { LockedField } from './common';

/** 组织架构图（docs/04-widgets-and-diagrams/tree-diagrams.md）：与 MIND_MAP 同骨架
 *  的 kind 实例——树数据/编辑/撤销/持久化复用，布局/连线/导航/落点/样式按
 *  org 策略。orientation MVP 只写 top-down（left-right 为 扩宽） */
export const OrgChartSchema = z.object({
  id: z.string(),
  type: z.literal('ORG_CHART'),
  zOrder: z.string(),
  /** 根节点 JSON 树（创建时输入；树结构由 TreeNodeModel 构建期校验，schema 放行） */
  root: z.unknown().optional(),
  orientation: z.enum(['top-down']).optional(),
  ...LockedField,
});
export type OrgChartData = z.infer<typeof OrgChartSchema>;

export const MindMapSchema = z.object({
  id: z.string(),
  type: z.literal('MIND_MAP'),
  zOrder: z.string(),
  /** 根节点 JSON 树（创建时输入；树结构由 MindNodeModel 构建期校验，schema 放行） */
  root: z.unknown().optional(),
  /** 排列物理轴（docs/04-widgets-and-diagrams/tree-diagrams.md D4）：稀疏可选字段——缺省态
   *  不落盘以保持 Y.Map 紧凑，消费侧按 `?? 'horizontal'` 解析。direction 恒逻辑侧
   *  left/right（vertical 时 left=上、right=下），切换 orientation 不重写任何节点；
   *  未识别本字段的客户端按左右渲染（降级不损坏） */
  orientation: z.enum(['horizontal', 'vertical']).optional(),
  ...LockedField,
});
export type MindMapData = z.infer<typeof MindMapSchema>;
