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
  /** 便签底色（hex；历史版本曾为语义名 yellow/green/blue/pink，
   *  StickyVm 渲染时经 resolveStickyColor 兼容映射） */
  color: z.string().default('#fff3b0'),
  text: z.string().default(''),
  ...TypoFields,
  ...RotationField,
  ...GroupIdField,
  ...ParentIdField,
  ...LockedField,
});
export type StickyData = z.infer<typeof StickySchema>;
