import { z } from 'zod';
import { GroupIdField, LockedField, ParentIdField, RotationField } from './common';

export const ImageSchema = z.object({
  id: z.string(),
  type: z.literal('IMAGE'),
  zOrder: z.string(),
  /** 图片地址：`spinth-asset:<sha256>` 内容寻址引用、`data:`（入库失败回退）或 `http(s):` 外链 */
  src: z.string().default(''),
  ...RotationField,
  ...GroupIdField,
  ...ParentIdField,
  ...LockedField,
});
export type ImageData = z.infer<typeof ImageSchema>;
