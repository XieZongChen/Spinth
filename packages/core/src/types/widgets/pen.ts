import { z } from 'zod';
import { GroupIdField, LockedField, ParentIdField } from './common';

export const PenSchema = z.object({
  id: z.string(),
  type: z.literal('PEN'),
  zOrder: z.string(),
  /** 世界坐标点集（无压感/时间戳，既有设计同款扁平结构） */
  points: z.array(z.tuple([z.number(), z.number()])),
  color: z.string().default('#1f2937'),
  strokeWidth: z.number().default(4), // 笔宽（线宽笔宽→4：默认档入表 2/4/8/12；旧文档显式值不动）
  ...GroupIdField,
  ...ParentIdField,
  ...LockedField,
});
export type PenData = z.infer<typeof PenSchema>;
