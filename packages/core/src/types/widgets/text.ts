import { z } from 'zod';
import { GroupIdField, LockedField, ParentIdField, RotationField, TypoFields } from './common';

export const TextSchema = z.object({
  id: z.string(),
  type: z.literal('TEXT'),
  zOrder: z.string(),
  /** 内容（TipTap HTML；测量时经 htmlToPlainText 转纯文本） */
  text: z.string().default('<p></p>'),
  ...TypoFields,
  ...RotationField,
  ...GroupIdField,
  ...ParentIdField,
  ...LockedField,
});
export type TextData = z.infer<typeof TextSchema>;
export const StickySchema = z.object({
  id: z.string(),
  type: z.literal('STICKY'),
  zOrder: z.string(),
  /** 便签底色（6 位 hex；缺省/非法值由 StickyVm 经 safeHex6 回落 STICKY_DEFAULT_COLOR） */
  color: z.string().default('#fff3b0'),
  text: z.string().default(''),
  ...TypoFields,
  ...RotationField,
  ...GroupIdField,
  ...ParentIdField,
  ...LockedField,
});
export type StickyData = z.infer<typeof StickySchema>;
