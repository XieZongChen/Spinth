import { z } from 'zod';
import { GroupIdField, LockedField, ParentIdField, RotationField } from './common';

export const ImageSchema = z.object({
  id: z.string(),
  type: z.literal('IMAGE'),
  zOrder: z.string(),
  /** 图片地址（http/data URL）。本地模式直接存源；大图会撑大 Yjs update
   *  帧——资产服务（blob 存储 + 引用）是 的方向，此处为已知性能债 */
  src: z.string().default(''),
  ...RotationField,
  ...GroupIdField,
  ...ParentIdField,
  ...LockedField,
});
export type ImageData = z.infer<typeof ImageSchema>;
